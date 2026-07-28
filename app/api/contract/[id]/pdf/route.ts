import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";

// Serves the archived contract PDF. In v1 this is unauthenticated because the
// URL only exposes contract data the user just submitted (returned to their
// browser on success). Before adding to public dashboards, this needs a
// signed-URL or session check — flagged here so it's not accidentally reused.
export async function GET(_request: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const contract = await prisma.contract.findUnique({
    where: { id },
    select: {
      pdfBytes: true,
      contractDocumentSha256: true,
      submittedAt: true,
      parentDisplayName: true,
      studentDisplayName: true,
    },
  });
  if (!contract) {
    return NextResponse.json({ error: { code: "not_found", message: "契約が見つかりません" } }, { status: 404 });
  }
  if (!contract.pdfBytes || !contract.submittedAt) {
    return NextResponse.json({ error: { code: "not_ready", message: "PDF はまだ生成されていません" } }, { status: 404 });
  }
  const bytes = new Uint8Array(contract.pdfBytes);
  const contracteeName = contract.parentDisplayName ?? contract.studentDisplayName;
  const signedDate = contract.submittedAt.toISOString().slice(0, 10);
  // Content-Disposition の filename は ASCII-only、filename* は RFC 5987 の
  // percent-encoded UTF-8。両方付けると古いブラウザは ASCII、モダンブラウザは
  // UTF-8 版 (日本語含む) を選ぶ。inline 表示でもタブタイトルの一部で参照される。
  const utf8Filename = `Nobilva契約書_${contracteeName}様_${signedDate}.pdf`;
  const encodedFilename = encodeURIComponent(utf8Filename);
  return new NextResponse(bytes, {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="contract-${id}.pdf"; filename*=UTF-8''${encodedFilename}`,
      "Content-Length": String(bytes.length),
      "X-Contract-Sha256": contract.contractDocumentSha256,
    },
  });
}
