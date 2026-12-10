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

## 0.5. デプロイ進捗

最終更新: 2026-07-28

| ステップ | contract_form | dashboard | nobilva |
|---|:---:|:---:|:---:|
| Vercel Project import | ✅ | ⬜ | ⬜ |
| ビルド設定修正 (`vercel.json` cron / build script) | ✅ | ⬜ | ⬜ |
| DB プロバイダ選定・作成 (Neon / Supabase) | ✅ Neon | ⬜ | ⬜ |
| `DATABASE_URL` env 登録 | ✅ | ⬜ | ⬜ |
| その他 env 登録 (CRON_SECRET / ADMIN_EMAILS) | ✅ | ⬜ | ⬜ |
| HMAC 鍵・下流 URL env 登録 | ⬜ (3リポ揃ってから) | ⬜ | ⬜ |
| 初回 migration 適用 | ✅ | ⬜ | ⬜ |
| ビルド成功・稼働確認 (`*.vercel.app`) | ✅ | ⬜ | ⬜ |
| DNS: 独自ドメイン割当 | ⬜ | ⬜ | ⬜ |
| 3リポ間 HMAC 疎通確認 | ⬜ (3リポ揃ってから) | ⬜ | ⬜ |

**次の一手**:
1. contract_form の DNS 割当 (`contract.nobilva.jp` → Vercel)
2. dashboard を Vercel に import (§3 B の env と §4 B の vercel.json 追記が要る)
3. nobilva を Vercel に import (§3 C の env と §4 C の vercel.json 新規作成が要る)
4. 3リポ揃ったら HMAC 鍵 3 種と下流 URL 4 種を Vercel env に登録して Redeploy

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
| `DASHBOARD_HR_CONTRACTOR_URL` | `https://dashboard.nectere.jp/api/internal/hr/contractor` (講師業務委託契約 → HR。secret は 🔑1 を共用) |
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
| `ADMIN_NOTIFY_EMAIL` | (任意) 本登録リンクでクライアント通信エラーが起きた時の通知先。未設定なら `ADMIN_LOGIN_EMAIL` に fallback |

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

### DB プロバイダ選定 (なぜ Neon / Supabase を分けたか)

| | **Neon** | **Supabase** | **Firebase** |
|---|---|---|---|
| DB 種類 | PostgreSQL のみ | PostgreSQL + Auth + Storage + Realtime | Firestore (NoSQL) + Auth |
| Prisma 相性 | ◎ | ◎ | ✗ (NoSQL) |
| 無料枠 | 0.5 GB / 1 project | 500 MB DB / 1 GB Storage / 50k MAU | 1 GB / 50k read・20k write/day |
| このプロジェクトでの役割 | contract_form / dashboard | nobilva (Auth・Storage・LIFF 併用) | 使わない |

**なぜ 2 プロバイダを混ぜたか**: nobilva は既に Auth / Storage / Realtime を Supabase で完結させているのでそのまま。contract_form / dashboard は Postgres だけあればいいので、Supabase に統合すると単一障害点化するため Neon で分離。将来的にリポごとに独立 team 契約に切り出しやすくもなる。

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
- Region は **AWS Tokyo (ap-northeast-1)** を選ぶ (Vercel サーバレス関数からのレイテンシ最小化)

### C (Supabase)

Supabase Dashboard で migration SQL を実行 (or `supabase db push`)。
`prisma/migrations/` 相当は `nobilva_study_plan` 内の SQL ファイルを参照。

### ⚠️ build script アンチパターン: `prisma migrate deploy` を build に含めない

**旧構成 (削除済み・commit `16383ff`)**:
```json
"build": "prisma generate && prisma migrate deploy && next build"
```

**現構成**:
```json
"build": "prisma generate && next build"
```

**なぜ外したか**:
1. Vercel ビルド環境から Neon への疎通失敗で **deploy 全体が落ちる**
2. Migration 失敗時に rollback しづらい (ビルドは successfully complete しないと revert 不可)
3. ビルドの度に本番 DB に触るリスク (accidental schema change etc.)
4. ローカル `.env` に localhost URL が入っていると Vercel 上でも localhost を見に行くように誤動作したケースがあった

**移行後の運用**: schema.prisma を変更したら手元から明示実行:
```bash
DATABASE_URL="<Neon本番URL>" npx prisma migrate deploy
```

- Vercel の `DATABASE_URL` は Sensitive なので `vercel env pull` では空になる。**URL は Neon Console から取る**。Neon は組織が複数あるので、見当たらなければ右上の組織切替で探す
- migration には **pooler なしの直接接続 URL** を使う (migrate は advisory lock を取るため)
- Neon は休止明けの起動に数秒かかり、Prisma 既定の 5 秒で `P1001` になる。URL に `connect_timeout=30` を足す
- `prisma migrate status` は未適用があると exit 1 になるので、`status && deploy` とつなぐと deploy が走らない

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
8. **⚠️ ローカル `.env` の値をコピペ事故** — Vercel の env に `DATABASE_URL` を登録するとき、手元 `.env` の `postgresql://postgres:dev@localhost:55432/...` を間違えてコピペすると、本番ビルドが `localhost:55432` へ接続を試みて `P1001: Can't reach database server` で落ちる。**必ず Neon Console からコピーした URL**を貼る。値変更後は Redeploy を忘れずに。
9. **build 時 migration の罠** — `package.json` の `build` script に `prisma migrate deploy` を含めると (1) 疎通失敗で deploy 全落ち (2) rollback 不能 (3) 本番 DB を毎ビルド触るリスク。§5 参照、既に外してある。
10. **Vercel Hobby プランの Cron 制限** — 「1 日 1 回まで」の制約。`*/5 * * * *` などは登録できない。5分間隔にしたければ Pro プランへ、または外部 cron (cron-job.org 等) 経由。今回は daily + 手動 Run で運用中。

---

## 8. TODO

### contract_form (`*.vercel.app` 稼働まで完了 / DNS 待ち)
- [x] `vercel.json` の cron を daily 化 (Hobby 対応, commit `ba57039`)
- [x] PDF エンドポイントの型エラー修正 (commit `59ffda8`)
- [x] `package.json` から `prisma migrate deploy` を除去 (commit `16383ff`)
- [x] Neon で本番 DB プロジェクト作成 (実際の Region は AWS ap-southeast-2 / Sydney)
- [x] Vercel の `DATABASE_URL` を Neon URL に登録
- [x] Vercel に `CRON_SECRET` / `ADMIN_EMAILS` 追加
- [x] ローカルから `DATABASE_URL=<Neon> npx prisma migrate deploy` 実行 (初回)
- [x] `git push origin main` → Vercel 自動ビルド成功
- [x] Vercel 発行の `*.vercel.app` URL で稼働確認
- [ ] DNS: `contract.nobilva.jp` を Vercel プロジェクトに割当

### dashboard (未着手)
- [ ] Vercel Project import
- [ ] `vercel.json` に `crons: [{path: "/api/dispatch/sync-retry", schedule: "0 18 * * *"}]` 追記
- [ ] `package.json` build script が `prisma migrate deploy` 含んでいれば除去
- [ ] Neon で本番 DB 作成 (別 project)
- [ ] Vercel env 一式登録 (§3 B の表)
- [ ] ローカルから初回 migration
- [ ] DNS: `dashboard.nectere.jp` を割当
- [ ] ビルド成功確認

### nobilva (未着手)
- [ ] Vercel Project import
- [ ] `vercel.json` を新規作成 (crons エントリのみ)
- [ ] Supabase 本番プロジェクト作成 (or 既存流用)
- [ ] Vercel env 一式登録 (§3 C の表)
- [ ] Supabase Auth allow list に `https://studyplan.nobilva.jp` 追加
- [ ] LINE LIFF endpoint URL を `https://studyplan.nobilva.jp/...` に更新
- [ ] Supabase 側 migration SQL 実行
- [ ] DNS: `studyplan.nobilva.jp` を割当
- [ ] ビルド成功確認

### 3リポ揃ってから (最終フェーズ)
- [ ] HMAC 鍵 3 種を対称ペアで登録 (§3 の 🔑 表)
- [ ] URL 系 env (DASHBOARD_CUSTOMER_URL / NOBILVA_PROVISION_URL / NOBILVA_SYNC_URL / DASHBOARD_SYNC_URL) を本番 URL に埋めて Redeploy
- [ ] §6 の疎通確認 4 種を全部通す
