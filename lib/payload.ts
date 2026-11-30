import type { Contract } from "@prisma/client";
import type { DownstreamPayload, ReferralTeam } from "./dispatch";
import { deriveGradeLevel } from "./grade";

// 下流 (nobilva / dashboard) への送信内容を、保存済みの Contract 行から組み立てる。
// submit 直後の初回送信と retry cron の再送の両方がここを通るので、項目を
// 追加するときはこの関数と DownstreamPayload 型だけ直せばよい。
// (以前は retry 側に別の組み立て処理があり、項目追加のたびに取り残されていた)
export function buildDownstreamPayload(contract: Contract): DownstreamPayload {
  // 学年は契約時点で導出する。retry が何日後に走っても結果が変わらないよう、
  // 基準日は送信時刻ではなく submittedAt。
  const reference = contract.submittedAt ?? contract.createdAt;
  const gradeLevel = deriveGradeLevel(contract.studentBirthdate ?? undefined, reference);

  const team: ReferralTeam | undefined =
    contract.teamSlug && contract.teamLabel
      ? { slug: contract.teamSlug, label: contract.teamLabel }
      : undefined;

  // フォーム経由の契約は下流での初期状態が常に ACTIVE。
  // (Contract.status は送信処理のライフサイクルで、サービスの契約状態とは別物)
  const contractStatus = "ACTIVE" as const;

  return {
    nobilva: {
      contract_id: contract.id,
      contract_source: "nectere_contract_form",
      student_email: contract.studentEmail,
      student_display_name: contract.studentDisplayName,
      student_birthdate: contract.studentBirthdate ?? undefined,
      student_grade_level: gradeLevel,
      parent_email: contract.parentEmail,
      parent_display_name: contract.parentDisplayName ?? undefined,
      team,
      plan_code: contract.planCode,
      plan_label: contract.planLabel,
      monthly_fee_yen: contract.monthlyFeeYen,
      contract_status: contractStatus,
      extra: {},
    },
    dashboard: {
      contract_id: contract.id,
      student_email: contract.studentEmail,
      student_display_name: contract.studentDisplayName,
      // 2026-08 以前の行は空文字 default なので、未入力として送らない。
      student_furigana: contract.studentFurigana || undefined,
      parent_email: contract.parentEmail,
      parent_display_name: contract.parentDisplayName ?? undefined,
      parent_furigana: contract.parentFurigana || undefined,
      parent_phone: contract.parentPhone ?? undefined,
      plan_code: contract.planCode,
      plan_label: contract.planLabel,
      monthly_fee_yen: contract.monthlyFeeYen,
      grade_level: gradeLevel,
      contract_status: contractStatus,
      address_prefecture: contract.addressPrefecture ?? undefined,
      address_line: contract.addressLine ?? undefined,
      contract_document_sha256: contract.contractDocumentSha256,
      business_format: contract.businessFormat,
      party_kind: "INDIVIDUAL",
      referral_team: team,
    },
  };
}
