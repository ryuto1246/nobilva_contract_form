import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

// 招待 URL (/instructor/<token>) と PDF 閲覧 URL (?t=<token>) に使うランダム値。
// 32 bytes = 256 bit を base64url で 43 文字。推測は事実上不可能。
export function generateToken(): string {
  return randomBytes(32).toString("base64url");
}

// 招待トークンは DB に平文で置かず SHA-256 だけ保存する。
export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

// URL パスから来た値を DB 検索に使う前の形式チェック (無駄な DB アクセスを防ぐ)。
export function looksLikeToken(value: string): boolean {
  return /^[A-Za-z0-9_-]{43}$/.test(value);
}

export function tokensEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  return ab.length === bb.length && timingSafeEqual(ab, bb);
}
