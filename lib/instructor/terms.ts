import { z } from "zod";

// 講師業務委託契約の「版」と、個別条件 (業務・単価) の型・既定値。
//
// 契約書本文 (lib/instructor/contract-doc.ts) の文言を変えたら、必ず
// INSTRUCTOR_AGREEMENT_VERSION も上げること。署名済みの契約は本文と SHA-256 を
// DB に凍結しているので過去分は変わらないが、「どの版に同意したか」を版番号で
// 追えるようにしておく (lib/legal.ts の TERMS_VERSION と同じ運用)。
//
// クライアントコンポーネントからも import されるので、node:* を import しないこと。

export const INSTRUCTOR_AGREEMENT_VERSION = "2026-12-11";

// ---- 運営規定 (改定時はここを更新し、上の版も上げる) ----------------------
export const CONTRACT_TERM_YEARS = 1;               // 契約期間 (自動更新の単位)
export const TERMINATION_NOTICE_DAYS = 30;          // 中途解約・不更新の予告期間
export const NON_SOLICIT_MONTHS = 12;               // 受講者との直接取引禁止の期間 (契約終了後)
export const PAYMENT_TERMS_LABEL = "毎月末日締め・翌月24日払い";
export const INVITE_TTL_DAYS = 14;                  // 招待 URL の有効期限
export const MIN_INSTRUCTOR_AGE = 18;
// -----------------------------------------------------------------------

export const DUTY_CODES = ["lesson", "interview", "plan", "chat"] as const;
export type DutyCode = (typeof DUTY_CODES)[number];

export const DUTY_LABELS: Record<DutyCode, { label: string; description: string }> = {
  lesson: { label: "授業", description: "受講者に対するオンライン個別指導" },
  interview: { label: "面談", description: "受講者との学習面談 (進捗確認・学習相談)" },
  plan: { label: "学習計画の作成", description: "受講者の学習計画の作成・更新" },
  chat: {
    label: "チャットフォロー",
    description: "甲が指定するチャットツールによる、受講者の日々の学習進捗確認および質問対応",
  },
};

export const rateItemSchema = z.object({
  code: z.string().min(1).max(32),
  label: z.string().min(1).max(40),
  unit: z.string().min(1).max(40),
  unit_price_yen: z.number().int().min(0).max(1_000_000),
});
export type RateItem = z.infer<typeof rateItemSchema>;

export const dutiesSchema = z.array(z.enum(DUTY_CODES)).min(1);
export const ratesSchema = z.array(rateItemSchema).min(1);

// 2026-12 時点のベース単価 (税込)。招待作成時に個別に上書きできる。
// 学習計画の作成は単独の単価を持たず、面談の報酬に含む (契約書 第5条)。
export const DEFAULT_RATES: RateItem[] = [
  { code: "lesson", label: "授業", unit: "1コマ (70分)", unit_price_yen: 2200 },
  // 面談は内容によって長さが変わるので時間ではなく回数で払う
  { code: "interview", label: "面談", unit: "1回 (30〜45分程度)", unit_price_yen: 1500 },
  { code: "chat", label: "チャットフォロー", unit: "担当受講者1人・1日あたり", unit_price_yen: 250 },
];

export const DEFAULT_DUTIES: DutyCode[] = ["lesson", "interview", "plan", "chat"];

// 招待行 (InstructorContract) の Json 列を型付きで読む。壊れた値は例外にする
// (署名させてはいけないので)。
export function parseInviteConditions(row: { duties: unknown; rates: unknown }): {
  duties: DutyCode[];
  rates: RateItem[];
} {
  return { duties: dutiesSchema.parse(row.duties), rates: ratesSchema.parse(row.rates) };
}

// YYYY-MM-DD の誕生日から、基準日時点で何歳かを返す (日本時間基準)。
export function ageOn(birthdateIso: string, at: Date): number {
  const [y, m, d] = birthdateIso.split("-").map(Number);
  const jst = new Date(at.getTime() + 9 * 60 * 60 * 1000);
  const ty = jst.getUTCFullYear();
  const tm = jst.getUTCMonth() + 1;
  const td = jst.getUTCDate();
  let age = ty - y;
  if (tm < m || (tm === m && td < d)) age -= 1;
  return age;
}

// 契約更新日 (開始日 + 期間)。dashboard HR の renewalAt に入れる。
export function renewalDateIso(startDateIso: string): string {
  const [y, m, d] = startDateIso.split("-").map(Number);
  return `${y + CONTRACT_TERM_YEARS}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

export function formatDateJa(iso: string): string {
  const parts = iso.split("-");
  if (parts.length !== 3) return iso;
  return `${parts[0]}年${Number(parts[1])}月${Number(parts[2])}日`;
}

export function formatYen(n: number): string {
  return `${new Intl.NumberFormat("ja-JP").format(n)} 円`;
}

// dashboard HR の payNote 用の 1 行サマリー。
export function summarizeRates(rates: RateItem[]): string {
  return rates.map((r) => `${r.label} ${formatYen(r.unit_price_yen)}/${r.unit}`).join("、");
}
