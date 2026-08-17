import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { readAuditContext, recordConsent } from "@/lib/audit";
import { hashContractDocument, renderContractDocument } from "@/lib/contract-doc";
import { dispatchAll } from "@/lib/dispatch";
import { deriveGradeLevel } from "@/lib/grade";
import { sendEmail } from "@/lib/email/dispatch";
import { adminNoticeEmail, parentClaimEmail, studentClaimEmail } from "@/lib/email/templates";
import { renderContractPdf } from "@/lib/pdf-renderer";
import { PRIVACY_VERSION, TERMS_VERSION } from "@/lib/legal";

// ふりがなはひらがな (ぁ-ん)、長音符、および区切りとしての半角/全角スペースのみ許容。
// クライアントは trim + 空白正規化してから送るが、サーバ側でも念のため同じ制約を掛ける。
const HIRAGANA_ONLY = /^[ぁ-んー\s　]+$/;

const bodySchema = z.object({
  student: z.object({
    email: z.string().email(),
    display_name: z.string().min(1).max(80),
    furigana: z.string().min(1).max(80).regex(HIRAGANA_ONLY, "ふりがなはひらがなで入力してください"),
    birthdate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  }),
  parent: z.object({
    email: z.string().email(),
    display_name: z.string().min(1).max(80).optional(),
    furigana: z.string().min(1).max(80).regex(HIRAGANA_ONLY, "ふりがなはひらがなで入力してください"),
    phone: z.string().max(24).optional(),
  }),
  address: z
    .object({
      prefecture: z.string().max(24).optional(),
      line: z.string().max(160).optional(),
    })
    .optional(),
  plan: z.object({
    code: z.string().min(1).max(32),
    label: z.string().min(1).max(80),
    monthly_fee_yen: z.number().int().min(0),
  }),
  // 紹介チーム。variant 経由の申込時のみクライアントから送られる。無ければ
  // toC 直販として扱う (business_format = B2C)。
  team: z
    .object({
      slug: z.string().min(1).max(64),
      label: z.string().min(1).max(80),
    })
    .optional(),
  // 兄弟姉妹が既に在籍している場合の入塾金半額フラグ。契約書本文の入塾金
  // 算定にのみ使用され、下流 (nobilva/dashboard) には同期しない。
  has_sibling_discount: z.boolean().default(false),
  consent: z.object({
    terms: z.literal(true),
    privacy: z.literal(true),
  }),
});

function errorResponse(code: string, message: string, status: number) {
  return NextResponse.json({ error: { code, message } }, { status });
}

// ユーザー向け文言。Prisma や dispatch の生スタックが露出しないよう、詳細は
// サーバログに残して user には generic message を返す。
const USER_MESSAGE_SERVER_ERROR =
  "送信に失敗しました。時間をおいて再度お試しください。解消しない場合は Nectere (nobilva@nectere.jp) までお問い合わせください。";
const USER_MESSAGE_INVALID_BODY =
  "入力内容にエラーがあります。前の画面に戻り、内容をご確認ください。";

export async function POST(request: Request) {
  try {
    return await handleSubmit(request);
  } catch (err) {
    console.error("[submit] unhandled", err);
    return errorResponse("internal_error", USER_MESSAGE_SERVER_ERROR, 500);
  }
}

async function handleSubmit(request: Request) {
  let body: z.infer<typeof bodySchema>;
  try {
    body = bodySchema.parse(await request.json());
  } catch (err) {
    console.error("[submit] invalid body", err);
    return errorResponse("invalid_body", USER_MESSAGE_INVALID_BODY, 400);
  }

  const ctx = readAuditContext(request);
  const signedAt = new Date();

  const businessFormat = body.team ? "B2B2C" : "B2C";

  // 契約書本文には contract.id を印字するので、まず placeholder で行を作成し
  // ID が確定した後に本文をレンダー → SHA-256 計算 → 上書き保存する 2 段階
  // フロー。Prisma の cuid をアプリ側で再現するより素直。
  const contract = await prisma.contract.create({
    data: {
      studentEmail: body.student.email,
      studentDisplayName: body.student.display_name,
      studentFurigana: body.student.furigana,
      studentBirthdate: body.student.birthdate ?? null,
      parentEmail: body.parent.email,
      parentDisplayName: body.parent.display_name ?? null,
      parentFurigana: body.parent.furigana,
      parentPhone: body.parent.phone ?? null,
      addressPrefecture: body.address?.prefecture ?? null,
      addressLine: body.address?.line ?? null,
      planCode: body.plan.code,
      planLabel: body.plan.label,
      monthlyFeeYen: body.plan.monthly_fee_yen,
      hasSiblingDiscount: body.has_sibling_discount,
      teamSlug: body.team?.slug ?? null,
      teamLabel: body.team?.label ?? null,
      businessFormat,
      agreedTermsVersion: TERMS_VERSION,
      agreedPrivacyVersion: PRIVACY_VERSION,
      contractDocumentText: "",       // 次の update で本文を確定する
      contractDocumentSha256: "",     // 同上
      status: "SUBMITTED",
      submittedAt: signedAt,
    },
  });

  const document = renderContractDocument({
    studentDisplayName: body.student.display_name,
    studentFurigana: body.student.furigana,
    studentEmail: body.student.email,
    studentBirthdate: body.student.birthdate,
    parentDisplayName: body.parent.display_name,
    parentFurigana: body.parent.furigana,
    parentEmail: body.parent.email,
    parentPhone: body.parent.phone,
    addressPrefecture: body.address?.prefecture,
    addressLine: body.address?.line,
    planLabel: body.plan.label,
    monthlyFeeYen: body.plan.monthly_fee_yen,
    hasSiblingDiscount: body.has_sibling_discount,
    teamLabel: body.team?.label,
    agreedTermsVersion: TERMS_VERSION,
    agreedPrivacyVersion: PRIVACY_VERSION,
    signedAt,
    contractId: contract.id,
  });
  const documentSha = hashContractDocument(document);

  await prisma.contract.update({
    where: { id: contract.id },
    data: {
      contractDocumentText: document,
      contractDocumentSha256: documentSha,
    },
  });

  await recordConsent(
    contract.id,
    "submit",
    {
      terms_version: TERMS_VERSION,
      privacy_version: PRIVACY_VERSION,
      contract_document_sha256: documentSha,
    },
    ctx
  );

  // Render + persist the PDF. A failure here doesn't invalidate the contract
  // (the text + hash are already stored), so we log and continue.
  // PDF Info の Title には人間可読な文字列を入れる (ブラウザのタブ表示や保存
  // ダイアログのデフォルト名になる)。
  try {
    const signedDate = signedAt.toISOString().slice(0, 10);
    const contracteeName = body.parent.display_name ?? body.student.display_name;
    const pdfBytes = await renderContractPdf(document, documentSha, {
      title: `Nobilva 契約書 - ${contracteeName} 様 - ${signedDate}`,
      author: "Nectere / Nobilva",
      subject: `${body.plan.label} (${body.plan.code})`,
    });
    await prisma.contract.update({
      where: { id: contract.id },
      // Prisma Bytes wants Uint8Array<ArrayBuffer> specifically; a Node Buffer
      // shares its backing store with the caller so we detach a fresh copy.
      data: { pdfBytes: new Uint8Array(pdfBytes) },
    });
  } catch (err) {
    console.error("[submit] pdf render failed", err);
  }

  // Fan out to nobilva + dashboard. Dispatch outcomes are stored on Dispatch
  // rows so a retry cron (Phase 5) can pick up any failed target without
  // re-submitting the contract itself.
  const gradeLevel = deriveGradeLevel(body.student.birthdate, signedAt);
  let dispatches;
  try {
    dispatches = await dispatchAll(contract.id, {
      nobilva: {
        contract_id: contract.id,
        contract_source: "nectere_contract_form",
        student_email: body.student.email,
        student_display_name: body.student.display_name,
        student_birthdate: body.student.birthdate,
        student_grade_level: gradeLevel,
        parent_email: body.parent.email,
        parent_display_name: body.parent.display_name,
        team: body.team,
        plan_code: body.plan.code,
        plan_label: body.plan.label,
        monthly_fee_yen: body.plan.monthly_fee_yen,
        contract_status: "ACTIVE",
        extra: {},
      },
      dashboard: {
        contract_id: contract.id,
        student_email: body.student.email,
        student_display_name: body.student.display_name,
        student_furigana: body.student.furigana,
        parent_email: body.parent.email,
        parent_display_name: body.parent.display_name,
        parent_furigana: body.parent.furigana,
        plan_code: body.plan.code,
        plan_label: body.plan.label,
        monthly_fee_yen: body.plan.monthly_fee_yen,
        grade_level: gradeLevel,
        contract_status: "ACTIVE",
        address_prefecture: body.address?.prefecture,
        address_line: body.address?.line,
        contract_document_sha256: documentSha,
        business_format: businessFormat,
        party_kind: "INDIVIDUAL",
        referral_team: body.team,
      },
    });
  } catch (err) {
    console.error("[submit] dispatch config error", err);
    return errorResponse("dispatch_misconfigured", USER_MESSAGE_SERVER_ERROR, 500);
  }

  const allOk = dispatches.nobilva.ok && dispatches.dashboard.ok;
  await prisma.contract.update({
    where: { id: contract.id },
    data: { status: allOk ? "DISPATCHED" : "FAILED" },
  });

  // メール配信は 3 系統に分離:
  //   - 保護者: claim URL + 契約情報 + PDF リンク (nobilva 成功時のみ)
  //   - お子さま: claim URL のみ簡潔に (nobilva 成功時のみ)
  //   - 管理者: 契約サマリー + downstream 状態 (nobilva の成否に関わらず常送)
  // 管理者への通知だけは dispatch 失敗時こそ必要なので、gate せず常に送る。
  const nobilvaData = (dispatches.nobilva.body as { data?: { claim_url?: string } } | null)?.data;
  const pdfUrl = new URL(`/api/contract/${contract.id}/pdf`, request.url).toString();

  if (dispatches.nobilva.ok && nobilvaData?.claim_url) {
    await sendEmail(
      parentClaimEmail({
        parentEmail: body.parent.email,
        parentDisplayName: body.parent.display_name,
        studentDisplayName: body.student.display_name,
        claimUrl: nobilvaData.claim_url,
        contractId: contract.id,
        planLabel: body.plan.label,
        monthlyFeeYen: body.plan.monthly_fee_yen,
        pdfUrl,
      })
    );
    await sendEmail(
      studentClaimEmail({
        studentEmail: body.student.email,
        studentDisplayName: body.student.display_name,
        claimUrl: nobilvaData.claim_url,
      })
    );
  }

  const adminEmails = (process.env.ADMIN_EMAILS ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  for (const adminEmail of adminEmails) {
    // 失敗しても後続配信を止めない (config ミスや一時障害で全 admin に届かなく
    // なるのを避ける)。console.error は sendEmail 内で行われる。
    await sendEmail(
      adminNoticeEmail({
        adminEmail,
        contractId: contract.id,
        parentDisplayName: body.parent.display_name,
        parentEmail: body.parent.email,
        studentDisplayName: body.student.display_name,
        studentEmail: body.student.email,
        planLabel: body.plan.label,
        planCode: body.plan.code,
        monthlyFeeYen: body.plan.monthly_fee_yen,
        teamLabel: body.team?.label,
        addressPrefecture: body.address?.prefecture,
        addressLine: body.address?.line,
        businessFormat,
        dispatchOk: {
          nobilva: dispatches.nobilva.ok,
          dashboard: dispatches.dashboard.ok,
        },
        signedAt,
      })
    );
  }

  return NextResponse.json({
    data: {
      contract_id: contract.id,
      contract_document_sha256: documentSha,
      dispatches,
      note: allOk
        ? "契約情報を全システムに連携しました。ご案内メールが届くまでお待ちください。"
        : "契約は成立しました。一部システムへの連携が保留中です。担当より別途ご連絡します。",
    },
  });
}
