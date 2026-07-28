# Vercel 3リポ連携ガイド

> `nectere_contract_form` / `nectere_dashboard` / `nobilva_study_plan` を Vercel にデプロイして相互連携させる手順。
> Vercel へのプロジェクト import 自体は済んでいる前提。

## 0. 前提

| リポ | 役割 | 本番 URL |
|---|---|---|
| `nectere_contract_form` | 契約フォーム (SSoT) | `https://contract.nobilva.jp` |
| `nectere_dashboard` | CRM ダッシュボード | `https://dashboard.nectere.jp` |
| `nobilva_study_plan` | 学習計画 / 保護者向け | `https://studyplan.nobilva.jp` |

---

## 1. 連携マップ

```
                 ┌──────────────────────┐
                 │  contract_form       │  ← SSoT (契約入力)
                 │  contract.nobilva.jp │
                 └─────┬──────────┬─────┘
        DASHBOARD_HMAC │          │ NOBILVA_HMAC
   DASHBOARD_CUSTOMER_URL   NOBILVA_PROVISION_URL
                       ▼          ▼
     ┌──────────────────────┐  ┌────────────────────────┐
     │  dashboard           │◀▶│  nobilva_study_plan    │
     │  dashboard.nectere.jp│  │  studyplan.nobilva.jp  │
     └──────────────────────┘  └────────────────────────┘
       NOBILVA_SYNC_URL           DASHBOARD_SYNC_URL
       NOBILVA_HMAC_SECRET        DASHBOARD_HMAC_SECRET
       (対称同一鍵ペア)           (対称同一鍵ペア)
```

- **一方向 fan-out**: contract_form → dashboard, contract_form → nobilva (契約成立時)
- **双方向 sync**: dashboard ⇔ nobilva (plan / status / grade / team のみ)
- **HMAC 鍵ペア数**: 3 種類 (A↔B, A↔C, B↔C)
- **DB**: 3 プロジェクトそれぞれ独立 (dashboard=Neon, contract_form=Neon, nobilva=Supabase)

---

## 2. デプロイ順序

URL は「デプロイして初めて確定」するので、**空 URL でまずデプロイ → 本番 URL が揃ってから env を埋めて Redeploy** の 2 段構え。

| # | 作業 |
|---|---|
| ① | 3 プロジェクトを Vercel に import (env は仮値で OK)。まずビルドが通ることだけ確認 |
| ② | 独自ドメインを設定 (`contract.nobilva.jp`, `dashboard.nectere.jp`, `studyplan.nobilva.jp`) |
| ③ | 秘密鍵を 3 種生成: `openssl rand -hex 32` を 3 回 (🔑1, 🔑2, 🔑3) |
| ④ | 各プロジェクトの env を §3 の表通りに埋める |
| ⑤ | 3 プロジェクトを **Redeploy** (env 変更は再デプロイしないと反映されない) |
| ⑥ | Prisma migration を本番 DB に流す (§5) |
| ⑦ | 疎通確認 (§6) |

---

## 3. env 設定表 (最重要)

同じ 🔑 番号は **完全に同じ鍵値** を入れる。

### A: `nectere_contract_form`

| 変数 | 値 |
|---|---|
| `DATABASE_URL` | Neon の pooler URL |
| `DASHBOARD_HMAC_SECRET` | 🔑1 (= B の `CONTRACT_FORM_HMAC_SECRET`) |
| `DASHBOARD_CUSTOMER_URL` | `https://dashboard.nectere.jp/api/internal/customer` |
| `NOBILVA_HMAC_SECRET` | 🔑2 (= C の `CONTRACT_FORM_HMAC_SECRET`) |
| `NOBILVA_PROVISION_URL` | `https://studyplan.nobilva.jp/api/internal/provision` |
| `CRON_SECRET` | ランダム (Vercel Cron 用 Bearer) |
| `RESEND_API_KEY` / `EMAIL_FROM` | Resend |
| `ADMIN_EMAILS` | 管理者メール (カンマ区切り) |

### B: `nectere_dashboard`

| 変数 | 値 |
|---|---|
| `DATABASE_URL` | Neon の pooler URL (A とは別 DB) |
| `ACCESS_PIN` | ログイン PIN |
| `ACCESS_TOKEN` | Cookie 用ランダム文字列 |
| `CONTRACT_FORM_HMAC_SECRET` | 🔑1 (= A の `DASHBOARD_HMAC_SECRET`) |
| `NOBILVA_HMAC_SECRET` | 🔑3 (= C の `DASHBOARD_HMAC_SECRET`) |
| `NOBILVA_SYNC_URL` | `https://studyplan.nobilva.jp/api/internal/sync/contract-state` |
| `CRON_SECRET` | ランダム (**追加が必要** — §4 参照) |

### C: `nobilva_study_plan`

| 変数 | 値 |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase プロジェクト |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | 同上 |
| `SUPABASE_SERVICE_ROLE_KEY` | 同上 (server-only) |
| `NEXT_PUBLIC_APP_URL` | `https://studyplan.nobilva.jp` (メール / LIFF リンクに埋め込まれる) |
| `CONTRACT_FORM_HMAC_SECRET` | 🔑2 (= A の `NOBILVA_HMAC_SECRET`) |
| `DASHBOARD_HMAC_SECRET` | 🔑3 (= B の `NOBILVA_HMAC_SECRET`) |
| `DASHBOARD_SYNC_URL` | `https://dashboard.nectere.jp/api/internal/sync/contract-state` |
| `AUTH_COOKIE_SECRET` | `openssl rand -hex 32` (passkey challenge cookie 署名) |
| `CRON_SECRET` | ランダム |
| `RESEND_API_KEY` / `EMAIL_FROM` | Resend |
| `LINE_CHANNEL_ACCESS_TOKEN` / `LINE_CHANNEL_SECRET` / `NEXT_PUBLIC_LINE_LIFF_ID` | LINE (LIFF endpoint を本番 URL に更新) |
| `GEMINI_API_KEY` | Gemini |
| `ADMIN_LOGIN_EMAIL` / `ADMIN_LOGIN_PASSWORD` | 管理ログイン |

**鍵の整理**: 生成するのは 🔑1 / 🔑2 / 🔑3 の 3 個だけ。

| 鍵 | 用途 | 登録先 (env 名) |
|---|---|---|
| 🔑1 | A ↔ B | A `DASHBOARD_HMAC_SECRET` / B `CONTRACT_FORM_HMAC_SECRET` |
| 🔑2 | A ↔ C | A `NOBILVA_HMAC_SECRET` / C `CONTRACT_FORM_HMAC_SECRET` |
| 🔑3 | B ↔ C | B `NOBILVA_HMAC_SECRET` / C `DASHBOARD_HMAC_SECRET` |

---

## 4. Vercel Cron 設定

`vercel.json` の `crons` を Vercel が読み取ってスケジュール登録する。

**方針** (2026-07-28 決定): **Hobby プランで運用するため daily cron**。webhook 障害時の自動再送は最大 24h 遅延。急ぎの再送が必要な時は **Vercel Dashboard の Cron ページから "Run" ボタン**で即時発火する運用。

スケジュールは `0 18 * * *` = **UTC 18:00 = 日本時間 3:00** (深夜帯にまとめて再送処理)。

### A: contract_form

```json
{
  "$schema": "https://openapi.vercel.sh/vercel.json",
  "crons": [
    { "path": "/api/dispatch/retry", "schedule": "0 18 * * *" }
  ]
}
```

### B: dashboard — **追記が必要**

現状 `crons` エントリなし。以下に置き換え:

```json
{
  "buildCommand": "prisma generate && next build",
  "framework": "nextjs",
  "installCommand": "npm install",
  "crons": [
    { "path": "/api/dispatch/sync-retry", "schedule": "0 18 * * *" }
  ]
}
```

### C: nobilva — **新規作成が必要**

`vercel.json` 自体がないので新規作成:

```json
{
  "$schema": "https://openapi.vercel.sh/vercel.json",
  "crons": [
    { "path": "/api/dispatch/sync-retry", "schedule": "0 18 * * *" }
  ]
}
```

### 手動再送

Vercel Dashboard → プロジェクト → **Settings → Cron Jobs** → 対象 cron 横の **"Run"** ボタン。認証済み team メンバーなら誰でも即時発火可能。CRON_SECRET は Vercel が自動付与するので手入力不要。

---

## 5. データベース

### A / B (Prisma + Neon)

Neon で 2 プロジェクト作成 → pooler URL を各 `DATABASE_URL` に設定 → migration:

```bash
cd nectere_contract_form
DATABASE_URL="<A本番>" npx prisma migrate deploy

cd nectere_dashboard
DATABASE_URL="<B本番>" npx prisma migrate deploy
```

**Neon 固有の落とし穴**:
- `channel_binding=require` は **付けない** (Prisma で接続不可になる)
- `sslmode=require&connect_timeout=15&pool_timeout=15` を付ける (アイドル復帰で数秒かかる)

### C (Supabase)

Supabase Dashboard で migration SQL を実行 (or `supabase db push`)。
`prisma/migrations/` 相当は `nobilva_study_plan` 内の SQL ファイルを参照。

---

## 6. 疎通確認

デプロイ後、以下 4 つを順に確認:

```bash
# ① 契約フォームを実際に submit
#    → dashboard の /api/internal/customer と
#      nobilva の /api/internal/provision に webhook が届く

# ② dashboard 管理画面で契約状態を編集
#    → nobilva /admin/contracts に反映される (B → C sync)

# ③ nobilva /admin/contracts でステータス変更
#    → dashboard 側の Customer に反映される (C → B sync)

# ④ Cron を手動発火して retry endpoint の疎通確認
curl -H "Authorization: Bearer $CRON_SECRET" \
     https://contract.nobilva.jp/api/dispatch/retry
curl -H "Authorization: Bearer $CRON_SECRET" \
     https://dashboard.nectere.jp/api/dispatch/sync-retry
curl -H "Authorization: Bearer $CRON_SECRET" \
     https://studyplan.nobilva.jp/api/dispatch/sync-retry
```

Vercel Runtime Logs を見ながら:
- `401` → HMAC 鍵不一致 or CRON_SECRET 不一致
- `5xx` → 受信側 DB / schema 未 migration

---

## 7. 詰まりやすい落とし穴

1. **Preview デプロイの URL が毎回変わる** — Preview 環境で連携させたいなら Vercel の "Preview Environment Variables" を別途書き込む。基本は "Production 1 本 + localhost" で開発するのが楽。
2. **HMAC 検証の 5 分ウィンドウ** — 送信タイムスタンプが 5 分以上ズレると 401。Vercel Serverless は UTC で基本問題なし。
3. **`NEXT_PUBLIC_APP_URL` は build 時に埋め込まれる** — Next.js の `NEXT_PUBLIC_*` 特性上、env 変更後は **Redeploy 必須**。
4. **nonce リプレイ防止テーブル** — dashboard の `WebhookNonce` は受信ごとに INSERT されるので、将来的に古い行の cleanup ジョブが必要 (当面放置で OK)。
5. **Supabase の CORS / redirect URL** — nobilva の本番ドメイン (`studyplan.nobilva.jp`) を Supabase の Auth allow list に追加する。
6. **LINE LIFF endpoint** — LINE Developers Console の LIFF endpoint URL も `https://studyplan.nobilva.jp/...` に更新する。
7. **鍵ローテーション** — 3 鍵のうち 1 個だけ変えたい時は、両サイドの env を **同一デプロイタイミングで**更新しないと相手側から 401 が飛ぶ。

---

## 8. TODO

- [ ] `nectere_dashboard/vercel.json` に `crons` 追記
- [ ] `nobilva_study_plan/vercel.json` を新規作成
- [ ] Supabase の Auth redirect URL に `https://studyplan.nobilva.jp` 追加
- [ ] LINE LIFF endpoint URL を `https://studyplan.nobilva.jp` に更新
- [ ] DNS: `contract.nobilva.jp` / `dashboard.nectere.jp` / `studyplan.nobilva.jp` を各 Vercel プロジェクトに割当
