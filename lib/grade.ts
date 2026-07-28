// 契約時点の学年カテゴリを生年月日から導出する。
// nobilva の grade_level enum ('elementary' | 'middle' | 'high' | 'ronin') に
// そのまま流し込める文字列を返す。dashboard 側も同じ enum を使う。
// 誕生日ベースの日本の学年区切りは 4/1 起点で厳密には複雑だが、契約時の初期
// 分類程度なら暦年齢で十分。運用者は dashboard/study_plan で後から手動修正可能。

export type GradeLevel = "elementary" | "middle" | "high" | "ronin";

export function deriveGradeLevel(
  birthdateIso: string | undefined,
  reference: Date = new Date()
): GradeLevel {
  if (!birthdateIso) return "middle";
  const birth = new Date(birthdateIso);
  if (Number.isNaN(birth.getTime())) return "middle";
  let age = reference.getFullYear() - birth.getFullYear();
  const m = reference.getMonth() - birth.getMonth();
  if (m < 0 || (m === 0 && reference.getDate() < birth.getDate())) age -= 1;
  // Safety net: age が NaN や有限でない値の時は "ronin" にフォールスルー
  // させず、"middle" として扱う (旧バグの再発防止 — NaN <= 12/15/18 は
  // 全部 false なので naive な if-cascade だと ronin に落ちる)。
  if (!Number.isFinite(age)) return "middle";
  if (age <= 12) return "elementary";
  if (age <= 15) return "middle";
  if (age <= 18) return "high";
  return "ronin";
}
