import { prisma } from "./db";

export type Plan = {
  code: string;
  label: string;
  monthly_fee_yen: number;
};

export type ResolvedVariant = {
  slug: string;
  label: string;
  plans: Plan[];
};

export async function resolveVariant(slug: string | undefined): Promise<ResolvedVariant | null> {
  if (!slug) return null;
  const row = await prisma.planVariant.findUnique({ where: { slug } });
  if (!row) return null;
  if (row.expiresAt && row.expiresAt < new Date()) return null;
  if (row.maxUses !== null && row.usedCount >= row.maxUses) return null;
  const plans = row.plans as unknown as Plan[];
  if (!Array.isArray(plans) || plans.length === 0) return null;
  return { slug: row.slug, label: row.label, plans };
}
