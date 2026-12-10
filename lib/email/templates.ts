import type { EmailMessage } from "./dispatch";

type ParentClaimParams = {
  parentEmail: string;
  parentDisplayName: string | null | undefined;
  studentDisplayName: string;
  claimUrl: string;
  contractId: string;
  planLabel: string;
  monthlyFeeYen: number;
  pdfUrl: string;
};

type StudentClaimParams = {
  studentEmail: string;
  studentDisplayName: string;
  claimUrl: string;
};

type AdminNoticeParams = {
  adminEmail: string;
  contractId: string;
  parentDisplayName: string | null | undefined;
  parentEmail: string;
  studentDisplayName: string;
  studentEmail: string;
  planLabel: string;
  planCode: string;
  monthlyFeeYen: number;
  teamLabel: string | null | undefined;
  addressPrefecture: string | null | undefined;
  addressLine: string | null | undefined;
  businessFormat: string;
  dispatchOk: { nobilva: boolean; dashboard: boolean };
  signedAt: Date;
};

function formatYen(v: number): string {
  return `¥${v.toLocaleString("ja-JP")}`;
}

export function parentClaimEmail(p: ParentClaimParams): EmailMessage {
  const greet = p.parentDisplayName ? `${p.parentDisplayName} 様` : "保護者 様";
  return {
    to: p.parentEmail,
    subject: "【Nobilva】ご契約ありがとうございます / お子さまアカウント本登録のご案内",
    bodyText: [
      greet,
      "",
      "このたびは Nobilva 学習計画サービスをお申し込みいただきありがとうございます。",
      "契約の詳細と、お子さま (" + p.studentDisplayName + " さん) のアカウント本登録リンクを以下にご案内いたします。",
      "",
      "──── ご契約内容 ────",
      `契約 ID   : ${p.contractId}`,
      `プラン    : ${p.planLabel}`,
      `月額料金  : ${formatYen(p.monthlyFeeYen)}`,
      "",
      "契約書 PDF はこちらからダウンロードいただけます:",
      p.pdfUrl,
      "",
      "──── お子さまアカウントの本登録 ────",
      "以下のリンクからお子さまのアカウントを本登録してください。",
      "リンクは 7 日間有効です。同じリンクをお子さまにもお送りしていますので、",
      "先にクリックされた方の端末で本登録が完了します。",
      "",
      p.claimUrl,
      "",
      "本登録画面では、パスキー (Face ID / Touch ID) またはパスワードを選択できます。",
      "",
      "ご不明点がございましたら本メールへの返信でお問い合わせください。",
      "",
      "Nobilva 運営事務局",
    ].join("\n"),
  };
}

export function studentClaimEmail(p: StudentClaimParams): EmailMessage {
  return {
    to: p.studentEmail,
    subject: "【Nobilva】学習アカウントの本登録をお願いします",
    bodyText: [
      `${p.studentDisplayName} さん`,
      "",
      "Nobilva へのご登録ありがとうございます。",
      "以下のリンクから学習アカウントの本登録を行ってください。",
      "",
      p.claimUrl,
      "",
      "本登録では、パスキー (Face ID / Touch ID) またはパスワードのどちらかを選べます。",
      "パスキーだと次からログインがワンタッチで済むのでおすすめです。",
      "",
      "リンクは 7 日間有効です。保護者の方にも同じリンクをお送りしています。",
      "",
      "登録が完了したら、そのままログインして学習計画を始められます。",
      "",
      "Nobilva 運営事務局",
    ].join("\n"),
  };
}

export function adminNoticeEmail(p: AdminNoticeParams): EmailMessage {
  const teamLine = p.teamLabel ? `${p.teamLabel} 経由 (${p.businessFormat})` : `直販 (${p.businessFormat})`;
  const addressLine = [p.addressPrefecture, p.addressLine].filter(Boolean).join(" ") || "(未入力)";
  const dispatchLine = `nobilva=${p.dispatchOk.nobilva ? "OK" : "NG"} / dashboard=${p.dispatchOk.dashboard ? "OK" : "NG"}`;
  return {
    to: p.adminEmail,
    subject: `【新規契約】${p.parentDisplayName ?? p.studentDisplayName} / ${p.planLabel} / ${p.teamLabel ?? "直販"}`,
    bodyText: [
      "新規契約が成立しました。",
      "",
      "──── 契約サマリー ────",
      `契約 ID       : ${p.contractId}`,
      `契約日時      : ${p.signedAt.toISOString()}`,
      `プラン        : ${p.planLabel} (${p.planCode})`,
      `月額          : ${formatYen(p.monthlyFeeYen)}`,
      `販路          : ${teamLine}`,
      "",
      "──── 契約者 (保護者) ────",
      `氏名          : ${p.parentDisplayName ?? "(未入力)"}`,
      `メール        : ${p.parentEmail}`,
      "",
      "──── 学習者 (お子さま) ────",
      `氏名          : ${p.studentDisplayName}`,
      `メール        : ${p.studentEmail}`,
      "",
      "──── その他 ────",
      `住所          : ${addressLine}`,
      `Downstream    : ${dispatchLine}`,
      "",
      p.dispatchOk.nobilva && p.dispatchOk.dashboard
        ? "全 downstream への連携は成功しています。"
        : "⚠️  一部 downstream への連携が失敗しました。retry cron が自動再試行しますが、",
      p.dispatchOk.nobilva && p.dispatchOk.dashboard
        ? ""
        : "  contract_form の Dispatch テーブルを確認してください。",
    ].filter((line, i, arr) => !(line === "" && arr[i - 1] === "")).join("\n"),
  };
}

// ── 講師業務委託契約 ──────────────────────────────────────────────

type InstructorSignedParams = {
  to: string;
  displayName: string;
  contractId: string;
  startDate: string;
  rateSummary: string;
  pdfUrl: string;
};

export function instructorSignedEmail(p: InstructorSignedParams): EmailMessage {
  return {
    to: p.to,
    subject: "【Nobilva】講師業務委託契約の締結が完了しました",
    bodyText: [
      `${p.displayName} 様`,
      "",
      "Nobilva 講師業務委託契約の締結が完了しました。ご確認ありがとうございます。",
      "",
      "──── ご契約内容 ────",
      `契約 ID     : ${p.contractId}`,
      `業務開始日  : ${p.startDate}`,
      `報酬単価    : ${p.rateSummary}`,
      "",
      "契約書 PDF (個別条件書を含む) はこちらから確認・保存できます:",
      p.pdfUrl,
      "このリンクはご本人専用です。第三者に共有しないでください。",
      "",
      "報酬の振込先口座は、別途運営からご案内する方法でお届けください (契約書には記載しません)。",
      "",
      "ご不明点がございましたら本メールへの返信でお問い合わせください。",
      "",
      "Nobilva 運営事務局",
    ].join("\n"),
  };
}

type InstructorAdminNoticeParams = {
  adminEmail: string;
  contractId: string;
  displayName: string;
  email: string;
  phone: string | null;
  startDate: string;
  rateSummary: string;
  invoiceNumber: string | null;
  hrSync: "ok" | "failed" | "not_configured";
  signedAt: Date;
};

export function instructorAdminNoticeEmail(p: InstructorAdminNoticeParams): EmailMessage {
  const hrLine =
    p.hrSync === "ok"
      ? "dashboard HR への連携は成功しています。"
      : p.hrSync === "not_configured"
        ? "⚠️  DASHBOARD_HR_CONTRACTOR_URL が未設定のため dashboard HR に連携していません (設定後に retry cron が送ります)。"
        : "⚠️  dashboard HR への連携が失敗しました。retry cron が再試行しますが、InstructorDispatch テーブルを確認してください。";
  return {
    to: p.adminEmail,
    subject: `【講師契約締結】${p.displayName} / 開始 ${p.startDate}`,
    bodyText: [
      "講師業務委託契約が締結されました。",
      "",
      `契約 ID       : ${p.contractId}`,
      `締結日時      : ${p.signedAt.toISOString()}`,
      `氏名          : ${p.displayName}`,
      `メール        : ${p.email}`,
      `電話          : ${p.phone ?? "(未入力)"}`,
      `業務開始日    : ${p.startDate}`,
      `報酬単価      : ${p.rateSummary}`,
      `インボイス    : ${p.invoiceNumber ?? "登録なし (免税事業者の可能性)"}`,
      "",
      hrLine,
      "",
      "次の対応: 振込先口座を freee に登録し、dashboard HR の「振込先登録済み」をオンにしてください。",
    ].join("\n"),
  };
}

type InstructorInviteParams = {
  to: string;
  name: string;
  inviteUrl: string;
  startDate: string;
  rateSummary: string;
  expiresAt: Date;
};

// 講師への招待。URL を知っている人なら誰でも締結できてしまうので、本人宛てにだけ送る
export function instructorInviteEmail(p: InstructorInviteParams): EmailMessage {
  const expires = new Intl.DateTimeFormat("ja-JP", {
    timeZone: "Asia/Tokyo",
    year: "numeric",
    month: "long",
    day: "numeric",
  }).format(p.expiresAt);
  return {
    to: p.to,
    subject: "【Nobilva】講師業務委託契約のご案内",
    bodyText: [
      `${p.name} 様`,
      "",
      "Nobilva の講師業務をお引き受けいただき、ありがとうございます。",
      "業務委託契約の内容をご確認のうえ、下のリンクから締結の手続きをお願いします。",
      "所要時間は 5 分ほどです (条件の確認 → ご本人情報の入力 → 契約書の確認と同意)。",
      "",
      p.inviteUrl,
      "",
      `業務開始日  : ${p.startDate}`,
      `報酬単価    : ${p.rateSummary}`,
      `リンクの期限: ${expires} まで`,
      "",
      "このリンクはご本人専用です。第三者に共有しないでください。",
      "条件についてご不明点があれば、本メールへの返信でお問い合わせください。",
      "",
      "Nobilva 運営事務局",
    ].join("\n"),
  };
}
