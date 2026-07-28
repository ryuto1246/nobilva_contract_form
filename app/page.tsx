import { ContractForm } from "@/components/ContractForm";
import { resolveVariant, type Plan } from "@/lib/plan-variant";

// 公開プラン (nobilva.jp の掲載価格に準拠。システム管理費 ¥1,000 込)。
// 団体・チーム特別価格は PlanVariant テーブルで上書きされる (URL ?v=<slug>)。
const PUBLIC_PLANS: Plan[] = [
  { code: "essential", label: "エッセンシャルプラン", monthly_fee_yen: 19000 },
  { code: "basic", label: "ベーシックプラン", monthly_fee_yen: 27000 },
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
