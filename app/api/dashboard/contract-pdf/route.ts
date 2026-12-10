import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { z } from "zod";
import { verifyContractHmac } from "@/lib/hmac";
import { loadInstructorContractPdf, loadStudentContractPdf, pdfResponse } from "@/lib/contract-pdf";

export const dynamic = "force-dynamic";

// dashboard から生徒・講師の契約書 PDF を取りに来る口（contract_pdf.get）。
// あわせて、dashboard の顧客と契約フォームの契約のつながりが切れたときに、顧客のメモに残っている
// 契約書の SHA-256 から契約を探す（contract.find_by_sha256。つながりを戻す管理者向けの処理から使う）。
//
// 以下は contract_pdf.get について。dashboard はログインと
// 権限を確かめてから、この口の応答をそのまま利用者に流す (PDF の URL や
// トークンは dashboard にもブラウザにも渡さない)。
//
// 鍵は招待の口と同じ DASHBOARD_HMAC_SECRET。action が署名対象の本文に入るので、
// ほかの口の本文を流し直しても通らない。
const bodySchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("contract_pdf.get"),
    kind: z.enum(["student", "instructor"]),
    id: z.string().min(1).max(40),
  }),
  z.object({
    action: z.literal("contract.find_by_sha256"),
    sha256: z.string().regex(/^[0-9a-f]{64}$/),
  }),
]);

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
  const body = parsed.data;

  if (body.action === "contract.find_by_sha256") {
    // 締結済みの生徒の契約だけ。照合の確認用に、宛名とメールも返す（dashboard の顧客にも同じ値がある）
    const row = await prisma.contract.findFirst({
      where: { contractDocumentSha256: body.sha256, submittedAt: { not: null } },
      select: { id: true, parentDisplayName: true, studentDisplayName: true, parentEmail: true, submittedAt: true },
    });
    if (!row) return err(404, "not_found");
    return NextResponse.json({
      id: row.id,
      parent_display_name: row.parentDisplayName,
      student_display_name: row.studentDisplayName,
      parent_email: row.parentEmail,
      submitted_at: row.submittedAt?.toISOString() ?? null,
    });
  }

  const { kind, id } = body;
  const result = kind === "student" ? await loadStudentContractPdf(id) : await loadInstructorContractPdf(id);
  if (!result.ok) return err(404, result.reason);
  return pdfResponse(result.pdf, { "Cache-Control": "private, no-store" });
}
