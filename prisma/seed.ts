import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

// チーム / キャンペーン別の特別価格は idempotent な upsert で管理。
// 新しいチームを追加するには、以下の配列にエントリを増やすだけ。
const variants = [
  {
    slug: "urayasu-little",
    label: "浦安リトルシニア",
    plans: [
      { code: "essential", label: "エッセンシャルプラン", monthly_fee_yen: 16000 },
      { code: "basic", label: "ベーシックプラン", monthly_fee_yen: 24000 },
    ],
  },
];

async function main() {
  for (const v of variants) {
    await prisma.planVariant.upsert({
      where: { slug: v.slug },
      create: { slug: v.slug, label: v.label, plans: v.plans },
      update: { label: v.label, plans: v.plans },
    });
    console.log(`  ✓ ${v.slug} (${v.label})`);
  }
}

main()
  .then(() => prisma.$disconnect())
  .catch(async (err) => {
    console.error(err);
    await prisma.$disconnect();
    process.exit(1);
  });
