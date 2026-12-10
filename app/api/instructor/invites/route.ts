import { NextResponse } from "next/server";
import { z } from "zod";
import { verifyContractHmac } from "@/lib/hmac";
import { sendEmail } from "@/lib/email/dispatch";
import { instructorInviteEmail } from "@/lib/email/templates";
import { formatDateJa } from "@/lib/instructor/terms";
import {
  INVITE_DEFAULTS,
  createInvite,
  inviteInputSchema,
  listInvites,
  revokeInvite,
} from "@/lib/instructor/invite-admin";

export const dynamic = "force-dynamic";

// dashboard の人事画面から講師招待を発行・一覧・取り消しするための口。
// 生徒契約の webhook と同じ HMAC (鍵は DASHBOARD_HMAC_SECRET を共用) で、
// 向きだけ dashboard → contract_form。
//
// 操作は署名した本文の action で分ける。本文に action が入るので、ほかの
// webhook の本文をこの口に流し直しても検証で弾かれる。
const bodySchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("instructor_invite.list"), limit: z.number().int().min(1).max(200).optional() }),
  z.object({
    action: z.literal("instructor_invite.create"),
    invite: inviteInputSchema,
    send_email: z.boolean().default(true),
  }),
  z.object({ action: z.literal("instructor_invite.revoke"), id: z.string().min(1).max(40) }),
]);

function err(status: number, error: string, detail?: unknown) {
  return NextResponse.json({ error, ...(detail ? { detail } : {}) }, { status });
}

export async function POST(request: Request) {
  const secret = process.env.DASHBOARD_HMAC_SECRET;
  if (!secret) return err(503, "not_configured");

  const raw = await request.text();
  const auth = verifyContractHmac(request, raw, secret);
  if (!auth.ok) return err(401, "unauthorized");

  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return err(400, "invalid_json");
  }
  const parsed = bodySchema.safeParse(json);
  if (!parsed.success) return err(400, "invalid_body", z.flattenError(parsed.error));
  const body = parsed.data;

  if (body.action === "instructor_invite.list") {
    return NextResponse.json({ items: await listInvites(body.limit), defaults: INVITE_DEFAULTS });
  }

  if (body.action === "instructor_invite.revoke") {
    const done = await revokeInvite(body.id);
    if (!done) return err(409, "not_revocable");
    return NextResponse.json({ id: body.id, status: "REVOKED" });
  }

  const origin = new URL(request.url).origin;
  const created = await createInvite(body.invite, origin);
  let email: "sent" | "skipped" | "failed" = "skipped";
  if (body.send_email) {
    const res = await sendEmail(
      instructorInviteEmail({
        to: body.invite.email,
        name: body.invite.name,
        inviteUrl: created.invite_url,
        startDate: formatDateJa(body.invite.start_date),
        rateSummary: created.rate_summary,
        expiresAt: new Date(created.expires_at),
      })
    );
    email = res.ok ? "sent" : "failed";
    if (!res.ok) console.error("[instructor-invite] email failed", created.id, res.error);
  }
  return NextResponse.json({ ...created, email }, { status: 201 });
}
