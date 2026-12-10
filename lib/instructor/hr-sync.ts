import type { InstructorContract } from "@prisma/client";
import { prisma } from "@/lib/db";
import { signContractRequest } from "@/lib/hmac";
import { DUTY_LABELS, PAYMENT_TERMS_LABEL, parseInviteConditions, renewalDateIso, summarizeRates } from "./terms";

// 署名済みの講師契約を dashboard の HR (Person / PersonConfidential /
// PersonDocument) に反映する。受信側は nectere_dashboard の
// POST /api/internal/hr/contractor (HMAC は生徒契約の webhook と同じ方式・同じ secret)。
//
// 送るのは「契約で決まったこと」と、契約書に書いた本人情報だけ。口座番号・
// マイナンバーはそもそも集めていない。

export type HrContractorPayload = {
  instructor_contract_id: string;
  // 招待時に運営が指定した dashboard の Person.id
  dashboard_person_id?: string;
  // 運営が招待時に入れたメール。dashboard はこれでだけ既存の人と照合する。
  // 下の email は講師が書き換えられるので、照合に使うと他人の名簿を上書きできてしまう
  invited_email: string;
  name: string;
  kana?: string;
  email: string;              // 講師が入力した連絡先 (照合には使わない)
  phone?: string;
  birthdate?: string;          // YYYY-MM-DD
  home_address?: string;
  business_name?: string;
  invoice_number?: string;
  contract: {
    form: "QUASI_MANDATE";     // 準委任
    start_date: string;        // YYYY-MM-DD
    renewal_date: string;      // YYYY-MM-DD
    auto_renew: true;
    work_style: "REMOTE";
    pay_scheme: "PER_UNIT";
    pay_note: string;
    payment_terms: string;
    duties: string[];          // 表示用ラベル
    agreement_version: string;
  };
  document: {
    title: string;
    url: string;               // 署名済み PDF (?t= 付きの閲覧 URL)
    signed_at: string;         // ISO
    sha256: string;
  };
};

export function instructorPdfUrl(row: Pick<InstructorContract, "id" | "pdfAccessToken">, origin: string): string {
  const url = new URL(`/api/instructor/contracts/${row.id}/pdf`, origin);
  if (row.pdfAccessToken) url.searchParams.set("t", row.pdfAccessToken);
  return url.toString();
}

export function buildHrPayload(row: InstructorContract, origin: string): HrContractorPayload {
  if (row.status !== "SIGNED" || !row.signedAt || !row.displayName || !row.email) {
    throw new Error(`instructor contract ${row.id} is not signed`);
  }
  const { duties, rates } = parseInviteConditions(row);
  const address = [row.addressPrefecture, row.addressLine].filter(Boolean).join(" ");
  return {
    instructor_contract_id: row.id,
    ...(row.dashboardPersonId ? { dashboard_person_id: row.dashboardPersonId } : {}),
    invited_email: row.invitedEmail,
    name: row.displayName,
    ...(row.furigana ? { kana: row.furigana } : {}),
    email: row.email,
    ...(row.phone ? { phone: row.phone } : {}),
    ...(row.birthdate ? { birthdate: row.birthdate } : {}),
    ...(address ? { home_address: address } : {}),
    ...(row.businessName ? { business_name: row.businessName } : {}),
    ...(row.invoiceNumber ? { invoice_number: row.invoiceNumber } : {}),
    contract: {
      form: "QUASI_MANDATE",
      start_date: row.startDate,
      renewal_date: renewalDateIso(row.startDate),
      auto_renew: true,
      work_style: "REMOTE",
      pay_scheme: "PER_UNIT",
      pay_note: summarizeRates(rates),
      payment_terms: PAYMENT_TERMS_LABEL,
      duties: duties.map((d) => DUTY_LABELS[d].label),
      agreement_version: row.agreementVersion ?? "",
    },
    document: {
      title: `Nobilva 講師業務委託契約書 (版 ${row.agreementVersion ?? "-"})`,
      url: instructorPdfUrl(row, origin),
      signed_at: row.signedAt.toISOString(),
      sha256: row.contractDocumentSha256 ?? "",
    },
  };
}

export type HrDispatchOutcome = { ok: boolean; status: number; body: unknown; skipped?: string };

export function hrTargetConfig(): { url?: string; secret?: string } {
  return {
    url: process.env.DASHBOARD_HR_CONTRACTOR_URL,
    secret: process.env.DASHBOARD_HMAC_SECRET,
  };
}

// 1 回分の送信。結果は InstructorDispatch 行に記録し、例外は投げない
// (署名自体はもう成立しているので、連携の失敗で講師にエラーを見せない)。
// env 未設定でも行は作っておくので、設定後に retry cron が拾って送る。
export async function dispatchToDashboardHr(
  row: InstructorContract,
  origin: string
): Promise<HrDispatchOutcome> {
  const { url, secret } = hrTargetConfig();
  const dispatchId = `${row.id}:dashboard_hr`;
  await prisma.instructorDispatch.upsert({
    where: { id: dispatchId },
    create: { id: dispatchId, instructorContractId: row.id, target: "dashboard_hr", url: url ?? "" },
    update: {},
  });
  if (!url || !secret) {
    console.warn("[instructor] DASHBOARD_HR_CONTRACTOR_URL / DASHBOARD_HMAC_SECRET not set; HR sync deferred");
    return { ok: false, status: 0, body: null, skipped: "not_configured" };
  }
  return sendHrDispatch(dispatchId, url, secret, buildHrPayload(row, origin));
}

export async function sendHrDispatch(
  dispatchId: string,
  url: string,
  secret: string,
  payload: HrContractorPayload
): Promise<HrDispatchOutcome> {
  const signed = signContractRequest(secret, payload);
  const now = new Date();
  try {
    const res = await fetch(url, { method: "POST", headers: signed.headers, body: signed.body });
    const text = await res.text().catch(() => "");
    let parsed: unknown = text;
    try {
      parsed = text ? JSON.parse(text) : null;
    } catch {
      // HTML エラーページ等はそのまま文字列で残す
    }
    if (!res.ok) {
      console.error(`[instructor-dispatch] ${dispatchId} → ${url} failed HTTP ${res.status}:`, text.slice(0, 500));
    }
    await prisma.instructorDispatch.update({
      where: { id: dispatchId },
      data: {
        url,
        attempts: { increment: 1 },
        lastStatus: res.status,
        lastResponse: text.slice(0, 2000),
        lastAttemptAt: now,
        succeededAt: res.ok ? now : null,
      },
    });
    return { ok: res.ok, status: res.status, body: parsed };
  } catch (err) {
    const msg = err instanceof Error ? err.message : "unknown";
    console.error(`[instructor-dispatch] ${dispatchId} → ${url} network error:`, msg);
    await prisma.instructorDispatch.update({
      where: { id: dispatchId },
      data: {
        url,
        attempts: { increment: 1 },
        lastStatus: 0,
        lastResponse: msg.slice(0, 2000),
        lastAttemptAt: now,
      },
    });
    return { ok: false, status: 0, body: null };
  }
}
