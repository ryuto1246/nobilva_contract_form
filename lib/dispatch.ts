import { prisma } from "./db";
import { signContractRequest } from "./hmac";

// Post the signed payload to a downstream endpoint and record the outcome on
// the matching Dispatch row. Never throws — retry decisions are the caller's
// (or the retry cron's) responsibility.
async function attemptDispatch(
  dispatchId: string,
  url: string,
  secret: string,
  body: unknown
): Promise<{ ok: boolean; status: number; body: unknown }> {
  const signed = signContractRequest(secret, body);
  const now = new Date();
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: signed.headers,
      body: signed.body,
    });
    const text = await res.text().catch(() => "");
    let parsed: unknown = null;
    try {
      parsed = text ? JSON.parse(text) : null;
    } catch {
      parsed = text;
    }
    const succeededAt = res.ok ? now : null;
    if (!res.ok) {
      console.error(
        `[dispatch] ${dispatchId} → ${url} failed HTTP ${res.status}:`,
        text.slice(0, 500)
      );
    }
    await prisma.dispatch.update({
      where: { id: dispatchId },
      data: {
        attempts: { increment: 1 },
        lastStatus: res.status,
        lastResponse: text.slice(0, 2000),
        lastAttemptAt: now,
        succeededAt,
      },
    });
    return { ok: res.ok, status: res.status, body: parsed };
  } catch (err) {
    const msg = err instanceof Error ? err.message : "unknown";
    console.error(`[dispatch] ${dispatchId} → ${url} network error:`, msg);
    await prisma.dispatch.update({
      where: { id: dispatchId },
      data: {
        attempts: { increment: 1 },
        lastStatus: 0,
        lastResponse: msg.slice(0, 2000),
        lastAttemptAt: now,
      },
    });
    return { ok: false, status: 0, body: null };
  }
}

// 紹介チーム。両下流に共通で伝搬する。契約フォーム側の PlanVariant.slug が
// dashboard の Customer.slug (parent 組織) / nobilva の teams.slug と一致する
// ことを前提とした結合キー — DB ID を跨いで共有しなくて済む設計。
export type ReferralTeam = {
  slug: string;
  label: string;
};

// 契約状態と学年は Phase 1 の双方向同期対象。両下流に 1st-class field として
// 送る。初期契約は常に ACTIVE、grade は contract_form 側で birthdate から導出。
export type ContractStatus = "ACTIVE" | "SUSPENDED" | "CANCELLED";
export type SyncGradeLevel = "elementary" | "middle" | "high" | "ronin";

export type DownstreamPayload = {
  nobilva: {
    contract_id: string;
    contract_source: string;
    student_email: string;
    student_display_name: string;
    student_birthdate?: string;
    student_grade_level: SyncGradeLevel;
    parent_email: string;
    parent_display_name?: string;
    // top-level に置いている理由: 学習計画は将来 team 単位の集計・お知らせ配信を
    // 想定しており、extra JSON に埋めずに 1st-class fields として扱うため。
    team?: ReferralTeam;
    // Phase 1: plan_* と contract_status も 1st-class 化。将来 contract_states
    // テーブルに直接 insert できるようにするため extra ではなく top-level。
    plan_code: string;
    plan_label: string;
    monthly_fee_yen: number;
    contract_status: ContractStatus;
    extra: Record<string, unknown>;
  };
  dashboard: {
    contract_id: string;
    student_email: string;
    student_display_name: string;
    // ふりがな (ひらがな)。personal info は dashboard 単独マスタ方針のため
    // dashboard のみに送信 (nobilva には送らない)。
    student_furigana?: string;
    parent_email: string;
    parent_display_name?: string;
    parent_furigana?: string;
    // 保護者の電話番号 (フォーム上は任意)。personal info なので dashboard のみに送る。
    parent_phone?: string;
    plan_code: string;
    plan_label: string;
    monthly_fee_yen: number;
    // Phase 1 追加: dashboard Customer に 1st-class 列として保持し、以後の
    // 双方向同期の master 側になる。
    grade_level: SyncGradeLevel;
    contract_status: ContractStatus;
    address_prefecture?: string;
    address_line?: string;
    contract_document_sha256: string;
    // dashboard 側の Customer.businessFormat 列に直接マッピングされる。team あり
    // なら B2B2C、なしなら B2C。party_kind は現状 INDIVIDUAL 固定 (フォーム経由
    // 契約は常に個人)。referral_team.slug は dashboard 側で親組織 Customer を
    // slug lookup して parentId に紐づけるためのキー。
    business_format: "B2C" | "B2B2C";
    party_kind: "INDIVIDUAL";
    referral_team?: ReferralTeam;
  };
};

export type DispatchOutcome = { ok: boolean; status: number; body: unknown };

// Fan out to both downstream systems in parallel. Records outcomes but does
// not throw — the caller sees the aggregated result and decides how to render
// (e.g. "provisioning succeeded, CRM sync pending" is a valid UX).
export async function dispatchAll(
  contractId: string,
  payloads: DownstreamPayload
): Promise<{ nobilva: DispatchOutcome; dashboard: DispatchOutcome }> {
  const nobilvaUrl = process.env.NOBILVA_PROVISION_URL;
  const nobilvaSecret = process.env.NOBILVA_HMAC_SECRET;
  const dashboardUrl = process.env.DASHBOARD_CUSTOMER_URL;
  const dashboardSecret = process.env.DASHBOARD_HMAC_SECRET;
  if (!nobilvaUrl || !nobilvaSecret) {
    throw new Error("NOBILVA_PROVISION_URL / NOBILVA_HMAC_SECRET not set");
  }
  if (!dashboardUrl || !dashboardSecret) {
    throw new Error("DASHBOARD_CUSTOMER_URL / DASHBOARD_HMAC_SECRET not set");
  }

  // Create/find one dispatch row per target so retries update the same row.
  const [nobilvaDispatch, dashboardDispatch] = await Promise.all([
    prisma.dispatch.upsert({
      where: { id: `${contractId}:nobilva` },
      create: { id: `${contractId}:nobilva`, contractId, target: "nobilva", url: nobilvaUrl },
      update: {},
    }),
    prisma.dispatch.upsert({
      where: { id: `${contractId}:dashboard` },
      create: { id: `${contractId}:dashboard`, contractId, target: "dashboard", url: dashboardUrl },
      update: {},
    }),
  ]);

  const [nobilva, dashboard] = await Promise.all([
    attemptDispatch(nobilvaDispatch.id, nobilvaUrl, nobilvaSecret, payloads.nobilva),
    attemptDispatch(dashboardDispatch.id, dashboardUrl, dashboardSecret, payloads.dashboard),
  ]);
  return { nobilva, dashboard };
}
