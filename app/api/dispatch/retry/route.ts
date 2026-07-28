import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { signContractRequest } from "@/lib/hmac";

const MAX_ATTEMPTS = 12;
const BATCH_SIZE = 20;

// Exponential-ish backoff so a persistently-broken downstream doesn't get
// hammered. Ceiling at 24h so a 12-attempt row spans ~1 week.
function nextEligibleAfter(lastAttemptAt: Date | null, attempts: number): Date {
  if (!lastAttemptAt) return new Date(0);
  const minutes = Math.min(60 * 24, Math.pow(2, attempts));
  return new Date(lastAttemptAt.getTime() + minutes * 60 * 1000);
}

function secretForTarget(target: string): { url: string | undefined; secret: string | undefined } {
  if (target === "nobilva") {
    return {
      url: process.env.NOBILVA_PROVISION_URL,
      secret: process.env.NOBILVA_HMAC_SECRET,
    };
  }
  if (target === "dashboard") {
    return {
      url: process.env.DASHBOARD_CUSTOMER_URL,
      secret: process.env.DASHBOARD_HMAC_SECRET,
    };
  }
  return { url: undefined, secret: undefined };
}

function payloadFromContract(target: string, contract: NonNullable<Awaited<ReturnType<typeof prisma.contract.findUnique>>>) {
  if (target === "nobilva") {
    return {
      contract_id: contract.id,
      contract_source: "nectere_contract_form",
      student_email: contract.studentEmail,
      student_display_name: contract.studentDisplayName,
      student_birthdate: contract.studentBirthdate ?? undefined,
      parent_email: contract.parentEmail,
      parent_display_name: contract.parentDisplayName ?? undefined,
      extra: {
        plan_code: contract.planCode,
        plan_label: contract.planLabel,
        monthly_fee_yen: contract.monthlyFeeYen,
      },
    };
  }
  // dashboard
  return {
    contract_id: contract.id,
    student_email: contract.studentEmail,
    student_display_name: contract.studentDisplayName,
    parent_email: contract.parentEmail,
    parent_display_name: contract.parentDisplayName ?? undefined,
    plan_code: contract.planCode,
    plan_label: contract.planLabel,
    monthly_fee_yen: contract.monthlyFeeYen,
    address_prefecture: contract.addressPrefecture ?? undefined,
    address_line: contract.addressLine ?? undefined,
    contract_document_sha256: contract.contractDocumentSha256,
  };
}

// Vercel Cron (or any external scheduler) hits this every N minutes.
// Protected by CRON_SECRET Bearer so only the scheduler can trigger it.
export async function GET(request: Request) {
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret) {
    return NextResponse.json(
      { error: { code: "not_configured", message: "CRON_SECRET not set" } },
      { status: 500 }
    );
  }
  const auth = request.headers.get("authorization");
  if (auth !== `Bearer ${cronSecret}`) {
    return NextResponse.json(
      { error: { code: "unauthorized", message: "invalid bearer token" } },
      { status: 401 }
    );
  }

  const candidates = await prisma.dispatch.findMany({
    where: {
      succeededAt: null,
      attempts: { lt: MAX_ATTEMPTS },
    },
    orderBy: { lastAttemptAt: { sort: "asc", nulls: "first" } },
    take: BATCH_SIZE,
    include: { contract: true },
  });

  const now = new Date();
  const results: { id: string; target: string; skipped?: string; status?: number; ok?: boolean }[] = [];

  for (const d of candidates) {
    if (nextEligibleAfter(d.lastAttemptAt, d.attempts) > now) {
      results.push({ id: d.id, target: d.target, skipped: "backoff" });
      continue;
    }
    const { url, secret } = secretForTarget(d.target);
    if (!url || !secret) {
      results.push({ id: d.id, target: d.target, skipped: "not_configured" });
      continue;
    }
    const signed = signContractRequest(secret, payloadFromContract(d.target, d.contract));
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: signed.headers,
        body: signed.body,
      });
      const text = await res.text().catch(() => "");
      await prisma.dispatch.update({
        where: { id: d.id },
        data: {
          attempts: { increment: 1 },
          lastStatus: res.status,
          lastResponse: text.slice(0, 2000),
          lastAttemptAt: new Date(),
          succeededAt: res.ok ? new Date() : null,
        },
      });
      results.push({ id: d.id, target: d.target, status: res.status, ok: res.ok });
    } catch (err) {
      await prisma.dispatch.update({
        where: { id: d.id },
        data: {
          attempts: { increment: 1 },
          lastStatus: 0,
          lastResponse: err instanceof Error ? err.message.slice(0, 2000) : "unknown",
          lastAttemptAt: new Date(),
        },
      });
      results.push({ id: d.id, target: d.target, status: 0, ok: false });
    }
  }

  // Best-effort: refresh Contract.status to DISPATCHED once every dispatch is
  // green, so the operator dashboard reflects reality without a second pass.
  const touchedContractIds = Array.from(new Set(candidates.map((c) => c.contractId)));
  for (const cid of touchedContractIds) {
    const remaining = await prisma.dispatch.count({
      where: { contractId: cid, succeededAt: null },
    });
    if (remaining === 0) {
      await prisma.contract.update({
        where: { id: cid },
        data: { status: "DISPATCHED" },
      });
    }
  }

  return NextResponse.json({ data: { processed: results.length, results } });
}
