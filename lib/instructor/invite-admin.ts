import { z } from "zod";
import { prisma } from "@/lib/db";
import {
  DEFAULT_DUTIES,
  DEFAULT_RATES,
  DUTY_LABELS,
  INVITE_TTL_DAYS,
  dutiesSchema,
  ratesSchema,
  summarizeRates,
} from "./terms";
import { generateToken, hashToken } from "./token";

// 講師招待の発行・一覧・取り消し。運営用 CLI (scripts/instructor-invite.ts) と
// dashboard からの API (POST /api/instructor/invites) の両方がここを使う。

const ymd = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "日付は YYYY-MM-DD で入力してください")
  .refine((s) => !Number.isNaN(new Date(`${s}T00:00:00+09:00`).getTime()), "存在しない日付です");

// 報酬が発生する業務 (学習計画の作成は面談の報酬に含むので単価を持たない)
const PAID_DUTIES = ["lesson", "interview", "chat"] as const;

export const inviteInputSchema = z
  .object({
    name: z.string().trim().min(1, "名前が空です").max(80),
    email: z.string().trim().email("メールアドレスの形式が違います").max(200),
    start_date: ymd,
    duties: dutiesSchema.optional(),
    rates: ratesSchema.optional(),
    note: z.string().trim().max(500).optional(),
    dashboard_person_id: z.string().trim().min(1).max(40).optional(),
  })
  .superRefine((v, ctx) => {
    const duties = v.duties ?? DEFAULT_DUTIES;
    const rates = v.rates ?? DEFAULT_RATES;
    for (const d of PAID_DUTIES) {
      if (duties.includes(d) && !rates.some((r) => r.code === d)) {
        ctx.addIssue({ code: "custom", path: ["rates"], message: `${DUTY_LABELS[d].label}の単価がありません` });
      }
    }
  });
export type InviteInput = z.infer<typeof inviteInputSchema>;

export type CreatedInvite = {
  id: string;
  invite_url: string;
  expires_at: string;
  rate_summary: string;
};

export async function createInvite(input: InviteInput, baseUrl: string, now = new Date()): Promise<CreatedInvite> {
  const duties = input.duties ?? DEFAULT_DUTIES;
  const rates = input.rates ?? DEFAULT_RATES;
  const token = generateToken();
  const expiresAt = new Date(now.getTime() + INVITE_TTL_DAYS * 24 * 60 * 60 * 1000);
  const row = await prisma.instructorContract.create({
    data: {
      inviteTokenHash: hashToken(token),
      inviteExpiresAt: expiresAt,
      invitedName: input.name,
      invitedEmail: input.email,
      duties,
      rates,
      startDate: input.start_date,
      conditionsNote: input.note || null,
      dashboardPersonId: input.dashboard_person_id ?? null,
    },
  });
  return {
    id: row.id,
    // 平文のトークンはここでしか分からない (DB にはハッシュだけ)。再表示はできない
    invite_url: new URL(`/instructor/${token}`, baseUrl).toString(),
    expires_at: expiresAt.toISOString(),
    rate_summary: summarizeRates(rates),
  };
}

export type InviteListItem = {
  id: string;
  /** INVITED のうち期限を過ぎたものは EXPIRED として返す */
  status: "INVITED" | "EXPIRED" | "SIGNED" | "REVOKED";
  invited_name: string;
  invited_email: string;
  display_name: string | null;
  start_date: string;
  rate_summary: string;
  dashboard_person_id: string | null;
  created_at: string;
  expires_at: string;
  signed_at: string | null;
  revoked_at: string | null;
};

export async function listInvites(limit = 100, now = new Date()): Promise<InviteListItem[]> {
  const rows = await prisma.instructorContract.findMany({
    orderBy: { createdAt: "desc" },
    take: Math.min(Math.max(limit, 1), 200),
    select: {
      id: true,
      status: true,
      invitedName: true,
      invitedEmail: true,
      displayName: true,
      startDate: true,
      rates: true,
      dashboardPersonId: true,
      createdAt: true,
      inviteExpiresAt: true,
      signedAt: true,
      revokedAt: true,
    },
  });
  return rows.map((r) => {
    const parsed = ratesSchema.safeParse(r.rates);
    return {
      id: r.id,
      status: r.status === "INVITED" && r.inviteExpiresAt <= now ? "EXPIRED" : r.status,
      invited_name: r.invitedName,
      invited_email: r.invitedEmail,
      display_name: r.displayName,
      start_date: r.startDate,
      rate_summary: parsed.success ? summarizeRates(parsed.data) : "",
      dashboard_person_id: r.dashboardPersonId,
      created_at: r.createdAt.toISOString(),
      expires_at: r.inviteExpiresAt.toISOString(),
      signed_at: r.signedAt?.toISOString() ?? null,
      revoked_at: r.revokedAt?.toISOString() ?? null,
    };
  });
}

/** 未締結の招待だけ取り消せる。締結済みの契約は取り消せない (解約は契約書の手続きで) */
export async function revokeInvite(id: string, now = new Date()): Promise<boolean> {
  const res = await prisma.instructorContract.updateMany({
    where: { id, status: "INVITED" },
    data: { status: "REVOKED", revokedAt: now },
  });
  return res.count === 1;
}

export const INVITE_DEFAULTS = { duties: DEFAULT_DUTIES, rates: DEFAULT_RATES, ttl_days: INVITE_TTL_DAYS };
