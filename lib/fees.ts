// 入塾金・システム管理費の SSoT。契約書本文 (contract-doc.ts) とフォーム UI
// (ContractForm.tsx) の両方から参照する。改定時はここを差し替える。

export const ENROLLMENT_FEE_BASE_YEN = 8_000;
export const ENROLLMENT_FEE_TEAM_YEN = 4_000;
export const SYSTEM_FEE_MONTHLY_YEN = 1_000;

// hasTeam: 提携チーム経由か / hasSibling: 兄弟2人目以降か
export function computeEnrollmentFee(hasTeam: boolean, hasSibling: boolean): number {
  const base = hasTeam ? ENROLLMENT_FEE_TEAM_YEN : ENROLLMENT_FEE_BASE_YEN;
  return hasSibling ? Math.floor(base / 2) : base;
}
