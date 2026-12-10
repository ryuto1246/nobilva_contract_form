import type { Metadata } from "next";
import { InstructorContractForm } from "@/components/InstructorContractForm";
import { loadInvite } from "@/lib/instructor/invite";
import { PRIVACY_VERSION } from "@/lib/legal";
import { INSTRUCTOR_AGREEMENT_VERSION } from "@/lib/instructor/terms";

export const metadata: Metadata = {
  title: "講師業務委託契約 | Nobilva",
  // 招待 URL はトークンそのものなので検索エンジンに載せない。
  robots: { index: false, follow: false },
};

// トークンごとに状態が変わるので毎回サーバで判定する。
export const dynamic = "force-dynamic";

const STATE_TEXT = {
  not_found: "招待リンクが無効です。運営から届いたリンクをそのままお開きください。",
  expired: "招待リンクの有効期限が切れています。お手数ですが運営 (nobilva@nectere.jp) に再発行をご依頼ください。",
  signed: "この契約はすでに締結済みです。契約書 PDF は締結時にお送りしたメールからご確認いただけます。",
  revoked: "この招待は取り消されています。運営 (nobilva@nectere.jp) にお問い合わせください。",
} as const;

export default async function InstructorInvitePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const invite = await loadInvite(token);

  return (
    <main>
      <header className="intro">
        <p className="eyebrow">Nobilva 講師</p>
        <h1>業務委託契約の締結</h1>
      </header>
      {invite.state === "valid" && invite.row ? (
        <InstructorContractForm
          token={token}
          invite={{
            id: invite.row.id,
            invitedName: invite.row.invitedName,
            invitedEmail: invite.row.invitedEmail,
            duties: invite.duties,
            rates: invite.rates,
            startDate: invite.row.startDate,
            conditionsNote: invite.row.conditionsNote,
            invitedAtIso: invite.row.createdAt.toISOString(),
            expiresAtIso: invite.row.inviteExpiresAt.toISOString(),
          }}
          agreementVersion={INSTRUCTOR_AGREEMENT_VERSION}
          privacyVersion={PRIVACY_VERSION}
        />
      ) : (
        <p className="warn">{STATE_TEXT[invite.state as keyof typeof STATE_TEXT]}</p>
      )}
    </main>
  );
}
