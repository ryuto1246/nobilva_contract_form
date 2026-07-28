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
