import { PrismaClient } from "@prisma/client";

// Single-instance in dev to survive Next.js HMR without exhausting SQLite
// connections. In prod, cold starts get a fresh client per instance.
const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

export const prisma = globalForPrisma.prisma ?? new PrismaClient();

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}
