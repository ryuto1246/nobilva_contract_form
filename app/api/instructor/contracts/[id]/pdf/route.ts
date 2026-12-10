import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { loadInstructorContractPdf, pdfResponse } from "@/lib/contract-pdf";
import { tokensEqual } from "@/lib/instructor/token";

// 署名済みの講師契約書 PDF。講師へのメールと dashboard HR の書類リンクから開く。
// 生徒契約の PDF と違い、住所・生年月日などを含むので ?t=<pdfAccessToken> を必須にする。
export async function GET(request: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const t = new URL(request.url).searchParams.get("t") ?? "";
  const row = await prisma.instructorContract.findUnique({ where: { id }, select: { pdfAccessToken: true } });
  // 存在しない ID とトークン違いを同じ応答にして、ID の存在を漏らさない。
  if (!row || !row.pdfAccessToken || !t || !tokensEqual(row.pdfAccessToken, t)) {
    return NextResponse.json({ error: { code: "not_found", message: "契約書が見つかりません" } }, { status: 404 });
  }
  const result = await loadInstructorContractPdf(id);
  if (!result.ok) {
    return NextResponse.json({ error: { code: "not_ready", message: "契約書はまだ締結されていません" } }, { status: 404 });
  }
  return pdfResponse(result.pdf, { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex" });
}
