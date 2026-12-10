// 講師業務委託契約の招待リンクを発行 / 取り消す運営用スクリプト。
//
//   発行:   npm run instructor:invite -- create scripts/instructor-invite.example.json
//   取消:   npm run instructor:invite -- revoke <InstructorContract.id>
//   一覧:   npm run instructor:invite -- list
//
// DATABASE_URL が向いている DB に直接書く (本番に発行するときは本番の URL を
// 一時的に指定して実行する)。招待 URL のドメインは CONTRACT_FORM_BASE_URL
// (未指定なら http://localhost:3100)。
//
// 出力された URL は講師本人にだけ送ること (URL を知っている人が署名できる)。

import { readFileSync } from "node:fs";
import { z } from "zod";
import { PrismaClient } from "@prisma/client";
import {
  DEFAULT_DUTIES,
  DEFAULT_RATES,
  INVITE_TTL_DAYS,
  dutiesSchema,
  ratesSchema,
  summarizeRates,
} from "../lib/instructor/terms";
import { generateToken, hashToken } from "../lib/instructor/token";

const inviteFileSchema = z.object({
  name: z.string().min(1).max(80),
  email: z.string().email(),
  start_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  duties: dutiesSchema.optional(),
  rates: ratesSchema.optional(),
  note: z.string().max(500).optional(),
  dashboard_person_id: z.string().min(1).optional(),
});

const prisma = new PrismaClient();

async function create(file: string) {
  const input = inviteFileSchema.parse(JSON.parse(readFileSync(file, "utf8")));
  const duties = input.duties ?? DEFAULT_DUTIES;
  const rates = input.rates ?? DEFAULT_RATES;
  const token = generateToken();
  const expiresAt = new Date(Date.now() + INVITE_TTL_DAYS * 24 * 60 * 60 * 1000);
  const row = await prisma.instructorContract.create({
    data: {
      inviteTokenHash: hashToken(token),
      inviteExpiresAt: expiresAt,
      invitedName: input.name,
      invitedEmail: input.email,
      duties,
      rates,
      startDate: input.start_date,
      conditionsNote: input.note ?? null,
      dashboardPersonId: input.dashboard_person_id ?? null,
    },
  });
  const base = process.env.CONTRACT_FORM_BASE_URL ?? "http://localhost:3100";
  console.log("招待を作成しました");
  console.log(`  ID        : ${row.id}`);
  console.log(`  宛先      : ${input.name} <${input.email}>`);
  console.log(`  業務開始日: ${input.start_date}`);
  console.log(`  単価      : ${summarizeRates(rates)}`);
  console.log(`  有効期限  : ${expiresAt.toISOString()}`);
  console.log("");
  console.log(`  招待 URL  : ${new URL(`/instructor/${token}`, base).toString()}`);
  console.log("");
  console.log("※ この URL は再表示できません。講師本人にだけ送ってください。");
}

async function revoke(id: string) {
  const res = await prisma.instructorContract.updateMany({
    where: { id, status: "INVITED" },
    data: { status: "REVOKED", revokedAt: new Date() },
  });
  console.log(res.count === 1 ? `取り消しました: ${id}` : `取り消せませんでした (未署名の招待ではありません): ${id}`);
}

async function list() {
  const rows = await prisma.instructorContract.findMany({
    orderBy: { createdAt: "desc" },
    take: 50,
    select: { id: true, status: true, invitedName: true, invitedEmail: true, startDate: true, inviteExpiresAt: true, signedAt: true },
  });
  for (const r of rows) {
    const when = r.signedAt ? `署名 ${r.signedAt.toISOString()}` : `期限 ${r.inviteExpiresAt.toISOString()}`;
    console.log(`${r.id}  ${r.status.padEnd(7)}  ${r.invitedName} <${r.invitedEmail}>  開始 ${r.startDate}  ${when}`);
  }
}

async function main() {
  const [cmd, arg] = process.argv.slice(2);
  if (cmd === "create" && arg) return create(arg);
  if (cmd === "revoke" && arg) return revoke(arg);
  if (cmd === "list") return list();
  console.error("usage: instructor-invite (create <file.json> | revoke <id> | list)");
  process.exitCode = 1;
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
