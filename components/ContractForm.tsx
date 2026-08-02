"use client";

import { useMemo, useState, type ReactNode } from "react";

type Plan = { code: string; label: string; monthly_fee_yen: number };
type Team = { slug: string; label: string };

type FormState = {
  student: { email: string; display_name: string; birthdate: string };
  parent: { email: string; display_name: string; phone: string };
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
  student: { email: "", display_name: "", birthdate: "" },
  parent: { email: "", display_name: "", phone: "" },
  address: { full: "" },
  planCode: "",
  hasSiblingDiscount: false,
  consent: { terms: false, privacy: false },
};

function formatBirthdate(value: string): string {
  const m = value.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return value;
  return `${m[1]}年${Number(m[2])}月${Number(m[3])}日`;
}

export function ContractForm({ plans, team }: { plans: Plan[]; team?: Team }) {
  const [step, setStep] = useState<0 | 1 | 2 | 3 | 4>(0);
  const [state, setState] = useState<FormState>(INITIAL);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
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
    const nameEmail = (name: string, email: string) => (
      <>
        <span className="contract-summary__name">{name || missing}</span>
        <span className="contract-summary__email">
          {email ? `<${email}>` : ""}
        </span>
      </>
    );
    const rows: { label: string; value: ReactNode }[] = [
      {
        label: "甲 (保護者)",
        value: nameEmail(state.parent.display_name, state.parent.email),
      },
      { label: "乙", value: "Nectere" },
      {
        label: "受講者",
        value: nameEmail(state.student.display_name, state.student.email),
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
            月額 ¥{selectedPlan.monthly_fee_yen.toLocaleString("ja-JP")}
          </span>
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
          student: state.student,
          parent: {
            email: state.parent.email,
            display_name: state.parent.display_name,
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
        setError(
          json?.error?.message
            ?? `送信に失敗しました (HTTP ${res.status}): ${text.slice(0, 200) || "(no body)"}`
        );
        return;
      }
      if (json.error) {
        setError(json.error.message ?? "送信に失敗しました");
        return;
      }
      if (json.data) setResult(json.data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "送信に失敗しました");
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

      {step === 0 && (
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
            <button type="button" className="primary" onClick={() => goNext(1)}>
              はじめる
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
          <div className="button-row">
            <button type="button" className="secondary" onClick={() => goNext(1)}>戻る</button>
            <button
              type="button"
              className="primary"
              disabled={
                !state.parent.display_name ||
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
          {plans.map((p) => (
            <label key={p.code} className="checkbox-row">
              <input
                type="radio"
                name="plan"
                value={p.code}
                checked={state.planCode === p.code}
                onChange={() => setState({ ...state, planCode: p.code })}
              />
              <span>
                <strong>{p.label}</strong>
                <br />
                <span style={{ color: "var(--text-sub)", fontSize: 13 }}>
                  月額 ¥{p.monthly_fee_yen.toLocaleString("ja-JP")}
                </span>
              </span>
            </label>
          ))}
          <label className="checkbox-row" style={{ marginTop: 12 }}>
            <input
              type="checkbox"
              checked={state.hasSiblingDiscount}
              onChange={(e) =>
                setState({ ...state, hasSiblingDiscount: e.target.checked })
              }
            />
            <span>
              兄弟姉妹が既に Nobilva に在籍している (2人目以降)
              <br />
              <span style={{ color: "var(--text-sub)", fontSize: 12 }}>
                兄弟姉妹が在籍している方は入塾金が半額となります。
              </span>
            </span>
          </label>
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
          <dl className="contract-summary" aria-label="契約内容">
            {previewRows.map((row) => (
              <div key={row.label} className="contract-summary__row">
                <dt>{row.label}</dt>
                <dd>{row.value}</dd>
              </div>
            ))}
          </dl>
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
