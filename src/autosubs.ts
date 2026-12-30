import { Env, envInt, envString } from "./config.ts";
import { errorMessage, fetchWithTimeout, redactSecrets, sha256Hex, sleep } from "./http.ts";
import { autoSubsCode, findLang, fromAutoSubsCode, LangDef, langOr } from "./languages.ts";

export interface AutoSubsLanguage {
  code?: string;
  code3?: string;
  name?: string;
  native?: string;
}

export interface AutoSubsMe {
  ok?: boolean;
  plan?: string;
  language?: AutoSubsLanguage | null;
  [key: string]: unknown;
}

export interface AutoSubsItem {
  id: string;
  lang?: string;
  code3?: string;
  name?: string;
  label?: string;
  release?: string;
  state?: string;
  sync?: boolean;
  match?: boolean;
  url?: string;
  [key: string]: unknown;
}

export interface AutoSubsSearchResult {
  items: AutoSubsItem[];
  me: AutoSubsMe | null;
  language: LangDef;
}

export class AutoSubsError extends Error {
  code: string;
  status: number;
  constructor(code: string, message = "", status = 0) {
    super(message || code);
    this.name = "AutoSubsError";
    this.code = code;
    this.status = status;
  }
}

const PENDING_STATES = new Set([
  "translating",
  "queued",
  "pending",
  "processing",
  "started",
  "waiting",
]);
const READY_STATES = new Set(["ready", "done", "cached", "ok"]);
const ACCEPTED_SEARCH_STATES = new Set(["", "ok", "ready", "results", "paused_tap"]);
const ME_TTL_MS = 5 * 60 * 1000;

interface MeCacheEntry {
  at: number;
  data: AutoSubsMe;
}

const meCache = new Map<string, MeCacheEntry>();
const mePending = new Map<string, Promise<AutoSubsMe>>();

/** Full API root, e.g. https://kodi.auto-subs.com/kodi/v1 */
export function autoSubsApiRoot(env: Env): string {
  const base = envString(env, "AUTO_SUBS_API_BASE", "https://kodi.auto-subs.com").replace(
    /\/+$/,
    "",
  );
  return /\/kodi\/v1$/i.test(base) ? base : `${base}/kodi/v1`;
}

function headers(extra: Record<string, string> = {}): Record<string, string> {
  return {
    "User-Agent": "AutoSubsAddon/1.0 (Stremio/Nuvio addon)",
    Accept: "application/json, text/plain, */*",
    ...extra,
  };
}

function codeFromError(body: Record<string, unknown>, status: number): string {
  const raw = body.error ?? body.code ?? body.state;
  if (typeof raw === "string" && raw) return raw;
  if (status === 401 || status === 403) return "invalid_key";
  if (status === 404) return "not_available";
  if (status === 429) return "rate_limited";
  return `http_${status}`;
}

async function fetchAutoSubsJson(
  url: string,
  fetchImpl: typeof fetch,
  key: string,
  timeoutMs = 15000,
): Promise<Record<string, unknown>> {
  let response: Response;
  try {
    response = await fetchWithTimeout(fetchImpl, url, { headers: headers() }, timeoutMs);
  } catch (error) {
    throw new AutoSubsError(
      "network",
      redactSecrets(`Auto-Subs request failed: ${errorMessage(error)}`, [key]),
    );
  }
  const text = await response.text();
  let data: unknown = null;
  try {
    data = JSON.parse(text);
  } catch {
    data = null;
  }
  if (data === null || typeof data !== "object" || Array.isArray(data)) {
    throw new AutoSubsError(
      response.ok ? "bad_response" : `http_${response.status}`,
      redactSecrets(text.slice(0, 300), [key]),
      response.status,
    );
  }
  const body = data as Record<string, unknown>;
  if (!response.ok || body.ok === false) {
    const code = codeFromError(body, response.status);
    const message = redactSecrets(String(body.message ?? ""), [key]);
    const status = code === "invalid_key" ? 403 : code === "rate_limited" ? 429 : response.status;
    throw new AutoSubsError(code, message, status);
  }
  return body;
}

/** Reads account plan/language. Cached in memory per isolate for 5 minutes. */
export async function fetchAutoSubsMe(
  key: string,
  env: Env,
  fetchImpl: typeof fetch = fetch,
  force = false,
): Promise<AutoSubsMe> {
  if (!key) throw new AutoSubsError("no_key", "Informe sua chave da API Auto-Subs.", 401);
  const cacheKey = await sha256Hex(`${autoSubsApiRoot(env)}|${key}`);
  if (!force) {
    const cached = meCache.get(cacheKey);
    if (cached && Date.now() - cached.at < ME_TTL_MS) return cached.data;
    const pending = mePending.get(cacheKey);
    if (pending) return pending;
  }
  const url = `${autoSubsApiRoot(env)}/me?${new URLSearchParams({ key }).toString()}`;
  const request = fetchAutoSubsJson(url, fetchImpl, key)
    .then((body) => {
      meCache.set(cacheKey, { at: Date.now(), data: body as AutoSubsMe });
      return body as AutoSubsMe;
    })
    .finally(() => {
      mePending.delete(cacheKey);
    });
  mePending.set(cacheKey, request);
  return await request;
}

export interface SearchInput {
  key: string;
  type: "movie" | "series";
  imdb: string;
  season?: string;
  episode?: string;
  extra?: Record<string, string>;
  targetLang: string;
}

/** Calls Auto-Subs `/search` (official backend used by their Kodi addon). */
export async function searchAutoSubs(
  input: SearchInput,
  env: Env,
  fetchImpl: typeof fetch = fetch,
): Promise<AutoSubsSearchResult> {
  const key = String(input.key ?? "").trim();
  if (!key) throw new AutoSubsError("no_key", "Informe sua chave da API Auto-Subs.", 401);
  if (!/^tt\d{5,}$/.test(input.imdb)) {
    throw new AutoSubsError("needs_imdb", "ID IMDb inválido.", 400);
  }

  const params = new URLSearchParams();
  params.set("key", key);
  params.set("imdb", input.imdb);
  if (input.type === "series") {
    if (!input.season || !input.episode) {
      throw new AutoSubsError(
        "needs_episode",
        "Episódio sem temporada/número não é suportado.",
        400,
      );
    }
    params.set("season", input.season);
    params.set("episode", input.episode);
  }
  const extra = input.extra ?? {};
  if (extra.filename) params.set("filename", extra.filename.slice(0, 240));
  if (extra.videoSize) params.set("size", extra.videoSize);
  if (extra.videoHash) params.set("hash", extra.videoHash);
  const langCode = autoSubsCode(input.targetLang);
  if (langCode) params.set("langs", langCode);

  const mePromise = fetchAutoSubsMe(key, env, fetchImpl).catch(() => null);
  const reply = await fetchAutoSubsJson(
    `${autoSubsApiRoot(env)}/search?${params.toString()}`,
    fetchImpl,
    key,
    20000,
  );
  const me = await mePromise;

  const state = String(reply.state ?? "ok").toLowerCase();
  if (!ACCEPTED_SEARCH_STATES.has(state)) {
    throw new AutoSubsError(
      state || "failed",
      redactSecrets(String(reply.message ?? ""), [key]),
      502,
    );
  }

  let rawItems: unknown[] = [];
  if (Array.isArray(reply.subtitles)) rawItems = reply.subtitles;
  else if (Array.isArray(reply.items)) rawItems = reply.items;
  if (state === "paused_tap" && rawItems.length === 0 && reply.id !== undefined) {
    rawItems = [{ id: reply.id, state: "paused_tap" }];
  }

  const items: AutoSubsItem[] = [];
  for (const raw of rawItems) {
    if (!raw || typeof raw !== "object") continue;
    const item = raw as Record<string, unknown>;
    if (item.id === undefined || item.id === null || String(item.id) === "") continue;
    items.push({ ...item, id: String(item.id) } as AutoSubsItem);
  }

  const language = resolveAutoSubsLanguage(me?.language, items[0], input.targetLang);
  return { items, me, language };
}

function languageFromAnyCode(value: unknown): LangDef | undefined {
  if (typeof value !== "string") return undefined;
  const text = value.trim();
  if (!text) return undefined;
  // Auto-Subs code3 conventions first (por = pt-BR, pot = pt-PT), then names
  // and BCP47/ISO codes (pt-BR, pt, eng, Spanish, ...).
  return fromAutoSubsCode(text) ?? findLang(text);
}

/** Resolves the language code Auto-Subs used for a track. */
export function resolveAutoSubsLanguage(
  accountLanguage: AutoSubsLanguage | null | undefined,
  item: AutoSubsItem | undefined,
  fallbackLang: string,
): LangDef {
  const candidates: unknown[] = [];
  if (item?.code3) candidates.push(item.code3);
  if (item?.id) {
    const match = /\.([a-z]{3})(?:\.(?:d|h|dh))?(?:~|$)/.exec(String(item.id));
    if (match) candidates.push(match[1]);
  }
  if (item?.lang) candidates.push(item.lang);
  if (accountLanguage?.code3) candidates.push(accountLanguage.code3);
  if (accountLanguage?.code) candidates.push(accountLanguage.code);
  if (accountLanguage?.name) candidates.push(accountLanguage.name);
  for (const candidate of candidates) {
    const lang = languageFromAnyCode(candidate);
    if (lang) return lang;
  }
  return langOr(fallbackLang);
}

interface DownloadWaiter {
  promise: Promise<string>;
}

const downloadJobs = new Map<string, DownloadWaiter>();

/**
 * Downloads the translated SRT for an Auto-Subs item. The API can hold the
 * request while a new title is being translated and then answer with a JSON
 * notice; in that case we poll until it is ready or our wait budget ends.
 */
export async function downloadAutoSubsSubtitle(
  key: string,
  itemId: string,
  env: Env,
  fetchImpl: typeof fetch = fetch,
): Promise<string> {
  const cleanKey = String(key ?? "").trim();
  const cleanId = String(itemId ?? "").trim();
  if (!cleanKey) throw new AutoSubsError("no_key", "Informe sua chave da API Auto-Subs.", 401);
  if (!cleanId) throw new AutoSubsError("not_available", "Legenda sem identificador.", 400);

  const jobKey = await sha256Hex(`${autoSubsApiRoot(env)}|${cleanKey}|${cleanId}`);
  const running = downloadJobs.get(jobKey);
  if (running) return await running.promise;

  const promise = downloadLoop(cleanKey, cleanId, env, fetchImpl);
  downloadJobs.set(jobKey, { promise });
  try {
    return await promise;
  } finally {
    downloadJobs.delete(jobKey);
  }
}

async function downloadLoop(
  key: string,
  itemId: string,
  env: Env,
  fetchImpl: typeof fetch,
): Promise<string> {
  const waitMs = envInt(env, "AUTO_SUBS_WAIT_MS", 115000, 100, 600000);
  const pollMs = envInt(env, "AUTO_SUBS_POLL_MS", 1800, 10, 5000);
  const deadline = Date.now() + waitMs;
  const url = `${autoSubsApiRoot(env)}/download?${
    new URLSearchParams({ key, id: itemId }).toString()
  }`;
  let lastPending = false;

  while (Date.now() < deadline) {
    const remaining = deadline - Date.now();
    const timeout = Math.min(remaining + 1500, 125000);
    let response: Response;
    try {
      response = await fetchWithTimeout(fetchImpl, url, { headers: headers() }, timeout);
    } catch (error) {
      const message = errorMessage(error);
      if (/abort|timeout|timed out/i.test(message)) {
        lastPending = true;
        // The API can hold the request for the whole translation window. If
        // our own budget ended, report "still translating" (504 + Retry-After)
        // instead of a generic network error.
        if (Date.now() >= deadline - 1000) break;
        await sleep(Math.min(500, Math.max(0, deadline - Date.now())));
        continue;
      }
      throw new AutoSubsError(
        "network",
        redactSecrets(`Auto-Subs download failed: ${message}`, [key]),
      );
    }

    const contentType = (response.headers.get("content-type") || "").toLowerCase();
    const body = await response.text();
    const stripped = body.replace(/^\s+/, "");
    const looksJson = stripped.startsWith("{") ||
      (contentType.includes("json") && (stripped.startsWith("{") || stripped.startsWith("[")));

    if (looksJson) {
      let data: Record<string, unknown> | null = null;
      try {
        const parsed = JSON.parse(stripped);
        if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
          data = parsed as Record<string, unknown>;
        }
      } catch {
        data = null;
      }
      if (data) {
        const state = String(data.state ?? "").toLowerCase();
        if (
          response.status === 202 ||
          (data.error === undefined && PENDING_STATES.has(state))
        ) {
          lastPending = true;
          await sleep(Math.min(pollMs, Math.max(0, deadline - Date.now())));
          continue;
        }
        const code = codeFromError(data, response.status);
        const message = redactSecrets(String(data.message ?? ""), [key]);
        const status = code === "invalid_key"
          ? 403
          : code === "rate_limited"
          ? 429
          : READY_STATES.has(state) && response.ok
          ? 502
          : response.status || 502;
        throw new AutoSubsError(
          code === "invalid_key" || code === "rate_limited" ? code : "failed",
          message,
          status,
        );
      }
    }

    if (response.ok && stripped.includes("-->")) {
      return stripped.endsWith("\n") ? stripped : `${stripped}\n`;
    }
    if (response.status === 202) {
      lastPending = true;
      await sleep(Math.min(pollMs, Math.max(0, deadline - Date.now())));
      continue;
    }
    if (response.status === 401 || response.status === 403) {
      throw new AutoSubsError("invalid_key", redactSecrets(body.slice(0, 300), [key]), 403);
    }
    if (response.status === 429) {
      throw new AutoSubsError("rate_limited", redactSecrets(body.slice(0, 300), [key]), 429);
    }
    if (response.status === 404) {
      throw new AutoSubsError("not_available", redactSecrets(body.slice(0, 300), [key]), 404);
    }
    if (response.ok) {
      throw new AutoSubsError("not_available", "Auto-Subs não retornou uma legenda válida.", 502);
    }
    throw new AutoSubsError(
      "failed",
      redactSecrets(body.slice(0, 300), [key]),
      response.status || 502,
    );
  }

  throw new AutoSubsError(
    lastPending ? "still_translating" : "timeout",
    lastPending
      ? "A tradução ainda está em andamento no Auto-Subs. Tente novamente em instantes."
      : "Tempo esgotado aguardando o Auto-Subs.",
    504,
  );
}
