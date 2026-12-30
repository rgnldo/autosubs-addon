import { Env, envString } from "./config.ts";
import {
  base64UrlToBytes,
  bytesToBase64Url,
  decodeBase64UrlText,
  encodeBase64UrlText,
  utf8Bytes,
} from "./http.ts";

const DEFAULT_TOKEN_SECRET = "autosubs-addon-token-secret-v1-change-me-in-production";

function tokenSecret(env: Env): string {
  const explicit = envString(env, "TOKEN_SECRET");
  if (explicit) return explicit;
  // If the operator configured a server-side Auto-Subs key, derive the token
  // secret from it so signed /autosubs/ URLs cannot be forged with the
  // well-known fallback constant (and stay stable across isolates).
  const serverKey = envString(env, "AUTO_SUBS_API_KEY");
  if (serverKey) return `autosubs-addon:${serverKey}`;
  return DEFAULT_TOKEN_SECRET;
}

function signingInput(purpose: string, encodedPayload: string): Uint8Array<ArrayBuffer> {
  return utf8Bytes(`${purpose}.${encodedPayload}`);
}

async function importHmacKey(secret: string): Promise<CryptoKey> {
  return await crypto.subtle.importKey(
    "raw",
    utf8Bytes(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"],
  );
}

/**
 * Creates a compact signed token: base64url(JSON).base64url(HMAC-SHA256).
 * The payload is readable (it only carries a public subtitle URL and options),
 * but it cannot be altered without the server secret.
 */
export async function signToken(
  payload: Record<string, unknown>,
  env: Env,
  purpose = "pub",
): Promise<string> {
  const encoded = encodeBase64UrlText(JSON.stringify(payload));
  const key = await importHmacKey(tokenSecret(env));
  const signature = await crypto.subtle.sign("HMAC", key, signingInput(purpose, encoded));
  return `${encoded}.${bytesToBase64Url(new Uint8Array(signature))}`;
}

export async function verifyToken<T extends Record<string, unknown>>(
  token: string,
  env: Env,
  purpose = "pub",
): Promise<T | null> {
  const value = String(token ?? "").trim();
  if (!value || value.length > 6000) return null;
  const dot = value.indexOf(".");
  if (dot <= 0 || dot !== value.lastIndexOf(".")) return null;
  const encoded = value.slice(0, dot);
  const signaturePart = value.slice(dot + 1);
  if (!/^[A-Za-z0-9_-]+$/.test(encoded) || !/^[A-Za-z0-9_-]+$/.test(signaturePart)) return null;
  try {
    const key = await importHmacKey(tokenSecret(env));
    const ok = await crypto.subtle.verify(
      "HMAC",
      key,
      base64UrlToBytes(signaturePart),
      signingInput(purpose, encoded),
    );
    if (!ok) return null;
    const parsed = JSON.parse(decodeBase64UrlText(encoded));
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
    return parsed as T;
  } catch {
    return null;
  }
}
