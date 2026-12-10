import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { readAuditContext, recordInstructorConsent } from "@/lib/audit";
import { hashContractDocument } from "@/lib/contract-doc";
import { sendEmail } from "@/lib/email/dispatch";
import { instructorAdminNoticeEmail, instructorSignedEmail } from "@/lib/email/templates";
import { PRIVACY_VERSION } from "@/lib/legal";
import { renderContractPdf } from "@/lib/pdf-renderer";
import { dispatchToDashboardHr, instructorPdfUrl } from "@/lib/instructor/hr-sync";
import { instructorInputSchema, loadInvite, normalizeOptional, renderForInvite } from "@/lib/instructor/invite";
import { INSTRUCTOR_AGREEMENT_VERSION, formatDateJa, summarizeRates } from "@/lib/instructor/terms";
import { generateToken } from "@/lib/instructor/token";

// 講師が招待 URL から署名する。
//   1. トークンで招待行を引き、INVITED かつ期限内かを確認
//   2. 契約書本文 (基本条項 + 個別条件書) を組み立てて SHA-256
//   3. status INVITED → SIGNED を条件付き update (二重送信は 2 回目が 0 件更新で弾かれる)
//   4. PDF 化 → dashboard HR 連携 → メール
// 3 が通った時点で契約は成立。4 の失敗は講師にエラーを見せない (ログと outbox で回収)。

const bodySchema = z.object({
  instructor: instructorInputSchema,
  consent: z.object({
    agreement: z.literal(true),
    privacy: z.literal(true),
  }),
  // 画面に表示していた契約書の版。署名直前に版が上がっていたら、読んでいない
  // 文面に署名させないよう 409 で再読込を促す。
  agreement_version: z.string(),
});

function errorResponse(code: string, message: string, status: number) {
  return NextResponse.json({ error: { code, message } }, { status });
}

const STATE_MESSAGES = {
  not_found: "招待リンクが無効です。運営から届いたリンクをご確認ください。",
  expired: "招待リンクの有効期限が切れています。お手数ですが運営に再発行をご依頼ください。",
  signed: "この契約はすでに締結済みです。",
  revoked: "この招待は取り消されています。運営にお問い合わせください。",
} as const;

export async function POST(request: Request, ctx: { params: Promise<{ token: string }> }) {
  try {
    return await handleSign(request, ctx);
  } catch (err) {
    console.error("[instructor-sign] unhandled", err);
    return errorResponse(
      "internal_error",
      "送信に失敗しました。時間をおいて再度お試しください。解消しない場合は nobilva@nectere.jp までご連絡ください。",
      500
    );
  }
}

async function handleSign(request: Request, ctx: { params: Promise<{ token: string }> }) {
  const { token } = await ctx.params;
  const invite = await loadInvite(token);
  if (invite.state !== "valid" || !invite.row) {
    const status = invite.state === "not_found" ? 404 : 409;
    return errorResponse(invite.state, STATE_MESSAGES[invite.state as keyof typeof STATE_MESSAGES], status);
  }

  let body: z.infer<typeof bodySchema>;
  try {
    body = bodySchema.parse(await request.json());
  } catch (err) {
    const first = err instanceof z.ZodError ? err.issues[0]?.message : undefined;
    return errorResponse("invalid_body", first ?? "入力内容をご確認ください。", 400);
  }
  if (body.agreement_version !== INSTRUCTOR_AGREEMENT_VERSION) {
    return errorResponse(
      "agreement_updated",
      "契約書の内容が更新されました。ページを再読み込みして、最新の内容をご確認ください。",
      409
    );
  }

  const audit = readAuditContext(request);
  const signedAt = new Date();
  const input = body.instructor;
  const row = invite.row;
  const document = renderForInvite({ row, duties: invite.duties, rates: invite.rates }, input, signedAt);
  const sha = hashContractDocument(document);
  const pdfAccessToken = generateToken();

  const updated = await prisma.instructorContract.updateMany({
    where: { id: row.id, status: "INVITED" },
    data: {
      status: "SIGNED",
      signedAt,
      displayName: input.display_name,
      furigana: input.furigana,
      email: input.email,
      phone: input.phone,
      birthdate: input.birthdate,
      addressPrefecture: input.address_prefecture,
      addressLine: input.address_line,
      businessName: normalizeOptional(input.business_name) ?? null,
      invoiceNumber: normalizeOptional(input.invoice_number) ?? null,
      agreementVersion: INSTRUCTOR_AGREEMENT_VERSION,
      agreedPrivacyVersion: PRIVACY_VERSION,
      contractDocumentText: document,
      contractDocumentSha256: sha,
      pdfAccessToken,
    },
  });
  if (updated.count !== 1) {
    return errorResponse("signed", STATE_MESSAGES.signed, 409);
  }

  await recordInstructorConsent(
    row.id,
    "sign",
    {
      agreement_version: INSTRUCTOR_AGREEMENT_VERSION,
      privacy_version: PRIVACY_VERSION,
      contract_document_sha256: sha,
    },
    audit
  );

  try {
    const pdf = await renderContractPdf(document, sha, {
      title: `Nobilva 講師業務委託契約書 - ${input.display_name} 様 - ${signedAt.toISOString().slice(0, 10)}`,
      author: "Nectere / Nobilva",
      subject: "講師業務委託契約書",
    });
    await prisma.instructorContract.update({
      where: { id: row.id },
      data: { pdfBytes: new Uint8Array(pdf) },
    });
  } catch (err) {
    // 本文と SHA-256 は保存済みなので契約は有効。PDF は閲覧時に再生成する。
    console.error("[instructor-sign] pdf render failed", err);
  }

  const signedRow = await prisma.instructorContract.findUniqueOrThrow({ where: { id: row.id } });
  const origin = new URL(request.url).origin;
  const hr = await dispatchToDashboardHr(signedRow, origin);
  const pdfUrl = instructorPdfUrl(signedRow, origin);
  const rateSummary = summarizeRates(invite.rates);

  await sendEmail(
    instructorSignedEmail({
      to: input.email,
      displayName: input.display_name,
      contractId: row.id,
      startDate: formatDateJa(row.startDate),
      rateSummary,
      pdfUrl,
    })
  );
  const adminEmails = (process.env.ADMIN_EMAILS ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  for (const adminEmail of adminEmails) {
    await sendEmail(
      instructorAdminNoticeEmail({
        adminEmail,
        contractId: row.id,
        displayName: input.display_name,
        email: input.email,
        phone: input.phone,
        startDate: formatDateJa(row.startDate),
        rateSummary,
        invoiceNumber: normalizeOptional(input.invoice_number) ?? null,
        hrSync: hr.ok ? "ok" : hr.skipped === "not_configured" ? "not_configured" : "failed",
        signedAt,
      })
    );
  }

  return NextResponse.json({
    data: {
      instructor_contract_id: row.id,
      contract_document_sha256: sha,
      pdf_url: pdfUrl,
      signed_at: signedAt.toISOString(),
    },
  });
}
