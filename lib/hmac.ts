import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";

// Signs outbound webhook payloads to nobilva/dashboard. Timestamp + nonce are
// part of the signed payload so replay is bounded by the receiver's clock
// tolerance (nobilva's provision endpoint enforces a 5-minute window).
export type SignedRequest = {
  headers: {
    "content-type": "application/json";
    "x-contract-timestamp": string;
    "x-contract-nonce": string;
    "x-contract-signature": string;
  };
  body: string;
};

export function signContractRequest(secret: string, body: unknown): SignedRequest {
  const bodyStr = JSON.stringify(body);
  const timestamp = String(Date.now());
  const nonce = randomUUID();
  const signature = createHmac("sha256", secret)
    .update(`${timestamp}.${nonce}.${bodyStr}`)
    .digest("hex");
  return {
    headers: {
      "content-type": "application/json",
      "x-contract-timestamp": timestamp,
      "x-contract-nonce": nonce,
      "x-contract-signature": signature,
    },
    body: bodyStr,
  };
}

// dashboard → contract_form 方向の受信 (講師招待の発行など) 用。dashboard の
// shared/lib/auth/contractHmac.ts と同じ形式・同じ 5 分の窓。
export const HMAC_REPLAY_WINDOW_MS = 5 * 60 * 1000;

export type HmacVerifyResult =
  | { ok: true; timestamp: number; nonce: string }
  | { ok: false; reason: string };

export function verifyContractHmac(
  request: Request,
  rawBody: string,
  secret: string,
  now = Date.now()
): HmacVerifyResult {
  const timestamp = request.headers.get("x-contract-timestamp");
  const nonce = request.headers.get("x-contract-nonce");
  const signature = request.headers.get("x-contract-signature");
  if (!timestamp || !nonce || !signature) return { ok: false, reason: "missing signature headers" };
  const tsMs = Number(timestamp);
  if (!Number.isFinite(tsMs)) return { ok: false, reason: "invalid timestamp" };
  if (Math.abs(now - tsMs) > HMAC_REPLAY_WINDOW_MS) return { ok: false, reason: "timestamp outside replay window" };
  if (!/^[0-9a-f]{64}$/.test(signature)) return { ok: false, reason: "malformed signature" };
  const expected = createHmac("sha256", secret).update(`${timestamp}.${nonce}.${rawBody}`).digest();
  const given = Buffer.from(signature, "hex");
  if (!timingSafeEqual(expected, given)) return { ok: false, reason: "signature mismatch" };
  return { ok: true, timestamp: tsMs, nonce };
}
