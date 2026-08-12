import { ContractForm } from "@/components/ContractForm";
import { resolveVariant, type Plan } from "@/lib/plan-variant";

// 公開プラン (純プラン料金。システム管理費 ¥1,000/月 は SYSTEM_FEE_MONTHLY_YEN
// から別途加算されて表示・請求される)。
// 団体・チーム特別価格は PlanVariant テーブルで上書きされる (URL ?v=<slug>)。
const PUBLIC_PLANS: Plan[] = [
  { code: "essential", label: "エッセンシャルプラン", monthly_fee_yen: 18000 },
  { code: "basic", label: "ベーシックプラン", monthly_fee_yen: 26000 },
];

export default async function ContractFormPage({
  searchParams,
}: {
  searchParams: Promise<{ v?: string }>;
}) {
  const { v } = await searchParams;
  const variant = await resolveVariant(v);
  const plans = variant?.plans ?? PUBLIC_PLANS;
  const team = variant ? { slug: variant.slug, label: variant.label } : undefined;
  return (
    <main>
      <header className="intro">
        <p className="eyebrow">Nobilva 学習計画サービス</p>
        <h1>お申し込みフォーム</h1>
      </header>
      <ContractForm plans={plans} team={team} />
    </main>
  );
}
