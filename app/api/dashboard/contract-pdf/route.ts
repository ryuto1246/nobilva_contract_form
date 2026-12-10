import { NextResponse } from "next/server";
import { z } from "zod";
import { verifyContractHmac } from "@/lib/hmac";
import { loadInstructorContractPdf, loadStudentContractPdf, pdfResponse } from "@/lib/contract-pdf";

export const dynamic = "force-dynamic";

// dashboard から生徒・講師の契約書 PDF を取りに来る口。dashboard はログインと
// 権限を確かめてから、この口の応答をそのまま利用者に流す (PDF の URL や
// トークンは dashboard にもブラウザにも渡さない)。
//
// 鍵は招待の口と同じ DASHBOARD_HMAC_SECRET。action が署名対象の本文に入るので、
// ほかの口の本文を流し直しても通らない。
const bodySchema = z.object({
  action: z.literal("contract_pdf.get"),
  kind: z.enum(["student", "instructor"]),
  id: z.string().min(1).max(40),
});

function err(status: number, error: string) {
  return NextResponse.json({ error }, { status });
}

export async function POST(request: Request) {
  const secret = process.env.DASHBOARD_HMAC_SECRET;
  if (!secret) return err(503, "not_configured");

  const raw = await request.text();
  const auth = verifyContractHmac(request, raw, secret);
  if (!auth.ok) return err(401, "unauthorized");

  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return err(400, "invalid_json");
  }
  const parsed = bodySchema.safeParse(json);
  if (!parsed.success) return err(400, "invalid_body");
  const { kind, id } = parsed.data;

  const result = kind === "student" ? await loadStudentContractPdf(id) : await loadInstructorContractPdf(id);
  if (!result.ok) return err(404, result.reason);
  return pdfResponse(result.pdf, { "Cache-Control": "private, no-store" });
}
