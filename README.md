# nectere_contract_form

契約フォームアプリ。契約成立時に **nobilva_study_plan** と **nectere_dashboard** に HMAC 署名付きで並列 POST する Single Source of Truth。

## セットアップ (Postgres 前提)

```bash
# 1. Postgres を用意 (dev の一例)
docker run --rm -p 55432:5432 -e POSTGRES_PASSWORD=dev postgres:16

# 2. env と依存関係
cp .env.example .env
# .env の DATABASE_URL / NOBILVA_HMAC_SECRET / DASHBOARD_HMAC_SECRET などを埋める
npm install

# 3. マイグレーション適用
npx prisma migrate dev --name init

# 4. dev サーバ (port 3100)
npm run dev
```

## 送信先

- `NOBILVA_PROVISION_URL` (`/api/internal/provision`) — 契約成立時に `pending_accounts` を発行させる
- `DASHBOARD_CUSTOMER_URL` (`/api/internal/customer`) — dashboard の `Customer` を upsert

いずれも `x-contract-timestamp` / `x-contract-nonce` / `x-contract-signature` ヘッダで HMAC-SHA256 署名 (5 分ウィンドウ / timing-safe compare)。

## データモデル

- `Contract` — 締結された契約 (Single Source of Truth) + 契約書テキスト + SHA-256 + PDF bytes
- `ConsentEvent` — 同意イベントの監査ログ (IP/UA/timestamp/payload JSON)
- `Dispatch` — 各下流システムへの送信結果 (retry cron のキュー)

## 主要エンドポイント

- `POST /api/contract/submit` — フォーム送信。Contract INSERT → ConsentEvent → PDF 生成 → 両下流に fan-out → メール通知
- `GET /api/contract/[id]/pdf` — 生成済み契約書 PDF
- `GET /api/dispatch/retry` — Bearer $CRON_SECRET 認証で失敗 Dispatch を再送 (Vercel Cron 等から)
- `GET /terms`, `/privacy` — 利用規約 / プライバシーポリシー (バージョン管理は `lib/legal.ts`)

## メール

- `RESEND_API_KEY` + `EMAIL_FROM` セット時: Resend API を使用
- 未設定時: サーバコンソールに送信内容をログ出力 (dev フォールバック)
