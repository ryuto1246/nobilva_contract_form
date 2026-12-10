import { NextResponse } from "next/server";
import { loadStudentContractPdf, pdfResponse } from "@/lib/contract-pdf";

// Serves the archived contract PDF. In v1 this is unauthenticated because the
// URL only exposes contract data the user just submitted (returned to their
// browser on success). dashboard からは HMAC 付きの /api/dashboard/contract-pdf
// を使い、この URL は dashboard に載せない。
export async function GET(_request: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const result = await loadStudentContractPdf(id);
  if (!result.ok) {
    const message = result.reason === "not_found" ? "契約が見つかりません" : "PDF はまだ生成されていません";
    return NextResponse.json({ error: { code: result.reason, message } }, { status: 404 });
  }
  return pdfResponse(result.pdf);
}
