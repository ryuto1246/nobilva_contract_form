import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { renderContractPdf } from "@/lib/pdf-renderer";
import { tokensEqual } from "@/lib/instructor/token";

// 署名済みの講師契約書 PDF。講師へのメールと dashboard HR の書類リンクから開く。
// 生徒契約の PDF と違い、住所・生年月日などを含むので ?t=<pdfAccessToken> を必須にする。
export async function GET(request: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const t = new URL(request.url).searchParams.get("t") ?? "";
  const row = await prisma.instructorContract.findUnique({
    where: { id },
    select: {
      status: true,
      pdfAccessToken: true,
      pdfBytes: true,
      contractDocumentText: true,
      contractDocumentSha256: true,
      displayName: true,
      signedAt: true,
    },
  });
  // 存在しない ID とトークン違いを同じ応答にして、ID の存在を漏らさない。
  if (!row || !row.pdfAccessToken || !t || !tokensEqual(row.pdfAccessToken, t)) {
    return NextResponse.json({ error: { code: "not_found", message: "契約書が見つかりません" } }, { status: 404 });
  }
  if (row.status !== "SIGNED" || !row.contractDocumentText || !row.contractDocumentSha256 || !row.signedAt) {
    return NextResponse.json({ error: { code: "not_ready", message: "契約書はまだ締結されていません" } }, { status: 404 });
  }

  let bytes: Uint8Array<ArrayBuffer>;
  if (row.pdfBytes) {
    bytes = new Uint8Array(row.pdfBytes);
  } else {
    // 署名時の PDF 生成が失敗していた場合は、凍結済みの本文から作り直して保存する。
    const pdf = await renderContractPdf(row.contractDocumentText, row.contractDocumentSha256, {
      title: `Nobilva 講師業務委託契約書 - ${row.displayName} 様 - ${row.signedAt.toISOString().slice(0, 10)}`,
      author: "Nectere / Nobilva",
      subject: "講師業務委託契約書",
    });
    bytes = new Uint8Array(pdf);
    await prisma.instructorContract.update({ where: { id }, data: { pdfBytes: bytes } });
  }

  const filename = `Nobilva講師業務委託契約書_${row.displayName}様_${row.signedAt.toISOString().slice(0, 10)}.pdf`;
  return new NextResponse(bytes, {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="instructor-contract-${id}.pdf"; filename*=UTF-8''${encodeURIComponent(filename)}`,
      "Content-Length": String(bytes.length),
      "Cache-Control": "private, no-store",
      "X-Contract-Sha256": row.contractDocumentSha256,
      "X-Robots-Tag": "noindex",
    },
  });
}
