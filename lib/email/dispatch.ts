// Same pattern as nobilva_study_plan/lib/email/dispatch.ts — Resend when
// configured, console fallback otherwise.

export type EmailMessage = {
  to: string;
  subject: string;
  bodyText: string;
  bodyHtml?: string;
};

type SendResult = { ok: true } | { ok: false; error: string };

async function sendViaResend(msg: EmailMessage, apiKey: string, from: string): Promise<SendResult> {
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        from,
        to: [msg.to],
        subject: msg.subject,
        text: msg.bodyText,
        ...(msg.bodyHtml ? { html: msg.bodyHtml } : {}),
      }),
    });
    if (!res.ok) {
      const body = await res.text().catch(() => "");
      return { ok: false, error: `resend ${res.status}: ${body.slice(0, 500)}` };
    }
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "resend request failed" };
  }
}

export async function sendEmail(msg: EmailMessage): Promise<SendResult> {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.EMAIL_FROM;
  if (apiKey && from) return sendViaResend(msg, apiKey, from);
  console.log(
    `[email] to=${msg.to} subject=${JSON.stringify(msg.subject)}\n${msg.bodyText}\n---`
  );
  return { ok: true };
}
