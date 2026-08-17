import { NextResponse } from "next/server";
import { z } from "zod";
import { hashContractDocument, renderContractDocument } from "@/lib/contract-doc";
import { renderContractPdf } from "@/lib/pdf-renderer";
import { PRIVACY_VERSION, TERMS_VERSION } from "@/lib/legal";

// プレビュー。DB への書き込み・dispatch・メール送信を一切行わず、
// 入力中の値をそのまま契約書テンプレートに流し込んで透かし付き PDF を返す。
// SHA-256 は締結後の hash と誤認されないよう表示上「(プレビュー)」で明示、
// 契約 ID は "(締結時に採番)" のプレースホルダを渡す。
// ふりがな: 契約書 PDF プレビュー時点では未入力でも許容 (submit で必須)。
// プレビューは step 4 到達前に押せる可能性があるため、UX を壊さない optional。
const HIRAGANA_ONLY = /^[ぁ-んー\s　]+$/;

const bodySchema = z.object({
  student: z.object({
    email: z.string().email(),
    display_name: z.string().min(1).max(80),
    furigana: z.string().min(1).max(80).regex(HIRAGANA_ONLY).optional(),
    birthdate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  }),
  parent: z.object({
    email: z.string().email(),
    display_name: z.string().min(1).max(80).optional(),
    furigana: z.string().min(1).max(80).regex(HIRAGANA_ONLY).optional(),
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
  team: z
    .object({
      slug: z.string().min(1).max(64),
      label: z.string().min(1).max(80),
    })
    .optional(),
  has_sibling_discount: z.boolean().default(false),
});

export async function POST(request: Request) {
  let body: z.infer<typeof bodySchema>;
  try {
    body = bodySchema.parse(await request.json());
  } catch (err) {
    console.error("[preview] invalid body", err);
    return NextResponse.json(
      { error: { code: "invalid_body", message: "入力内容にエラーがあります。前の画面に戻り、内容をご確認ください。" } },
      { status: 400 }
    );
  }

  try {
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
      signedAt: new Date(),
      contractId: "(締結時に採番)",
    });
    const sha = hashContractDocument(document);
    const contracteeName = body.parent.display_name ?? body.student.display_name;
    const pdfBytes = await renderContractPdf(document, sha, {
      title: `Nobilva 契約書 (プレビュー) - ${contracteeName} 様`,
      author: "Nectere / Nobilva",
      subject: `${body.plan.label} (${body.plan.code}) プレビュー`,
      watermark: "PREVIEW / 締結前",
    });
    return new NextResponse(new Uint8Array(pdfBytes), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        // ブラウザで新規タブに inline 表示。ダウンロード時のデフォルト名も
        // プレビューと分かるよう「プレビュー_」で始める。
        "Content-Disposition": `inline; filename="contract-preview.pdf"; filename*=UTF-8''${encodeURIComponent(`Nobilva契約書_プレビュー_${contracteeName}様.pdf`)}`,
        "Content-Length": String(pdfBytes.length),
        // キャッシュされると入力を変えても古いプレビューが出るので明示的に禁止。
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    console.error("[preview] render failed", err);
    return NextResponse.json(
      { error: { code: "render_failed", message: "プレビューの生成に失敗しました。時間をおいて再度お試しください。" } },
      { status: 500 }
    );
  }
}
