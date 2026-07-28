import { createHash } from "node:crypto";

// v1 serializes the contract as plain Japanese text and stores its SHA-256.
// Rendering to PDF (react-pdf / puppeteer / server-side html-to-pdf) is a
// downstream concern — this hash is what makes the agreement tamper-evident
// regardless of the eventual rendering.

export type ContractDocInput = {
  studentDisplayName: string;
  studentEmail: string;
  studentBirthdate?: string | null;
  parentDisplayName?: string | null;
  parentEmail: string;
  parentPhone?: string | null;
  addressPrefecture?: string | null;
  addressLine?: string | null;
  planLabel: string;
  monthlyFeeYen: number;
  // 紹介チームがある場合のみ埋まる。契約書本文に明記され SHA-256 に反映される
  // ため、後から "紹介経由だったか" をハッシュだけで検証できる。
  teamLabel?: string | null;
  agreedTermsVersion: string;
  agreedPrivacyVersion: string;
  signedAt: Date;
};

function formatBirthdateJa(iso: string): string {
  const parts = iso.split("-");
  if (parts.length !== 3) return iso;
  return `${parts[0]}年${Number(parts[1])}月${Number(parts[2])}日`;
}

export function renderContractDocument(input: ContractDocInput): string {
  const yen = new Intl.NumberFormat("ja-JP").format(input.monthlyFeeYen);
  const signedIso = input.signedAt.toISOString();
  return [
    "Nobilva 学習計画サービス 利用契約書",
    "",
    "第1条 (契約の当事者)",
    `  甲: ${input.parentDisplayName ?? "(保護者)"} (連絡先: ${input.parentEmail})`,
    `  乙: Nectere (Nobilva 運営)`,
    "",
    "第2条 (受講者)",
    `  氏名: ${input.studentDisplayName}`,
    input.studentBirthdate ? `  生年月日: ${formatBirthdateJa(input.studentBirthdate)}` : "",
    `  連絡先: ${input.studentEmail}`,
    input.addressPrefecture || input.addressLine
      ? `  住所: ${[input.addressPrefecture, input.addressLine].filter(Boolean).join(" ")}`
      : "",
    "",
    "第3条 (プランと料金)",
    `  プラン: ${input.planLabel}`,
    `  月額: ¥${yen} (税込表示)`,
    input.teamLabel
      ? `  ※ 本契約は「${input.teamLabel}」のご紹介によりお申し込みいただいたため、同チームの提携特別価格が適用されています。`
      : "",
    "",
    "第4条 (準拠規約)",
    `  利用規約 バージョン: ${input.agreedTermsVersion}`,
    `  プライバシーポリシー バージョン: ${input.agreedPrivacyVersion}`,
    "",
    "第5条 (契約成立)",
    `  甲は本契約書の内容および各規約に同意のうえ、電子的方法により署名するものとする。`,
    `  署名時刻: ${signedIso}`,
    "",
    "以上",
  ]
    .filter((line) => line !== "")
    .join("\n")
    .replace(/\n{3,}/g, "\n\n");
}

export function hashContractDocument(document: string): string {
  return createHash("sha256").update(document).digest("hex");
}
