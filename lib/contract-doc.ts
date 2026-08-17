import { createHash } from "node:crypto";
import {
  SYSTEM_FEE_MONTHLY_YEN,
  computeEnrollmentFee,
} from "@/lib/fees";

// v1 (template 2026-08). Contract body is rendered as plain Japanese Markdown-ish
// text; SHA-256 of this string is the tamper-evident anchor. PDF rendering (in
// pdf-renderer.ts) is a separate concern — legally binding value is the hash.
//
// 金額処理方針 (2026-08):
//   - 月額 (monthlyFeeYen) は「割引後の実額」を Contract から直接印字する。
//     割引率などの計算式は本文に出さない (ユーザ指示)。
//   - 入塾金・システム管理費は lib/fees.ts の SSoT から算出する (Contract には
//     持たせない)。運営側で改定する時は fees.ts の定数を差し替える。
//   - 兄弟割引フラグは Contract.hasSiblingDiscount。true なら入塾金半額。

// ---- 運営規定 (改定時はここを更新する) ----------------------------------
const COOLING_OFF_DAYS = 8;
const FEE_REVISION_NOTICE_MONTHS = 2;      // (2026-08 更新: 1ヶ月 → 2ヶ月)
const MAX_PAUSE_MONTHS: number | null = null; // TODO: 上限月数を確定したら数値化
// 出典: homepage の特定商取引法表記 / プライバシーポリシー (2026-08)。
// 移転などで住所を変える時は、こちらと homepage 側を同時に更新すること。
const NECTERE_ADDRESS = "〒154-0004 東京都世田谷区太子堂4丁目18番15号 マガザン三軒茶屋2 3F-3";
const NECTERE_PHONE = "03-6820-9037";
const NECTERE_EMAIL = "nobilva@nectere.jp";
const NECTERE_REPRESENTATIVE = "養田貴大";
// -----------------------------------------------------------------------

export type ContractDocInput = {
  studentDisplayName: string;
  studentFurigana?: string | null;           // ひらがな。空/未指定なら本文で省略
  studentEmail: string;
  studentBirthdate?: string | null;
  parentDisplayName?: string | null;
  parentFurigana?: string | null;            // ひらがな。空/未指定なら本文で省略
  parentEmail: string;
  parentPhone?: string | null;
  addressPrefecture?: string | null;
  addressLine?: string | null;
  planLabel: string;
  monthlyFeeYen: number;                    // 割引適用後の実額
  hasSiblingDiscount: boolean;              // 兄弟2人目以降なら true
  teamLabel?: string | null;
  agreedTermsVersion: string;
  agreedPrivacyVersion: string;
  signedAt: Date;
  contractId?: string | null;               // 契約 ID (印字用)。未確定なら空欄
};

function formatBirthdateJa(iso: string): string {
  const parts = iso.split("-");
  if (parts.length !== 3) return iso;
  return `${parts[0]}年${Number(parts[1])}月${Number(parts[2])}日`;
}

// 日本時間 (JST = UTC+9) の 2026-08-01 15:04:05 JST 形式。tz-naive な toString
// でなく明示的にオフセット計算する — サーバ (UTC) とローカル (JST) で結果が
// 揃わないと SHA-256 が変わるため。
function formatJst(d: Date): string {
  const jstMs = d.getTime() + 9 * 60 * 60 * 1000;
  const j = new Date(jstMs);
  const y = j.getUTCFullYear();
  const m = String(j.getUTCMonth() + 1).padStart(2, "0");
  const day = String(j.getUTCDate()).padStart(2, "0");
  const hh = String(j.getUTCHours()).padStart(2, "0");
  const mm = String(j.getUTCMinutes()).padStart(2, "0");
  const ss = String(j.getUTCSeconds()).padStart(2, "0");
  return `${y}-${m}-${day} ${hh}:${mm}:${ss} JST`;
}

function formatYen(n: number): string {
  return `${new Intl.NumberFormat("ja-JP").format(n)} 円`;
}

export function renderContractDocument(input: ContractDocInput): string {
  const signedAtIso = input.signedAt.toISOString();
  const signedAtJst = formatJst(input.signedAt);
  const hasTeam = Boolean(input.teamLabel);
  const enrollmentFee = computeEnrollmentFee(hasTeam, input.hasSiblingDiscount);
  const monthlyFee = formatYen(input.monthlyFeeYen);
  const address = [input.addressPrefecture, input.addressLine].filter(Boolean).join(" ") || "(未入力)";
  const parentName = input.parentDisplayName ?? "(保護者)";
  const contractId = input.contractId ?? "(発行時に採番)";

  const lines: (string | null)[] = [
    "Nobilva 学習計画サービス 利用契約書",
    "",
    `保護者 ${parentName} (以下「甲」という) と、Nectere (代表: ${NECTERE_REPRESENTATIVE}、以下「乙」という) とは、乙が提供する学習計画サービス「Nobilva」(以下「本サービス」という) の利用に関し、以下のとおり契約 (以下「本契約」という) を締結する。`,
    "",

    // ── 第1条 ──
    "第1条 (契約の当事者および受講者)",
    "1. 本契約の当事者は次のとおりとする。",
    `   甲 (契約者): ${parentName} (連絡先: ${input.parentEmail})`,
    input.parentFurigana ? `     ふりがな: ${input.parentFurigana}` : null,
    `   乙 (提供者): Nectere (屋号)  代表 ${NECTERE_REPRESENTATIVE}`,
    `     所在地: ${NECTERE_ADDRESS}  電話: ${NECTERE_PHONE}  メール: ${NECTERE_EMAIL}`,
    "2. 本サービスを受ける者 (以下「受講者」という) は次のとおりとする。",
    `   氏名: ${input.studentDisplayName}`,
    input.studentFurigana ? `   ふりがな: ${input.studentFurigana}` : null,
    input.studentBirthdate ? `   生年月日: ${formatBirthdateJa(input.studentBirthdate)}` : null,
    `   連絡先: ${input.studentEmail}`,
    `   住所: ${address}`,
    "3. 受講者が未成年である場合、甲は受講者の親権者または法定代理人として本契約を締結するものとし、受講者による本サービスの利用について包括的に同意する。",
    "4. 受講者が成年である場合、受講者自身を甲として契約を締結することができる。",
    "",

    // ── 第2条 ──
    "第2条 (サービス内容)",
    "1. 乙は甲および受講者に対し、契約プランに応じて以下のサービスを提供する。",
    "   Essential プラン",
    "     - 受講者の練習日程に合わせた日割り学習計画の作成",
    "     - 週1回のオンライン面談 (1回30分)",
    "   Basic プラン",
    "     - Essential プランの全内容",
    "     - 毎日のチャットによる学習進捗確認",
    "2. 面談はオンライン会議ツール (Zoom 等、乙が指定するもの) により実施する。",
    "3. 面談の日程変更は前日までに連絡するものとする。ただし、講師の了承があった場合はその限りではない。当日キャンセルは原則振替不可とし、やむを得ない場合を除き受講者の出席率に影響する。個別指導についても同様とする。",
    "4. 教材は市販の参考書等を各家庭で用意するものとし、教材費は本契約の料金に含まれない。",
    "",

    // ── 第3条 ──
    "第3条 (契約プランおよび料金)",
    "1. 甲が申し込むプランおよび料金は次のとおりとする。",
    `   プラン         : ${input.planLabel}`,
    `   月額料金       : ${monthlyFee} (税込)`,
    `   入塾金         : ${formatYen(enrollmentFee)} (税込・初回のみ)`,
    `   システム管理費 : ${formatYen(SYSTEM_FEE_MONTHLY_YEN)} (税込・月次)`,
    hasTeam
      ? `   ※ 本契約は「${input.teamLabel}」経由の申込であり、提携特別価格が適用されています。`
      : null,
    input.hasSiblingDiscount
      ? "   ※ 兄弟姉妹での入会につき、入塾金は半額を適用しています。"
      : null,
    "2. 初月の月額料金は、利用開始日から当月末日までの日割り計算とする。",
    "3. 兄弟姉妹で入会する場合、2人目以降の入塾金は半額とする。",
    `4. 乙は、料金を改定する場合、適用開始の${FEE_REVISION_NOTICE_MONTHS}ヶ月前までに甲に通知する。料金改定に同意しない場合、甲は第7条の定めにかかわらず改定適用日の前日をもって本契約を解約できる。`,
    "",

    // ── 第4条 ──
    "第4条 (支払方法)",
    "1. 甲は、月額料金を当月分として前月末日までに、乙の指定する銀行口座に振り込む方法により支払う。",
    "2. 振込手数料は甲の負担とする。",
    "3. 入塾金およびシステム管理費 (初回分) は、初回の月額料金と併せて支払う。",
    "4. 支払いが遅延した場合、乙は甲に催告のうえ、サービスの提供を一時停止することができる。",
    "",

    // ── 第5条 ──
    "第5条 (契約期間および更新)",
    "1. 本契約の期間は、利用開始日から当月末日までとし、いずれかの当事者から解約の意思表示がない限り、1ヶ月単位で自動更新される。",
    "2. 前項にかかわらず、受講者の卒業・進学等の事情により、甲乙協議のうえ契約期間を定めることができる。",
    "",

    // ── 第6条 ──
    "第6条 (クーリング・オフ)",
    `1. 甲は、本契約書面を受領した日から起算して${COOLING_OFF_DAYS}日以内であれば、書面または電磁的記録により、無条件で本契約の解除 (クーリング・オフ) をすることができる。`,
    "2. クーリング・オフがなされた場合、乙は受領済みの金銭全額を速やかに返還し、甲に対して損害賠償や違約金の支払いを請求しない。",
    "3. クーリング・オフは、甲が解除の通知を発した時に効力を生じる。",
    "",

    // ── 第7条 ──
    "第7条 (中途解約)",
    "1. 甲は、解約を希望する月の前月10日までに乙に通知することにより、当月末日をもって本契約を解約することができる。",
    "2. 解約に際し、違約金は発生しない。",
    "3. 前月10日を過ぎた解約通知については、翌月末日をもっての解約として取り扱う。",
    "4. 支払済みの入塾金は、理由のいかんを問わず返還しない。ただし、第6条 (クーリング・オフ) および第9条 (30日全額返金保証) が適用される場合はこの限りでない。",
    "",

    // ── 第8条 ──
    "第8条 (一時休会)",
    "1. 甲は、1ヶ月単位で本サービスの利用を休会することができる。休会を希望する場合、休会開始月の前月10日までに乙に申し出るものとする。休会期間中はシステム管理費も発生しない。",
    "2. 休会期間中の月額料金は発生しない。",
    MAX_PAUSE_MONTHS !== null
      ? `3. 休会は最長 ${MAX_PAUSE_MONTHS} ヶ月までとし、それを超える場合は解約として取り扱う。`
      : "3. 休会期間の上限は別途乙が定めるところによるものとし、上限を超える場合は解約として取り扱う。",
    "",

    // ── 第9条 ──
    "第9条 (30日全額返金保証)",
    "1. 甲は、利用開始日から30日以内に乙所定の方法 (nobilva@nectere.jp 宛、件名「30日返金保証 申請」) で申請することにより、支払済みの月額料金の返金を受けることができる。",
    "2. 返金の対象および条件は、利用規約 (第13条に定めるバージョン) の定めによる。",
    "3. 乙は、申請受領から7営業日以内に返金処理を行う。",
    "4. 教材費 (各家庭で購入した市販教材) は返金の対象外とする。",
    "",

    // ── 第10条 ──
    "第10条 (甲および受講者の遵守事項)",
    "甲および受講者は、以下の行為を行ってはならない。",
    "1. 乙から提供された学習計画・面談資料等を、乙の許可なく第三者に提供・転売・公開する行為",
    "2. 乙のスタッフに対する暴言、ハラスメントその他業務を妨害する行為",
    "3. 本サービスを受講者本人以外の学習支援に利用する行為",
    "4. その他、利用規約に定める禁止事項に該当する行為",
    "",

    // ── 第11条 ──
    "第11条 (サービスの変更・中断・終了)",
    "1. 乙は、やむを得ない事由がある場合、甲に事前に通知のうえ、本サービスの内容を変更し、または提供を一時中断することができる。",
    "2. 乙の責めに帰すべき事由により1ヶ月のうち提供すべき面談が実施できなかった場合、乙は代替日程の設定または当該回相当分の日割り返金により対応する。",
    "3. 乙が本サービス自体を終了する場合、終了日の2ヶ月前までに甲に通知する。この場合、未提供期間分の受領済み料金は全額返還する。",
    "",

    // ── 第12条 ──
    "第12条 (個人情報の取扱い)",
    "1. 乙は、本契約に関して知り得た甲および受講者の個人情報を、プライバシーポリシー (第13条に定めるバージョン) に従って取り扱う。",
    "2. 乙は、甲の事前の同意なく、受講者の氏名・成績等を特定できる形で指導実績等として公表しない。",
    "",

    // ── 第13条 ──
    "第13条 (利用規約等との関係)",
    "1. 本契約に定めのない事項は、以下の規約による。",
    `   利用規約             : バージョン ${input.agreedTermsVersion}`,
    `   プライバシーポリシー : バージョン ${input.agreedPrivacyVersion}`,
    "2. 本契約の内容と利用規約の内容が抵触する場合、本契約が優先する。",
    "3. 甲は、本契約の締結にあたり、前項各規約の内容を確認し、同意したものとする。",
    "",

    // ── 第14条 ──
    "第14条 (免責)",
    "1. 乙は、受講者の成績向上・志望校合格等の成果を保証するものではない。",
    "2. 乙は、乙の責めに帰すべき事由による場合を除き、通信環境の不具合等により生じた損害について責任を負わない。",
    "3. 乙が甲に対して負う損害賠償責任は、乙に故意または重過失がある場合を除き、当該損害が発生した月の月額料金相当額を上限とする。",
    "",

    // ── 第15条 ──
    "第15条 (反社会的勢力の排除)",
    "甲および乙は、自らが暴力団、暴力団員その他これらに準ずる者 (以下「反社会的勢力」という) に該当せず、かつ将来にわたっても該当しないことを表明し、保証する。相手方がこれに違反した場合、催告なく本契約を解除することができる。",
    "",

    // ── 第16条 ──
    "第16条 (契約の変更)",
    "本契約の変更は、甲乙双方の合意 (電磁的方法による合意を含む) によってのみ行うことができる。",
    "",

    // ── 第17条 ──
    "第17条 (協議事項・準拠法・合意管轄)",
    "1. 本契約に定めのない事項または本契約の解釈に疑義が生じた事項については、甲乙誠意をもって協議のうえ解決する。",
    "2. 本契約は日本法に準拠する。",
    "3. 本契約に関する一切の紛争については、東京地方裁判所を第一審の専属的合意管轄裁判所とする。",
    "",

    // ── 第18条 ──
    "第18条 (契約の成立)",
    "1. 本契約は、甲が本契約書の内容および第13条各規約に同意のうえ、乙所定の電子的方法により署名した時点で成立する。",
    "2. 本契約は電磁的記録により作成・保存され、書面の交付に代えて電磁的方法により甲に提供される。",
    "",

    // ── 署名欄 ──
    "───── 署名欄 ─────",
    "",
    "  甲 (契約者)",
    `    氏名       : ${parentName}`,
    input.parentFurigana ? `    ふりがな   : ${input.parentFurigana}` : null,
    `    署名日時   : ${signedAtIso}`,
    `                  (日本時間: ${signedAtJst})`,
    "    署名方式   : 本フォームによる電磁的方法 (第18条)",
    "",
    "  乙 (提供者)",
    `    Nectere (屋号)  代表 ${NECTERE_REPRESENTATIVE}`,
    `    所在地      : ${NECTERE_ADDRESS}`,
    "    署名方式    : 本契約書テンプレートの発行をもって記名 (電磁的記名)",
    "",
    `  契約 ID      : ${contractId}`,
    "",
    "以上",
  ];

  return lines
    .filter((line): line is string => line !== null)
    .join("\n")
    .replace(/\n{3,}/g, "\n\n");
}

export function hashContractDocument(document: string): string {
  return createHash("sha256").update(document).digest("hex");
}
