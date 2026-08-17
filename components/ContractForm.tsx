"use client";

import { useMemo, useState, type ReactNode } from "react";
import {
  ENROLLMENT_FEE_BASE_YEN,
  ENROLLMENT_FEE_TEAM_YEN,
  SYSTEM_FEE_MONTHLY_YEN,
  computeEnrollmentFee,
} from "@/lib/fees";

type Plan = { code: string; label: string; monthly_fee_yen: number };
type Team = { slug: string; label: string };

// プラン特典コピー (UI 表示専用)。契約書本文の記述とは別に管理する。
const PLAN_FEATURES: Record<string, { tagline: string; items: string[] }> = {
  essential: {
    tagline: "はじめての方向け。学習計画と週1回の面談。",
    items: [
      "受講者の練習日程に合わせた日割り学習計画",
      "週1回のオンライン面談 (1回30分)",
    ],
  },
  basic: {
    tagline: "毎日のチャットで学習進捗を伴走。",
    items: [
      "Essential プランの全内容",
      "毎日のチャットによる学習進捗確認",
    ],
  },
};

function formatYen(n: number): string {
  return `¥${n.toLocaleString("ja-JP")}`;
}

type FormState = {
  student: { email: string; display_name: string; furigana: string; birthdate: string };
  parent: { email: string; display_name: string; furigana: string; phone: string };
  address: { full: string };
  planCode: string;
  // 兄弟姉妹の 2 人目以降なら true。入塾金半額の対象となる。
  hasSiblingDiscount: boolean;
  consent: { terms: boolean; privacy: boolean };
};

type SubmitResult = {
  contract_id: string;
  contract_document_sha256: string;
  dispatches: {
    nobilva: { ok: boolean; status: number };
    dashboard: { ok: boolean; status: number };
  };
  note: string;
};

const INITIAL: FormState = {
  student: { email: "", display_name: "", furigana: "", birthdate: "" },
  parent: { email: "", display_name: "", furigana: "", phone: "" },
  address: { full: "" },
  planCode: "",
  hasSiblingDiscount: false,
  consent: { terms: false, privacy: false },
};

// ふりがなはひらがな (ぁ-ん)、長音符、半角/全角スペースのみ許容。
// 「次へ」ボタンの gate 用。空文字は false を返す (必須入力なので)。
const HIRAGANA_RE = /^[ぁ-んー\s　]+$/;
function isValidFurigana(value: string): boolean {
  return HIRAGANA_RE.test(value.trim()) && value.trim().length > 0;
}

function formatBirthdate(value: string): string {
  const m = value.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return value;
  return `${m[1]}年${Number(m[2])}月${Number(m[3])}日`;
}

export function ContractForm({ plans, team }: { plans: Plan[]; team?: Team }) {
  const [step, setStep] = useState<0 | 1 | 2 | 3 | 4>(0);
  // step 0 (welcome) の直後、入力に入る前に契約要点サマリーを差し込むためのフラグ。
  const [contractShown, setContractShown] = useState(false);
  const [state, setState] = useState<FormState>(INITIAL);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [result, setResult] = useState<SubmitResult | null>(null);

  const selectedPlan = useMemo(
    () => plans.find((p) => p.code === state.planCode) ?? null,
    [plans, state.planCode]
  );

  // <input type="date"> に max を渡さないと Chrome では年フィールドに 6 桁打ててしまう。
  const todayIso = useMemo(() => {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, "0");
    const d = String(now.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }, []);

  const previewRows = useMemo(() => {
    if (!selectedPlan) return [] as { label: string; value: ReactNode }[];
    const missing = (
      <span className="contract-summary__missing">(未入力)</span>
    );
    const nameEmail = (name: string, furigana: string, email: string) => (
      <>
        <span className="contract-summary__name">{name || missing}</span>
        {furigana && (
          <span className="contract-summary__note">ふりがな: {furigana}</span>
        )}
        <span className="contract-summary__email">
          {email ? `<${email}>` : ""}
        </span>
      </>
    );
    const rows: { label: string; value: ReactNode }[] = [
      {
        label: "甲 (保護者)",
        value: nameEmail(state.parent.display_name, state.parent.furigana, state.parent.email),
      },
      { label: "乙", value: "Nectere" },
      {
        label: "受講者",
        value: nameEmail(state.student.display_name, state.student.furigana, state.student.email),
      },
    ];
    if (state.student.birthdate) {
      rows.push({
        label: "生年月日",
        value: formatBirthdate(state.student.birthdate),
      });
    }
    if (state.address.full) {
      rows.push({ label: "住所", value: state.address.full });
    }
    rows.push({
      label: "プラン",
      value: (
        <>
          <span className="contract-summary__plan">{selectedPlan.label}</span>
          <span className="contract-summary__fee">
            月額 {formatYen(selectedPlan.monthly_fee_yen)}
          </span>
        </>
      ),
    });
    const enrollmentFee = computeEnrollmentFee(Boolean(team), state.hasSiblingDiscount);
    rows.push({
      label: "入塾金",
      value: (
        <>
          <span>{formatYen(enrollmentFee)}</span>
          <span className="contract-summary__note">初回のみ</span>
          {state.hasSiblingDiscount && (
            <span className="contract-summary__note">兄弟割引 適用</span>
          )}
        </>
      ),
    });
    rows.push({
      label: "システム管理費",
      value: (
        <>
          <span>{formatYen(SYSTEM_FEE_MONTHLY_YEN)}</span>
          <span className="contract-summary__note">月次</span>
        </>
      ),
    });
    if (team) {
      rows.push({
        label: "紹介元",
        value: (
          <>
            {team.label}
            <span className="contract-summary__note">
              (提携特別価格を適用)
            </span>
          </>
        ),
      });
    }
    return rows;
  }, [selectedPlan, state, team]);

  function goNext(next: 0 | 1 | 2 | 3 | 4) {
    setError(null);
    setStep(next);
  }

  async function openPreview() {
    setError(null);
    if (!selectedPlan) {
      setError("プランを選択してください");
      return;
    }
    setPreviewLoading(true);
    try {
      const res = await fetch("/api/contract/preview", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          student: {
            email: state.student.email,
            display_name: state.student.display_name,
            furigana: state.student.furigana || undefined,
            birthdate: state.student.birthdate,
          },
          parent: {
            email: state.parent.email,
            display_name: state.parent.display_name,
            furigana: state.parent.furigana || undefined,
            phone: state.parent.phone || undefined,
          },
          address: { line: state.address.full },
          plan: {
            code: selectedPlan.code,
            label: selectedPlan.label,
            monthly_fee_yen: selectedPlan.monthly_fee_yen,
          },
          team,
          has_sibling_discount: state.hasSiblingDiscount,
        }),
      });
      if (!res.ok) {
        // preview は同意チェック無しでも押せるので、失敗時はエラー表示だけに
        // 留めて submit ボタンは押せる状態を維持する。
        console.error("[preview] failed", res.status);
        setError("プレビューの生成に失敗しました。時間をおいて再度お試しください。");
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      window.open(url, "_blank", "noopener,noreferrer");
      // Object URL は開かれたタブが保持する。1 分後に revoke してメモリを
      // 解放する (十分に大きな余裕を持たせて、タブの読み込みが完了するのを
      // 待つ)。
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (err) {
      console.error("[preview] network error", err);
      setError("プレビューの通信に失敗しました。ネットワーク接続をご確認ください。");
    } finally {
      setPreviewLoading(false);
    }
  }

  async function submit() {
    setError(null);
    if (!selectedPlan) {
      setError("プランを選択してください");
      return;
    }
    if (!state.consent.terms || !state.consent.privacy) {
      setError("利用規約およびプライバシーポリシーへの同意が必要です");
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch("/api/contract/submit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          student: {
            email: state.student.email,
            display_name: state.student.display_name,
            furigana: state.student.furigana,
            birthdate: state.student.birthdate,
          },
          parent: {
            email: state.parent.email,
            display_name: state.parent.display_name,
            furigana: state.parent.furigana,
            phone: state.parent.phone || undefined,
          },
          address: {
            line: state.address.full,
          },
          plan: {
            code: selectedPlan.code,
            label: selectedPlan.label,
            monthly_fee_yen: selectedPlan.monthly_fee_yen,
          },
          team,
          has_sibling_discount: state.hasSiblingDiscount,
          consent: { terms: state.consent.terms, privacy: state.consent.privacy },
        }),
      });
      const text = await res.text();
      let json: { data?: SubmitResult; error?: { message?: string } } | null = null;
      try {
        json = text ? JSON.parse(text) : null;
      } catch {
        json = null;
      }
      if (!res.ok || !json) {
        // json.error.message はサーバ側で user 向け文言に整形済み。JSON パース
        // 失敗など想定外時は generic 文言 (raw body は console のみ)。
        if (!json) {
          console.error("[submit] non-JSON response", res.status, text);
        }
        setError(
          json?.error?.message
            ?? "送信に失敗しました。時間をおいて再度お試しください。"
        );
        return;
      }
      if (json.error) {
        setError(json.error.message ?? "送信に失敗しました。時間をおいて再度お試しください。");
        return;
      }
      if (json.data) setResult(json.data);
    } catch (err) {
      // fetch 自体が失敗 (ネットワーク断など)。詳細は console のみ。
      console.error("[submit] network error", err);
      setError("通信に失敗しました。ネットワーク接続をご確認のうえ、再度お試しください。");
    } finally {
      setSubmitting(false);
    }
  }

  if (result) {
    return (
      <div className="card">
        <h2>お申込みありがとうございます</h2>
        <div className="success">{result.note}</div>

        <div className="contract-id-block">
          <div className="contract-id-label">契約 ID</div>
          <div className="contract-id-value">{result.contract_id}</div>
          <p className="contract-id-hint">
            お問い合わせの際に必要になります。<strong>スクリーンショットでの保存</strong>、または下の PDF ダウンロードをお願いします。
          </p>
        </div>

        <p style={{ marginTop: 20 }}>
          <a
            className="pdf-download"
            href={`/api/contract/${result.contract_id}/pdf`}
            target="_blank"
            rel="noreferrer"
          >
            契約書 PDF をダウンロード
          </a>
        </p>
      </div>
    );
  }

  return (
    <div className="card">
      {step > 0 && (
        <div className="step-progress" aria-label={`ステップ ${step} / 4`}>
          {[1, 2, 3, 4].map((n) => (
            <span key={n} className={n <= step ? "active" : ""} />
          ))}
        </div>
      )}

      {step === 0 && !contractShown && (
        <section className="welcome">
          {team && (
            <span className="variant-badge">{team.label} 特別価格</span>
          )}
          <p className="lead">
            このたびはご契約いただきありがとうございます。
            <br />
            お子様・保護者様の情報をお伺いします。
          </p>
          <p className="fine">
            ご入力内容は Nobilva 運営者である Nectere が責任をもって取り扱います。
            データの取り扱い詳細は
            <a href="https://www.nectere.jp/ja/legal/privacy-policy" target="_blank" rel="noreferrer">プライバシーポリシー</a>
            をご確認ください。
          </p>
          <div className="button-row">
            <button
              type="button"
              className="primary"
              onClick={() => setContractShown(true)}
            >
              はじめる
            </button>
          </div>
        </section>
      )}

      {step === 0 && contractShown && (
        <section className="contract-overview">
          <h2>契約の要点</h2>
          <p className="contract-overview__lead">
            入力に進む前に、ご契約いただく内容の要点をご確認ください。契約書の全文は最後の確認画面、および契約締結後にダウンロードいただける PDF に記載されています。
          </p>

          <div className="contract-overview__group">
            <div className="contract-overview__label">サービス内容</div>
            <ul>
              <li>Essential / Basic の 2 プランから選択いただきます (プラン選択画面でお選びください)</li>
              <li>受講者の練習日程に合わせた学習計画の作成と、週 1 回のオンライン面談 (1 回 30 分)</li>
              <li>Basic プランは加えて毎日のチャットによる進捗確認</li>
              <li>教材は市販の参考書等を各家庭でご用意いただきます (教材費は契約料金に含まれません)。ご希望の場合は塾専用教材を購入いただくことも可能です</li>
            </ul>
          </div>

          <div className="contract-overview__group">
            <div className="contract-overview__label">料金</div>
            <ul>
              {plans.map((p) => (
                <li key={p.code}>
                  月額: {p.label} {formatYen(p.monthly_fee_yen)} (税込)
                </li>
              ))}
              <li>
                入塾金 (初回のみ): {formatYen(team ? ENROLLMENT_FEE_TEAM_YEN : ENROLLMENT_FEE_BASE_YEN)}
                {team && " (提携特別価格)"}
                、兄弟姉妹の 2 人目以降は半額
              </li>
              <li>システム管理費: {formatYen(SYSTEM_FEE_MONTHLY_YEN)} / 月</li>
            </ul>
          </div>

          <div className="contract-overview__group">
            <div className="contract-overview__label">契約期間・解約</div>
            <ul>
              <li>契約は 1 ヶ月単位で自動更新</li>
              <li>クーリング・オフ: 契約から 8 日以内は無条件で解約 (全額返金)</li>
              <li>中途解約: 前月 10 日までのご連絡で当月末解約 (違約金なし)</li>
              <li>利用開始から 30 日以内の全額返金保証あり</li>
            </ul>
          </div>

          <div className="contract-overview__group">
            <div className="contract-overview__label">一時休会</div>
            <ul>
              <li>1 ヶ月単位で休会が可能 (前月 10 日までに申請)</li>
              <li>休会中は月額料金・システム管理費とも発生しません</li>
            </ul>
          </div>

          <div className="contract-overview__group">
            <div className="contract-overview__label">免責</div>
            <ul>
              <li>成績向上・志望校合格等の成果を保証するものではありません</li>
              <li>損害賠償責任は原則として月額料金相当額を上限とします</li>
            </ul>
          </div>

          <p className="contract-overview__note">
            以上は要点の抜粋です。全条項は確認画面で表示される契約内容、および契約締結後にダウンロード可能な契約書 PDF でご確認いただけます。
          </p>

          <div className="button-row">
            <button
              type="button"
              className="secondary"
              onClick={() => setContractShown(false)}
            >
              戻る
            </button>
            <button
              type="button"
              className="primary"
              onClick={() => {
                setContractShown(false);
                goNext(1);
              }}
            >
              内容を確認しました、入力へ進む
            </button>
          </div>
        </section>
      )}

      {step === 1 && (
        <section>
          <h2>受講者 (お子さま) の情報</h2>
          <label htmlFor="student_name">氏名<span className="chip req">必須</span></label>
          <input
            id="student_name"
            value={state.student.display_name}
            onChange={(e) =>
              setState({ ...state, student: { ...state.student, display_name: e.target.value } })
            }
            required
          />
          <label htmlFor="student_furigana">ふりがな<span className="chip req">必須</span></label>
          <input
            id="student_furigana"
            value={state.student.furigana}
            onChange={(e) =>
              setState({ ...state, student: { ...state.student, furigana: e.target.value } })
            }
            placeholder="やまだ たろう"
            autoComplete="off"
            required
            aria-invalid={
              state.student.furigana.length > 0 && !isValidFurigana(state.student.furigana)
            }
          />
          {state.student.furigana.length > 0 && !isValidFurigana(state.student.furigana) && (
            <p style={{ fontSize: 12, color: "var(--danger, #c00)", marginTop: 4 }}>
              ひらがなでご入力ください。
            </p>
          )}
          <label htmlFor="student_birthdate">生年月日<span className="chip req">必須</span></label>
          <input
            id="student_birthdate"
            type="date"
            min="1900-01-01"
            max={todayIso}
            value={state.student.birthdate}
            onChange={(e) =>
              setState({ ...state, student: { ...state.student, birthdate: e.target.value } })
            }
            required
          />
          <label htmlFor="student_email">お子様のメールアドレス<span className="chip req">必須</span></label>
          <input
            id="student_email"
            type="email"
            value={state.student.email}
            onChange={(e) =>
              setState({ ...state, student: { ...state.student, email: e.target.value } })
            }
            required
          />
          <div className="button-row">
            <button type="button" className="secondary" onClick={() => goNext(0)}>戻る</button>
            <button
              type="button"
              className="primary"
              disabled={
                !state.student.display_name ||
                !isValidFurigana(state.student.furigana) ||
                !state.student.birthdate ||
                !state.student.email
              }
              onClick={() => goNext(2)}
            >
              次へ
            </button>
          </div>
        </section>
      )}

      {step === 2 && (
        <section>
          <h2>保護者情報</h2>
          <label htmlFor="parent_name">氏名<span className="chip req">必須</span></label>
          <input
            id="parent_name"
            value={state.parent.display_name}
            onChange={(e) => setState({ ...state, parent: { ...state.parent, display_name: e.target.value } })}
            required
          />
          <label htmlFor="parent_furigana">ふりがな<span className="chip req">必須</span></label>
          <input
            id="parent_furigana"
            value={state.parent.furigana}
            onChange={(e) => setState({ ...state, parent: { ...state.parent, furigana: e.target.value } })}
            placeholder="やまだ はなこ"
            autoComplete="off"
            required
            aria-invalid={
              state.parent.furigana.length > 0 && !isValidFurigana(state.parent.furigana)
            }
          />
          {state.parent.furigana.length > 0 && !isValidFurigana(state.parent.furigana) && (
            <p style={{ fontSize: 12, color: "var(--danger, #c00)", marginTop: 4 }}>
              ひらがなでご入力ください。
            </p>
          )}
          <label htmlFor="parent_email">保護者様のメールアドレス<span className="chip req">必須</span></label>
          <input
            id="parent_email"
            type="email"
            value={state.parent.email}
            onChange={(e) => setState({ ...state, parent: { ...state.parent, email: e.target.value } })}
            required
          />
          <p style={{ fontSize: 12, color: "var(--text-sub)", marginTop: 6 }}>
            アカウント発行案内および、パスキー / パスワード紛失時のリセットリンクの送信先となります。
          </p>
          <label htmlFor="parent_phone">電話番号<span className="chip opt">任意</span></label>
          <input
            id="parent_phone"
            value={state.parent.phone}
            onChange={(e) => setState({ ...state, parent: { ...state.parent, phone: e.target.value } })}
          />
          <label htmlFor="addr">住所<span className="chip req">必須</span></label>
          <input
            id="addr"
            value={state.address.full}
            onChange={(e) => setState({ ...state, address: { full: e.target.value } })}
            placeholder="東京都渋谷区神宮前 1-2-3 ○○マンション 101"
            required
          />

          <div className="section-divider" role="presentation" />
          <div className="subgroup-label">ご家族について</div>
          <label className="checkbox-row">
            <input
              type="checkbox"
              checked={state.hasSiblingDiscount}
              onChange={(e) =>
                setState({ ...state, hasSiblingDiscount: e.target.checked })
              }
            />
            <span>
              すでに Nobilva に在籍している兄弟姉妹がいる
              <br />
              <span style={{ color: "var(--text-sub)", fontSize: 12 }}>
                2 人目以降のご入会は入塾金が半額となります。
              </span>
            </span>
          </label>

          <div className="button-row">
            <button type="button" className="secondary" onClick={() => goNext(1)}>戻る</button>
            <button
              type="button"
              className="primary"
              disabled={
                !state.parent.display_name ||
                !isValidFurigana(state.parent.furigana) ||
                !state.parent.email ||
                !state.address.full
              }
              onClick={() => goNext(3)}
            >
              次へ
            </button>
          </div>
        </section>
      )}

      {step === 3 && (
        <section>
          <h2>プラン選択</h2>
          <div className="plan-cards" role="radiogroup" aria-label="プラン">
            {plans.map((p) => {
              const selected = state.planCode === p.code;
              const features = PLAN_FEATURES[p.code];
              return (
                <label
                  key={p.code}
                  className={`plan-card${selected ? " is-selected" : ""}`}
                >
                  <input
                    type="radio"
                    name="plan"
                    value={p.code}
                    checked={selected}
                    onChange={() => setState({ ...state, planCode: p.code })}
                  />
                  <div className="plan-card__body">
                    <div className="plan-card__head">
                      <span className="plan-card__label">{p.label}</span>
                      <span className="plan-card__price">
                        {formatYen(p.monthly_fee_yen)}
                        <span className="plan-card__unit">/ 月 (税込)</span>
                      </span>
                    </div>
                    {features && (
                      <>
                        <p className="plan-card__tagline">{features.tagline}</p>
                        <ul className="plan-card__features">
                          {features.items.map((it) => (
                            <li key={it}>{it}</li>
                          ))}
                        </ul>
                      </>
                    )}
                  </div>
                </label>
              );
            })}
          </div>

          <div className="fee-box" aria-label="月額とは別にかかる費用">
            <div className="fee-box__title">別途かかる費用</div>
            <dl className="fee-box__list">
              <div className="fee-box__row">
                <dt>入塾金 (初回のみ)</dt>
                <dd>
                  {formatYen(computeEnrollmentFee(Boolean(team), state.hasSiblingDiscount))}
                  {state.hasSiblingDiscount && (
                    <span className="fee-box__note">兄弟割引 適用済</span>
                  )}
                  {team && !state.hasSiblingDiscount && (
                    <span className="fee-box__note">提携特別価格</span>
                  )}
                </dd>
              </div>
              <div className="fee-box__row">
                <dt>システム管理費</dt>
                <dd>
                  {formatYen(SYSTEM_FEE_MONTHLY_YEN)}
                  <span className="fee-box__unit">/ 月</span>
                </dd>
              </div>
            </dl>
            <p className="fee-box__hint">
              初回のお支払いは「月額 + 入塾金 + システム管理費」となります。以降は毎月「月額 + システム管理費」です。
            </p>
          </div>

          <div className="button-row">
            <button type="button" className="secondary" onClick={() => goNext(2)}>戻る</button>
            <button type="button" className="primary" disabled={!state.planCode} onClick={() => goNext(4)}>
              確認へ
            </button>
          </div>
        </section>
      )}

      {step === 4 && (
        <section>
          <h2>契約内容の確認</h2>
          <p className="confirm-guide">
            以下の内容で契約を締結します。ご入力内容と料金にお間違いがないかご確認のうえ、下記 2 点に同意して「契約を締結する」ボタンを押してください。契約書の全文は締結後に PDF でダウンロードいただけます。
          </p>
          <dl className="contract-summary" aria-label="契約内容">
            {previewRows.map((row) => (
              <div key={row.label} className="contract-summary__row">
                <dt>{row.label}</dt>
                <dd>{row.value}</dd>
              </div>
            ))}
          </dl>
          <div className="preview-row">
            <button
              type="button"
              className="ghost"
              onClick={openPreview}
              disabled={previewLoading || submitting}
            >
              {previewLoading ? (
                <>プレビュー生成中<span className="dots" aria-hidden="true" /></>
              ) : (
                "契約書 PDF (プレビュー) を確認する"
              )}
            </button>
            <p className="preview-hint">
              新規タブで開きます。透かし入りで、締結ボタンを押すまで契約は成立しません。
            </p>
          </div>
          <label className="checkbox-row">
            <input
              type="checkbox"
              checked={state.consent.terms}
              onChange={(e) => setState({ ...state, consent: { ...state.consent, terms: e.target.checked } })}
            />
            <span>
              <a href="/terms" target="_blank" rel="noreferrer">利用規約</a>
              に同意します
            </span>
          </label>
          <label className="checkbox-row">
            <input
              type="checkbox"
              checked={state.consent.privacy}
              onChange={(e) =>
                setState({ ...state, consent: { ...state.consent, privacy: e.target.checked } })
              }
            />
            <span>
              <a href="https://www.nectere.jp/ja/legal/privacy-policy" target="_blank" rel="noreferrer">プライバシーポリシー</a>
              に同意します
            </span>
          </label>
          {error && <p className="error">{error}</p>}
          <div className="button-row">
            <button type="button" className="secondary" onClick={() => goNext(3)}>戻る</button>
            <button
              type="button"
              className="primary"
              disabled={submitting || !state.consent.terms || !state.consent.privacy}
              onClick={submit}
            >
              {submitting ? (
                <>
                  送信中<span className="dots" aria-hidden="true" />
                </>
              ) : (
                "契約を締結する"
              )}
            </button>
          </div>
        </section>
      )}
    </div>
  );
}
