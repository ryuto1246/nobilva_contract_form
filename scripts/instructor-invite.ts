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
import { prisma } from "../lib/db";
import { createInvite, inviteInputSchema, listInvites, revokeInvite } from "../lib/instructor/invite-admin";

// 普段は dashboard の 人事 → 採用 から発行する。これは dashboard が使えないときの予備。

async function create(file: string) {
  const input = inviteInputSchema.parse(JSON.parse(readFileSync(file, "utf8")));
  const base = process.env.CONTRACT_FORM_BASE_URL ?? "http://localhost:3100";
  const created = await createInvite(input, base);
  console.log("招待を作成しました");
  console.log(`  ID        : ${created.id}`);
  console.log(`  宛先      : ${input.name} <${input.email}>`);
  console.log(`  業務開始日: ${input.start_date}`);
  console.log(`  単価      : ${created.rate_summary}`);
  console.log(`  有効期限  : ${created.expires_at}`);
  console.log("");
  console.log(`  招待 URL  : ${created.invite_url}`);
  console.log("");
  console.log("※ この URL は再表示できません。講師本人にだけ送ってください。");
}

async function revoke(id: string) {
  const done = await revokeInvite(id);
  console.log(done ? `取り消しました: ${id}` : `取り消せませんでした (未署名の招待ではありません): ${id}`);
}

async function list() {
  for (const r of await listInvites(50)) {
    const when = r.signed_at ? `署名 ${r.signed_at}` : `期限 ${r.expires_at}`;
    console.log(`${r.id}  ${r.status.padEnd(7)}  ${r.invited_name} <${r.invited_email}>  開始 ${r.start_date}  ${when}`);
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
