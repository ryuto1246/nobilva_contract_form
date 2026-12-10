import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { renderContractPdf } from "@/lib/pdf-renderer";

// 署名済み契約書 PDF の取り出し。生徒・講師それぞれの公開 URL と、dashboard
// から HMAC 付きで取りに来る口 (/api/dashboard/contract-pdf) で共有する。
//
// 署名時の PDF 生成に失敗していても、凍結した本文 + ハッシュは残っているので、
// そこから作り直して保存する (本文が同じなので中身も同じ契約書になる)。

export type ContractPdf = {
  bytes: Uint8Array<ArrayBuffer>;
  sha256: string;
  // ASCII だけのファイル名 (古いブラウザ用) と、日本語を含むファイル名。
  asciiFilename: string;
  filename: string;
};

export type ContractPdfResult = { ok: true; pdf: ContractPdf } | { ok: false; reason: "not_found" | "not_ready" };

const ymd = (d: Date) => d.toISOString().slice(0, 10);

export async function loadStudentContractPdf(id: string): Promise<ContractPdfResult> {
  const row = await prisma.contract.findUnique({
    where: { id },
    select: {
      pdfBytes: true,
      contractDocumentText: true,
      contractDocumentSha256: true,
      submittedAt: true,
      parentDisplayName: true,
      studentDisplayName: true,
      planLabel: true,
      planCode: true,
    },
  });
  if (!row) return { ok: false, reason: "not_found" };
  if (!row.submittedAt || !row.contractDocumentText) return { ok: false, reason: "not_ready" };

  const contractee = row.parentDisplayName ?? row.studentDisplayName;
  const signedDate = ymd(row.submittedAt);
  let bytes: Uint8Array<ArrayBuffer>;
  if (row.pdfBytes) {
    bytes = new Uint8Array(row.pdfBytes);
  } else {
    const pdf = await renderContractPdf(row.contractDocumentText, row.contractDocumentSha256, {
      title: `Nobilva 契約書 - ${contractee} 様 - ${signedDate}`,
      author: "Nectere / Nobilva",
      subject: `${row.planLabel} (${row.planCode})`,
    });
    bytes = new Uint8Array(pdf);
    await prisma.contract.update({ where: { id }, data: { pdfBytes: bytes } });
  }
  return {
    ok: true,
    pdf: {
      bytes,
      sha256: row.contractDocumentSha256,
      asciiFilename: `contract-${id}.pdf`,
      filename: `Nobilva契約書_${contractee}様_${signedDate}.pdf`,
    },
  };
}

// 講師契約は存在確認だけ。トークン照合は呼び出し側 (公開 URL) で行う。
export async function loadInstructorContractPdf(id: string): Promise<ContractPdfResult> {
  const row = await prisma.instructorContract.findUnique({
    where: { id },
    select: {
      status: true,
      pdfBytes: true,
      contractDocumentText: true,
      contractDocumentSha256: true,
      displayName: true,
      signedAt: true,
    },
  });
  if (!row) return { ok: false, reason: "not_found" };
  if (row.status !== "SIGNED" || !row.contractDocumentText || !row.contractDocumentSha256 || !row.signedAt) {
    return { ok: false, reason: "not_ready" };
  }
  const signedDate = ymd(row.signedAt);
  let bytes: Uint8Array<ArrayBuffer>;
  if (row.pdfBytes) {
    bytes = new Uint8Array(row.pdfBytes);
  } else {
    const pdf = await renderContractPdf(row.contractDocumentText, row.contractDocumentSha256, {
      title: `Nobilva 講師業務委託契約書 - ${row.displayName} 様 - ${signedDate}`,
      author: "Nectere / Nobilva",
      subject: "講師業務委託契約書",
    });
    bytes = new Uint8Array(pdf);
    await prisma.instructorContract.update({ where: { id }, data: { pdfBytes: bytes } });
  }
  return {
    ok: true,
    pdf: {
      bytes,
      sha256: row.contractDocumentSha256,
      asciiFilename: `instructor-contract-${id}.pdf`,
      filename: `Nobilva講師業務委託契約書_${row.displayName}様_${signedDate}.pdf`,
    },
  };
}

// filename は ASCII-only、filename* は RFC 5987 の percent-encoded UTF-8。
// 両方付けると古いブラウザは ASCII、モダンブラウザは日本語版を使う。
export function pdfResponse(pdf: ContractPdf, extraHeaders: Record<string, string> = {}): NextResponse {
  return new NextResponse(pdf.bytes, {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="${pdf.asciiFilename}"; filename*=UTF-8''${encodeURIComponent(pdf.filename)}`,
      "Content-Length": String(pdf.bytes.length),
      "X-Contract-Sha256": pdf.sha256,
      ...extraHeaders,
    },
  });
}
