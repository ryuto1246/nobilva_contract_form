import type { Prisma } from "@prisma/client";
import { prisma } from "./db";

// Client-supplied context recorded verbatim on each consent event so an audit
// reviewer can reconstruct "who agreed to what, from where, when."
export type AuditContext = {
  ip: string | null;
  userAgent: string | null;
};

export function readAuditContext(request: Request): AuditContext {
  // x-forwarded-for is a comma-separated chain of proxies. The first entry is
  // the closest to the original client — recorded as-is because inferring
  // "the real IP" is a per-deployment decision.
  const xff = request.headers.get("x-forwarded-for");
  const ip = xff ? xff.split(",")[0]?.trim() ?? null : null;
  const userAgent = request.headers.get("user-agent");
  return { ip, userAgent };
}

export async function recordConsent(
  contractId: string,
  step: string,
  payload: Record<string, unknown>,
  ctx: AuditContext
) {
  await prisma.consentEvent.create({
    data: {
      contractId,
      step,
      // Zod-validated payload is JSON-serializable by construction; the cast
      // narrows to Prisma's InputJsonValue without a runtime check.
      payload: payload as Prisma.InputJsonValue,
      ip: ctx.ip,
      userAgent: ctx.userAgent,
    },
  });
}

// 講師業務委託契約 (InstructorContract) 用。生徒契約とテーブルを分けているので
// 監査ログも別テーブル (InstructorConsentEvent) に書く。
export async function recordInstructorConsent(
  instructorContractId: string,
  step: string,
  payload: Record<string, unknown>,
  ctx: AuditContext
) {
  await prisma.instructorConsentEvent.create({
    data: {
      instructorContractId,
      step,
      payload: payload as Prisma.InputJsonValue,
      ip: ctx.ip,
      userAgent: ctx.userAgent,
    },
  });
}
