"use client";

import { useMemo, useState } from "react";
import { renderInstructorContractDocument } from "@/lib/instructor/contract-doc";
import {
  CONTRACT_TERM_YEARS,
  DUTY_LABELS,
  MIN_INSTRUCTOR_AGE,
  NON_SOLICIT_MONTHS,
  PAYMENT_TERMS_LABEL,
  TERMINATION_NOTICE_DAYS,
  ageOn,
  formatDateJa,
  formatYen,
  type DutyCode,
  type RateItem,
} from "@/lib/instructor/terms";

type InviteProps = {
  id: string;
  invitedName: string;
  invitedEmail: string;
  duties: DutyCode[];
  rates: RateItem[];
  startDate: string;
  conditionsNote: string | null;
  invitedAtIso: string;
  expiresAtIso: string;
};

type FormState = {
  display_name: string;
  furigana: string;
  email: string;
  phone: string;
  birthdate: string;
  address_prefecture: string;
  address_line: string;
  business_name: string;
  invoice_number: string;
};

type SignResult = { contractId: string; pdfUrl: string; signedAtIso: string };

const PREFECTURES = [
  "北海道", "青森県", "岩手県", "宮城県", "秋田県", "山形県", "福島県", "茨城県", "栃木県", "群馬県",
  "埼玉県", "千葉県", "東京都", "神奈川県", "新潟県", "富山県", "石川県", "福井県", "山梨県", "長野県",
  "岐阜県", "静岡県", "愛知県", "三重県", "滋賀県", "京都府", "大阪府", "兵庫県", "奈良県", "和歌山県",
  "鳥取県", "島根県", "岡山県", "広島県", "山口県", "徳島県", "香川県", "愛媛県", "高知県", "福岡県",
  "佐賀県", "長崎県", "熊本県", "大分県", "宮崎県", "鹿児島県", "沖縄県",
];

const isValidFurigana = (v: string) => /^[ぁ-んー\s　]+$/.test(v.trim());
const isValidEmail = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim());
const isValidInvoice = (v: string) => v.trim() === "" || /^T\d{13}$/.test(v.trim());

function formatJstDateTime(iso: string): string {
  return new Date(iso).toLocaleString("ja-JP", {
    timeZone: "Asia/Tokyo",
    year: "numeric",
    month: "long",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function InstructorContractForm({
  token,
  invite,
  agreementVersion,
  privacyVersion,
}: {
  token: string;
  invite: InviteProps;
  agreementVersion: string;
  privacyVersion: string;
}) {
  const [step, setStep] = useState<0 | 1 | 2>(0);
  const [form, setForm] = useState<FormState>({
    display_name: invite.invitedName,
    furigana: "",
    email: invite.invitedEmail,
    phone: "",
    birthdate: "",
    address_prefecture: "",
    address_line: "",
    business_name: "",
    invoice_number: "",
  });
  const [consent, setConsent] = useState({ agreement: false, privacy: false });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<SignResult | null>(null);

  const set = (key: keyof FormState) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setForm({ ...form, [key]: e.target.value });

  const hasChat = invite.duties.includes("chat");
  const planIncluded = invite.duties.includes("plan") && !invite.rates.some((r) => r.code === "plan");
  const todayIso = new Date().toISOString().slice(0, 10);
  const underAge = form.birthdate !== "" && ageOn(form.birthdate, new Date()) < MIN_INSTRUCTOR_AGE;

  // 入力ステップで足りないもの。ボタンを押せない理由として画面に出す。
  const missing: string[] = [];
  if (!form.display_name.trim()) missing.push("氏名");
  if (!isValidFurigana(form.furigana)) missing.push("ふりがな");
  if (!isValidEmail(form.email)) missing.push("メールアドレス");
  if (!form.phone.trim()) missing.push("電話番号");
  if (!form.birthdate || underAge) missing.push("生年月日");
  if (!form.address_prefecture) missing.push("都道府県");
  if (!form.address_line.trim()) missing.push("市区町村以降の住所");
  if (!isValidInvoice(form.invoice_number)) missing.push("インボイス登録番号の形式");

  // 講師が読む全文。サーバも同じ関数で組み立てて SHA-256 を取る (署名日時と
  // 前後の空白だけが異なる)。
  const documentText = useMemo(
    () =>
      renderInstructorContractDocument({
        contractId: invite.id,
        displayName: form.display_name.trim(),
        furigana: form.furigana.trim(),
        email: form.email.trim(),
        phone: form.phone.trim(),
        addressPrefecture: form.address_prefecture,
        addressLine: form.address_line.trim(),
        businessName: form.business_name.trim() || null,
        invoiceNumber: form.invoice_number.trim() || null,
        duties: invite.duties,
        rates: invite.rates,
        startDate: invite.startDate,
        conditionsNote: invite.conditionsNote,
        agreementVersion,
        agreedPrivacyVersion: privacyVersion,
        invitedAt: new Date(invite.invitedAtIso),
        signedAt: null,
      }),
    [form, invite, agreementVersion, privacyVersion]
  );

  async function sign() {
    setError(null);
    setSubmitting(true);
    try {
      const res = await fetch(`/api/instructor/${token}/sign`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ instructor: form, consent, agreement_version: agreementVersion }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        setError(json?.error?.message ?? "送信に失敗しました。時間をおいて、もう一度「同意して契約を締結する」を押してください。");
        return;
      }
      setResult({
        contractId: json.data.instructor_contract_id,
        pdfUrl: json.data.pdf_url,
        signedAtIso: json.data.signed_at,
      });
      window.scrollTo({ top: 0 });
    } catch {
      setError("通信に失敗しました。電波の良い場所で、もう一度「同意して契約を締結する」を押してください。");
    } finally {
      setSubmitting(false);
    }
  }

  const go = (s: 0 | 1 | 2) => {
    setError(null);
    setStep(s);
    window.scrollTo({ top: 0 });
  };

  // ── 締結完了 ─────────────────────────────────────────────
  if (result) {
    return (
      <div className="card instructor-form">
        <section className="done">
          <p className="done__status">締結が完了しました</p>
          <h2 className="done__title">
            <span className="done__name">{form.display_name.trim()} 様</span>
            ご契約ありがとうございます
          </h2>
          <p className="done__lead">契約書 PDF を次のアドレスにお送りしました。念のため、この画面からも保存しておいてください。</p>
          <p className="done__email">{form.email.trim()}</p>

          <a className="done__pdf" href={result.pdfUrl} target="_blank" rel="noreferrer">
            契約書 PDF を保存する
          </a>

          <dl className="contract-summary done__meta" aria-label="契約の記録">
            <div className="contract-summary__row">
              <dt>締結日時</dt>
              <dd>{formatJstDateTime(result.signedAtIso)}</dd>
            </div>
            <div className="contract-summary__row">
              <dt>契約 ID</dt>
              <dd className="done__id">{result.contractId}</dd>
            </div>
          </dl>

          <div className="contract-overview__group done__next">
            <div className="contract-overview__label">このあとの流れ</div>
            <ol>
              <li>
                <span className="done__next-title">報酬の振込先を登録</span>
                <span className="done__next-desc">運営から登録方法をご連絡します。口座番号は契約書には記載しません。</span>
              </li>
              <li>
                <span className="done__next-title">講師アカウントの発行</span>
                <span className="done__next-desc">学習計画アプリのログイン方法をメールでお送りします。</span>
              </li>
              <li>
                <span className="done__next-title">担当する受講者のご相談</span>
                <span className="done__next-desc">
                  業務開始日 ({formatDateJa(invite.startDate)}) に向けて、担当をご相談します。お引き受けは自由に判断いただけます。
                </span>
              </li>
            </ol>
          </div>

          <p className="done__contact">
            ご不明点は <a href="mailto:nobilva@nectere.jp">nobilva@nectere.jp</a> までお問い合わせください。
          </p>
        </section>
      </div>
    );
  }

  return (
    <div className="card instructor-form">
      <div className="step-progress" aria-label={`ステップ ${step + 1} / 3`}>
        {[0, 1, 2].map((n) => (
          <span key={n} className={n <= step ? "active" : ""} />
        ))}
      </div>
      <p className="step-caption">
        ステップ {step + 1} / 3 ・ {["条件の確認", "ご本人情報の入力", "契約書の確認と締結"][step]}
      </p>

      {/* ── ステップ 1: 条件の確認 ───────────────────────────── */}
      {step === 0 && (
        <section className="contract-overview">
          <h2>{invite.invitedName} 様へのご提示条件</h2>
          <p className="contract-overview__lead">
            Nobilva の講師業務をお引き受けいただきありがとうございます。以下の条件で業務委託契約を結びます。契約書の全文は最後の画面で確認できます。
          </p>

          <dl className="contract-summary key-facts" aria-label="業務の概要">
            <div className="contract-summary__row">
              <dt>お願いする業務</dt>
              <dd className="key-facts__value">{invite.duties.map((d) => DUTY_LABELS[d].label).join("・")}</dd>
            </div>
            <div className="contract-summary__row">
              <dt>業務開始日</dt>
              <dd className="key-facts__value">{formatDateJa(invite.startDate)}</dd>
            </div>
          </dl>

          <div className="contract-overview__group">
            <div className="contract-overview__label">報酬 (税込)</div>
            <ul className="rate-list">
              {invite.rates.map((r) => (
                <li key={r.code} className="rate-list__row">
                  <span className="rate-list__name">
                    {r.label}
                    <span className="rate-list__unit">{r.unit}</span>
                  </span>
                  <span className="rate-list__price">{formatYen(r.unit_price_yen)}</span>
                </li>
              ))}
              {planIncluded && (
                <li className="rate-list__row">
                  <span className="rate-list__name">
                    学習計画の作成
                    <span className="rate-list__unit">面談の報酬に含む</span>
                  </span>
                  <span className="rate-list__price rate-list__price--muted">—</span>
                </li>
              )}
            </ul>
            <p className="contract-overview__note rate-list__foot">
              {PAYMENT_TERMS_LABEL}。銀行振込で、振込手数料は運営が負担します。
            </p>
          </div>

          <div className="contract-overview__group">
            <div className="contract-overview__label">業務と働き方</div>
            <ul>
              <li>雇用ではなく業務委託 (準委任) です。担当を引き受けるかどうかは自由に決められます</li>
              <li>指導の進め方・時間・場所はご自身の裁量で決められます (オンライン)</li>
              <li>他のお仕事との掛け持ちは自由です。Nobilva の受講者と直接契約することのみ、契約終了後 {NON_SOLICIT_MONTHS} ヶ月まで禁止です</li>
            </ul>
          </div>

          {hasChat && (
            <div className="contract-overview__group">
              <div className="contract-overview__label">チャットフォローを休むとき</div>
              <ul>
                <li>原則として前日まで、遅くとも当日の正午までに運営へ連絡すれば、その日は運営が代わりに対応します</li>
                <li>代わりに対応した日の報酬は発生しません</li>
              </ul>
            </div>
          )}

          <div className="contract-overview__group">
            <div className="contract-overview__label">期間・キャンセル</div>
            <ul>
              <li>契約期間は {CONTRACT_TERM_YEARS} 年 (自動更新)。{TERMINATION_NOTICE_DAYS} 日前の連絡でいつでも解約できます</li>
              <li>受講者都合の当日キャンセル (振替なし) は、実施したものとして報酬をお支払いします</li>
            </ul>
          </div>

          {invite.conditionsNote && (
            <div className="contract-overview__group">
              <div className="contract-overview__label">特記事項</div>
              <p className="contract-overview__text">{invite.conditionsNote}</p>
            </div>
          )}

          <p className="contract-overview__note">
            このリンクの有効期限: {formatJstDateTime(invite.expiresAtIso)} まで
          </p>

          <div className="button-row">
            <button type="button" className="primary" onClick={() => go(1)}>
              本人情報の入力へ進む
            </button>
          </div>
        </section>
      )}

      {/* ── ステップ 2: ご本人情報 ───────────────────────────── */}
      {step === 1 && (
        <section>
          <h2>ご本人情報の入力</h2>
          <p className="contract-overview__lead">
            契約書の受託者欄に記載します。報酬の振込先口座は、締結後に運営から別途ご案内します (ここでは入力しません)。
          </p>

          <p className="subgroup-label">お名前と連絡先</p>
          <label htmlFor="display_name">氏名<span className="chip req">必須</span></label>
          <input id="display_name" value={form.display_name} onChange={set("display_name")} autoComplete="name" />

          <label htmlFor="furigana">ふりがな<span className="chip req">必須</span></label>
          <input
            id="furigana"
            value={form.furigana}
            onChange={set("furigana")}
            placeholder="やまだ はなこ"
            autoComplete="off"
            aria-invalid={form.furigana !== "" && !isValidFurigana(form.furigana)}
          />
          {form.furigana !== "" && !isValidFurigana(form.furigana) && (
            <p className="field-error">ひらがなでご入力ください。</p>
          )}

          <label htmlFor="email">メールアドレス<span className="chip req">必須</span></label>
          <input id="email" type="email" value={form.email} onChange={set("email")} autoComplete="email" />
          <p className="field-hint">締結後の契約書 PDF はこのアドレスに届きます。</p>

          <label htmlFor="phone">電話番号<span className="chip req">必須</span></label>
          <input id="phone" type="tel" value={form.phone} onChange={set("phone")} autoComplete="tel" placeholder="090-1234-5678" />

          <label htmlFor="birthdate">生年月日<span className="chip req">必須</span></label>
          <input id="birthdate" type="date" min="1900-01-01" max={todayIso} value={form.birthdate} onChange={set("birthdate")} />
          {underAge ? (
            <p className="field-error">{MIN_INSTRUCTOR_AGE} 歳以上の方のみご契約いただけます。</p>
          ) : (
            <p className="field-hint">{MIN_INSTRUCTOR_AGE} 歳以上であることの確認に使います。</p>
          )}

          <p className="subgroup-label">住所</p>
          <label htmlFor="address_prefecture">都道府県<span className="chip req">必須</span></label>
          <select id="address_prefecture" value={form.address_prefecture} onChange={set("address_prefecture")}>
            <option value="">選択してください</option>
            {PREFECTURES.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
          <label htmlFor="address_line">市区町村・番地・建物名<span className="chip req">必須</span></label>
          <input id="address_line" value={form.address_line} onChange={set("address_line")} autoComplete="street-address" />

          <p className="subgroup-label">個人事業主として登録している方のみ</p>
          <label htmlFor="business_name">屋号<span className="chip opt">任意</span></label>
          <input id="business_name" value={form.business_name} onChange={set("business_name")} />
          <label htmlFor="invoice_number">インボイス登録番号<span className="chip opt">任意</span></label>
          <input
            id="invoice_number"
            value={form.invoice_number}
            onChange={set("invoice_number")}
            placeholder="T1234567890123"
            inputMode="text"
            aria-invalid={!isValidInvoice(form.invoice_number)}
          />
          {isValidInvoice(form.invoice_number) ? (
            <p className="field-hint">登録していない場合は空欄のままで問題ありません。</p>
          ) : (
            <p className="field-error">「T」に続けて 13 桁の数字でご入力ください。</p>
          )}

          {missing.length > 0 && (
            <p className="missing-hint">未入力または確認が必要な項目: {missing.join("、")}</p>
          )}
          <div className="button-row">
            <button type="button" className="secondary" onClick={() => go(0)}>
              戻る
            </button>
            <button type="button" className="primary" disabled={missing.length > 0} onClick={() => go(2)}>
              契約書の確認へ進む
            </button>
          </div>
        </section>
      )}

      {/* ── ステップ 3: 契約書の確認と締結 ─────────────────────── */}
      {step === 2 && (
        <section>
          <h2>契約書の確認と締結</h2>

          <dl className="contract-summary" aria-label="入力内容">
            <div className="contract-summary__row">
              <dt>受託者</dt>
              <dd>
                <span className="contract-summary__name">{form.display_name.trim()}</span>
                <span className="contract-summary__email">{form.furigana.trim()}</span>
              </dd>
            </div>
            <div className="contract-summary__row">
              <dt>連絡先</dt>
              <dd>
                <span>{form.email.trim()}</span>
                <span className="contract-summary__email">{form.phone.trim()}</span>
              </dd>
            </div>
            <div className="contract-summary__row">
              <dt>住所</dt>
              <dd>
                {form.address_prefecture} {form.address_line.trim()}
              </dd>
            </div>
            {(form.business_name.trim() || form.invoice_number.trim()) && (
              <div className="contract-summary__row">
                <dt>屋号・インボイス</dt>
                <dd>
                  {form.business_name.trim() && <span>{form.business_name.trim()}</span>}
                  {form.invoice_number.trim() && (
                    <span className="contract-summary__email">{form.invoice_number.trim()}</span>
                  )}
                </dd>
              </div>
            )}
            <div className="contract-summary__row">
              <dt>業務開始日</dt>
              <dd>{formatDateJa(invite.startDate)}</dd>
            </div>
          </dl>
          <button type="button" className="text-link" onClick={() => go(1)}>
            入力内容を修正する
          </button>

          <p className="agreement-heading">契約書の全文</p>
          <p className="field-hint agreement-hint">
            枠内をスクロールして最後までお読みください。末尾に、報酬や支払期日をまとめた「個別条件書」があります。
          </p>
          <pre className="agreement-text" tabIndex={0} aria-label="契約書全文">
            {documentText}
          </pre>

          <div className="consent-group">
            <label className="checkbox-row">
              <input
                type="checkbox"
                checked={consent.agreement}
                onChange={(e) => setConsent({ ...consent, agreement: e.target.checked })}
              />
              <span>上記の業務委託契約書 (個別条件書を含む) の内容に同意します</span>
            </label>
            <label className="checkbox-row">
              <input
                type="checkbox"
                checked={consent.privacy}
                onChange={(e) => setConsent({ ...consent, privacy: e.target.checked })}
              />
              <span>
                <a href="https://www.nectere.jp/ja/legal/privacy-policy" target="_blank" rel="noreferrer">
                  プライバシーポリシー
                </a>
                に従ってご本人情報が取り扱われることに同意します
              </span>
            </label>
          </div>

          {!submitting && (!consent.agreement || !consent.privacy) && (
            <p className="missing-hint">上の 2 つの同意にチェックを入れると締結できます。</p>
          )}
          {error && <p className="error">{error}</p>}
          <div className="button-row">
            <button type="button" className="secondary" onClick={() => go(1)} disabled={submitting}>
              戻る
            </button>
            <button
              type="button"
              className="primary"
              disabled={submitting || !consent.agreement || !consent.privacy}
              onClick={sign}
            >
              {submitting ? (
                <>
                  締結しています<span className="dots" aria-hidden="true" />
                </>
              ) : (
                "同意して契約を締結する"
              )}
            </button>
          </div>
        </section>
      )}
    </div>
  );
}
