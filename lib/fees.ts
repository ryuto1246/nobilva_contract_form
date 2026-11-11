// 入塾金・システム管理費の SSoT。契約書本文 (contract-doc.ts) とフォーム UI
// (ContractForm.tsx) の両方から参照する。改定時はここを差し替える。

// 2026-11-11 改定: 8,000 円 → 18,000 円。提携チーム経由の優待価格は廃止し、
// 経路を問わず同額とする (兄弟割引のみ残す)。
export const ENROLLMENT_FEE_YEN = 18_000;
export const SYSTEM_FEE_MONTHLY_YEN = 1_000;

// hasSibling: 兄弟2人目以降か (true なら半額)
export function computeEnrollmentFee(hasSibling: boolean): number {
  return hasSibling ? Math.floor(ENROLLMENT_FEE_YEN / 2) : ENROLLMENT_FEE_YEN;
}
