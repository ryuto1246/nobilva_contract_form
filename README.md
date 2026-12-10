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

## 講師業務委託契約 (2026-12〜)

生徒向けの契約とは別テーブル (`InstructorContract` / `InstructorConsentEvent` / `InstructorDispatch`)。招待制で、公開フォームはない。

1. 運営が **dashboard の 人事 → 採用** から招待する (「講師を招待」か、候補者の詳細の「講師契約に招待」)。業務・単価・開始日・特記事項を入れて発行すると、招待メールが講師に届く (オフにすれば URL だけ発行)。一覧・取り消しも同じ画面。
   - dashboard は `POST /api/instructor/invites` を HMAC 付きで呼ぶ (鍵は `DASHBOARD_HMAC_SECRET` を共用、操作は本文の `action` で分ける)。処理は `lib/instructor/invite-admin.ts`
   - dashboard が使えないときの予備として CLI もある (本番 DB の URL が要る):

     ```bash
     DATABASE_URL=... CONTRACT_FORM_BASE_URL=https://contract.nobilva.jp npm run instructor:invite -- create scripts/instructor-invite.example.json
     ```

   招待 URL (`/instructor/<token>`, 14 日有効) は講師本人にだけ渡す。再表示はできない。
2. 講師が URL を開き、条件確認 → 本人情報入力 → 契約書全文を読んで同意 → 署名
3. 署名時に本文 (基本条項 + 個別条件書) を確定して SHA-256 + PDF を保存し、`DASHBOARD_HR_CONTRACTOR_URL` に送って dashboard HR の名簿・契約と報酬・書類に反映。講師と `ADMIN_EMAILS` にメール

- 契約書の文面: `lib/instructor/contract-doc.ts`。変えたら `INSTRUCTOR_AGREEMENT_VERSION` を上げる
- dashboard (顧客の詳細・人事 → 採用) から生徒・講師の契約書 PDF を開くときは `POST /api/dashboard/contract-pdf` (HMAC) を dashboard が中継する。PDF の取り出しは `lib/contract-pdf.ts` (PDF が保存されていなければ凍結した本文から作り直す)
- 署名済み PDF: `GET /api/instructor/contracts/[id]/pdf?t=<pdfAccessToken>` (トークン無しでは開けない)
- 口座番号・マイナンバーは集めない (dashboard HR と同じく freee で管理)
