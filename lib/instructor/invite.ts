import { z } from "zod";
import type { InstructorContract } from "@prisma/client";
import { prisma } from "@/lib/db";
import { PRIVACY_VERSION } from "@/lib/legal";
import { renderInstructorContractDocument } from "./contract-doc";
import {
  INSTRUCTOR_AGREEMENT_VERSION,
  MIN_INSTRUCTOR_AGE,
  ageOn,
  parseInviteConditions,
  type DutyCode,
  type RateItem,
} from "./terms";
import { hashToken, looksLikeToken } from "./token";

export type InviteState = "valid" | "expired" | "signed" | "revoked" | "not_found";

export type LoadedInvite = {
  state: InviteState;
  row: InstructorContract | null;
  duties: DutyCode[];
  rates: RateItem[];
};

// 招待トークンから行を引き、署名できる状態かを判定する。
export async function loadInvite(token: string, now = new Date()): Promise<LoadedInvite> {
  const empty = { row: null, duties: [], rates: [] };
  if (!looksLikeToken(token)) return { state: "not_found", ...empty };
  const row = await prisma.instructorContract.findUnique({
    where: { inviteTokenHash: hashToken(token) },
  });
  if (!row) return { state: "not_found", ...empty };
  const { duties, rates } = parseInviteConditions(row);
  const base = { row, duties, rates };
  if (row.status === "SIGNED") return { state: "signed", ...base };
  if (row.status === "REVOKED") return { state: "revoked", ...base };
  if (row.inviteExpiresAt <= now) return { state: "expired", ...base };
  return { state: "valid", ...base };
}

// ふりがな: ひらがな + 長音 + 空白のみ (生徒向けフォームと同じ制約)。
const HIRAGANA_ONLY = /^[ぁ-んー\s　]+$/;
const INVOICE_NUMBER = /^T\d{13}$/;

// 任意項目は空文字で送られてくるので、検証前に undefined に寄せる。
function emptyToUndefined<T extends z.ZodType>(schema: T) {
  return z.preprocess((v) => (typeof v === "string" && v.trim() === "" ? undefined : v), schema);
}

// 講師が署名時に入力する項目。プレビューと署名で同じスキーマを使う。
export const instructorInputSchema = z
  .object({
    display_name: z.string().trim().min(1).max(80),
    furigana: z.string().trim().min(1).max(80).regex(HIRAGANA_ONLY, "ふりがなはひらがなで入力してください"),
    email: z.string().trim().email(),
    phone: z.string().trim().min(1).max(24),
    birthdate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    address_prefecture: z.string().trim().min(1).max(24),
    address_line: z.string().trim().min(1).max(160),
    business_name: emptyToUndefined(z.string().trim().max(80).optional()),
    invoice_number: emptyToUndefined(
      z
        .string()
        .trim()
        .regex(INVOICE_NUMBER, "登録番号は T + 13 桁の数字で入力してください")
        .optional()
    ),
  })
  .refine((v) => ageOn(v.birthdate, new Date()) >= MIN_INSTRUCTOR_AGE, {
    message: `${MIN_INSTRUCTOR_AGE} 歳以上の方のみご契約いただけます`,
    path: ["birthdate"],
  });
export type InstructorInput = z.infer<typeof instructorInputSchema>;

// 空文字の任意項目は undefined に寄せる (契約書に空の行を出さないため)。
export function normalizeOptional(v: string | undefined): string | undefined {
  const t = v?.trim();
  return t ? t : undefined;
}

export function renderForInvite(
  invite: { row: InstructorContract; duties: DutyCode[]; rates: RateItem[] },
  input: InstructorInput,
  signedAt: Date | null
): string {
  return renderInstructorContractDocument({
    contractId: invite.row.id,
    displayName: input.display_name,
    furigana: input.furigana,
    email: input.email,
    phone: input.phone,
    addressPrefecture: input.address_prefecture,
    addressLine: input.address_line,
    businessName: normalizeOptional(input.business_name),
    invoiceNumber: normalizeOptional(input.invoice_number),
    duties: invite.duties,
    rates: invite.rates,
    startDate: invite.row.startDate,
    conditionsNote: invite.row.conditionsNote,
    agreementVersion: INSTRUCTOR_AGREEMENT_VERSION,
    agreedPrivacyVersion: PRIVACY_VERSION,
    invitedAt: invite.row.createdAt,
    signedAt,
  });
}
