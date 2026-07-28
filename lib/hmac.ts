import { createHmac, randomUUID } from "node:crypto";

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
