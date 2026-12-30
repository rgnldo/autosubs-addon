import { LOGO_PNG_BASE64, LOGO_SVG } from "./assets.ts";
import {
  ADDON_ID,
  ADDON_NAME,
  ADDON_VERSION,
  AddonConfig,
  apiKeyFor,
  ConfigError,
  decodeConfig,
  defaultConfig,
  encodeConfig,
  Env,
  envInt,
  envString,
} from "./config.ts";
import {
  autoSubsApiRoot,
  AutoSubsError,
  downloadAutoSubsSubtitle,
  fetchAutoSubsMe,
  resolveAutoSubsLanguage,
  searchAutoSubs,
} from "./autosubs.ts";
import {
  base64ToBytes,
  errorMessage,
  htmlResponse,
  jsonResponse,
  preflightResponse,
  redactSecrets,
  sha256Hex,
  srtResponse,
  stripControlChars,
  textResponse,
} from "./http.ts";
import { langOr, stremioCodeToGoogle } from "./languages.ts";
import {
  fetchSourceSubtitle,
  normalizeSourceUrl,
  parseTitleId,
  searchOpenSubtitles,
  selectCandidates,
  SourceError,
} from "./opensubtitles.ts";
import {
  cleanCueText,
  Cue,
  isSoundDescription,
  parseSrt,
  renderTranslatedSrt,
  stripAdCues,
} from "./srt.ts";
import { signToken, verifyToken } from "./token.ts";
import { translateTexts } from "./translate.ts";
import { renderConfigurePage } from "./ui.ts";

export const REPO_URL = "https://github.com/rgnldo/autosubs-addon";

export interface AppDeps {
  /** Injectable fetch for tests; production uses the runtime's global fetch. */
  fetchImpl?: typeof fetch;
}

interface SubtitleEntry {
  id: string;
  url: string;
  lang: string;
  label: string;
}

type PublicTokenPayload = {
  u?: unknown;
  s?: unknown;
  t?: unknown;
  d?: unknown;
  h?: unknown;
};

const srtCache = new Map<string, { value: string; expiresAt: number }>();
const srtJobs = new Map<string, Promise<string>>();
const SRT_CACHE_MAX = 200;

function cacheTtlMs(env: Env): number {
  return envInt(env, "SRT_CACHE_TTL_MS", 6 * 60 * 60 * 1000, 60_000, 7 * 24 * 60 * 60 * 1000);
}

function cacheGet(key: string): string | undefined {
  const entry = srtCache.get(key);
  if (!entry) return undefined;
  if (entry.expiresAt <= Date.now()) {
    srtCache.delete(key);
    return undefined;
  }
  return entry.value;
}

function cacheSet(key: string, value: string, ttlMs: number): void {
  if (srtCache.size >= SRT_CACHE_MAX) {
    const oldest = srtCache.keys().next().value;
    if (oldest !== undefined) srtCache.delete(oldest);
  }
  srtCache.set(key, { value, expiresAt: Date.now() + ttlMs });
}

async function cachedJob(
  key: string,
  ttlMs: number,
  producer: () => Promise<string>,
): Promise<string> {
  const cached = cacheGet(key);
  if (cached !== undefined) return cached;
  const running = srtJobs.get(key);
  if (running) return await running;
  const job = producer()
    .then((value) => {
      cacheSet(key, value, ttlMs);
      return value;
    })
    .finally(() => {
      srtJobs.delete(key);
    });
  srtJobs.set(key, job);
  return await job;
}

function baseUrl(request: Request, env: Env): string {
  const configured = envString(env, "PUBLIC_URL").replace(/\/+$/, "");
  if (configured) return configured;
  return new URL(request.url).origin;
}

function stripSuffix(value: string, suffix: string): string | null {
  return value.endsWith(suffix) ? value.slice(0, -suffix.length) : null;
}

function safeDecodeSegment(segment: string): string {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
}

/**
 * Keeps segments percent-encoded. The `extra` segment is parsed later with
 * URLSearchParams, so `%26` inside a filename must not become a separator.
 */
function splitPath(pathname: string): string[] {
  return pathname.split("/").filter(Boolean);
}

function logFailure(
  scope: string,
  error: unknown,
  secrets: Array<string | undefined | null> = [],
): void {
  const message = redactSecrets(errorMessage(error), secrets).replace(/\s+/g, " ").slice(0, 320);
  console.warn(`[${scope}] ${message}`);
}

function clampLabel(value: string, max = 64): string {
  const clean = stripControlChars(value, " ").replace(/\s+/g, " ").trim();
  if (clean.length <= max) return clean;
  return `${clean.slice(0, Math.max(1, max - 1)).trimEnd()}…`;
}

function publicTrackLabel(sourceName: string, dual: boolean): string {
  const base = String(sourceName ?? "")
    .replace(/\.(srt|vtt|ass|ssa)$/i, "")
    .replace(/[_]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const prefix = dual ? "AutoSubs IA (dual)" : "AutoSubs IA";
  return base ? clampLabel(`${prefix} · ${base}`, 82) : prefix;
}

function autoSubsTrackLabel(itemName: string, state: string | undefined): string {
  const cleaned = String(itemName ?? "").replace(/\s+/g, " ").trim();
  if (!cleaned) {
    return state === "paused_tap" ? "Auto-Subs IA · traduzir agora" : "Auto-Subs IA · tradução";
  }
  // Names coming from Auto-Subs already mention the service ("Auto-Subs · ..."
  // or "English (Auto-Subs)"); prefix ours only when they do not.
  const label = /auto.?subs/i.test(cleaned) ? cleaned : `Auto-Subs IA · ${cleaned}`;
  return clampLabel(label, 110);
}

export function buildManifest(
  config: AddonConfig,
  base: string,
  env: Env = {},
): Record<string, unknown> {
  const lang = langOr(config.lang);
  const key = apiKeyFor(config, env);
  let engineDescription: string;
  if (config.engine === "public") {
    engineDescription = "Tradução pública via OpenSubtitles v3 + Google Translate";
  } else if (config.engine === "autosubs") {
    engineDescription = key
      ? "Tradução com IA via API Auto-Subs (sua conta)"
      : "Tradução via API Auto-Subs (configure sua chave)";
  } else {
    engineDescription = key
      ? "IA Auto-Subs com fallback público automático"
      : "Tradução pública gratuita (adicione sua chave Auto-Subs para usar a IA oficial)";
  }
  return {
    id: ADDON_ID,
    version: ADDON_VERSION,
    name: ADDON_NAME,
    description:
      `Legendas traduzidas automaticamente para ${lang.native}. ${engineDescription}. Stremio e Nuvio.`,
    logo: `${base}/assets/logo.png`,
    resources: ["subtitles"],
    types: ["movie", "series"],
    idPrefixes: ["tt"],
    catalogs: [],
    behaviorHints: {
      configurable: true,
      configurationRequired: false,
    },
  };
}

function handleConfigure(env: Env): Response {
  const html = renderConfigurePage({
    defaults: defaultConfig(env),
    hasServerKey: Boolean(envString(env, "AUTO_SUBS_API_KEY")),
    repoUrl: REPO_URL,
  });
  return htmlResponse(html, { headers: { "Cache-Control": "no-store" } });
}

function assetResponse(body: BodyInit, contentType: string): Response {
  return new Response(body, {
    headers: {
      "Content-Type": contentType,
      "Cache-Control": "public, max-age=86400",
      "Access-Control-Allow-Origin": "*",
    },
  });
}

/** Builds the subtitle list for a title. Never throws. */
async function listSubtitles(
  config: AddonConfig,
  type: "movie" | "series",
  id: string,
  extra: Record<string, string>,
  base: string,
  env: Env,
  fetchImpl: typeof fetch,
): Promise<SubtitleEntry[]> {
  const language = langOr(config.lang);
  const key = apiKeyFor(config, env);
  const parsed = parseTitleId(type, id);
  if (!parsed.valid) return [];

  const engine = config.engine;
  const wantsAutoSubs = engine !== "public" && Boolean(key);

  if (wantsAutoSubs) {
    try {
      const official = await searchAutoSubs(
        {
          key,
          type,
          imdb: parsed.imdb,
          season: parsed.season,
          episode: parsed.episode,
          extra,
          targetLang: config.lang,
        },
        env,
        fetchImpl,
      );
      if (official.items.length) {
        const configSegment = encodeConfig(config);
        const entries: SubtitleEntry[] = [];
        for (const item of official.items) {
          const trackLang = resolveAutoSubsLanguage(official.me?.language, item, config.lang);
          const itemToken = await signToken({ i: item.id }, env, "autosubs");
          entries.push({
            id: `autosubs:${item.id}`,
            url: `${base}/${configSegment}/autosubs/${itemToken}.srt`,
            lang: trackLang.stremio,
            label: autoSubsTrackLabel(
              String(item.name ?? item.label ?? item.release ?? ""),
              item.state,
            ),
          });
        }
        return entries;
      }
      // Auto-Subs answered but has no track for this title. In auto mode we
      // still try the public engine below.
    } catch (error) {
      const code = error instanceof AutoSubsError ? `${error.code}: ` : "";
      logFailure("autosubs-search", `${code}${errorMessage(error)}`, [key]);
    }
    if (engine === "autosubs") return [];
  }

  // Keyless public engine (also the fallback of "auto").
  try {
    const candidates = await searchOpenSubtitles({ type, id, extra }, env, fetchImpl);
    const selected = selectCandidates(candidates, config, extra);
    const entries: SubtitleEntry[] = [];
    for (let i = 0; i < selected.length; i++) {
      const candidate = selected[i];
      const sourceGoogle = stremioCodeToGoogle(candidate.langCode);
      const payload = {
        u: candidate.url,
        s: sourceGoogle,
        t: language.google,
        d: config.dual,
        h: config.hearing,
      };
      const token = await signToken(payload, env, "pub");
      entries.push({
        id: `public:${i}:${candidate.id}`,
        url: `${base}/srt/${token}.srt`,
        lang: language.stremio,
        label: publicTrackLabel(candidate.name, config.dual),
      });
    }
    return entries;
  } catch (error) {
    logFailure("public-search", error, [key]);
    return [];
  }
}

async function handleSubtitlesRequest(
  config: AddonConfig,
  type: string,
  id: string,
  extra: Record<string, string>,
  request: Request,
  env: Env,
  fetchImpl: typeof fetch,
): Promise<Response> {
  const normalizedType = type.toLowerCase();
  if (normalizedType !== "movie" && normalizedType !== "series") {
    return jsonResponse({ subtitles: [] }, { headers: { "Cache-Control": "no-store" } });
  }
  const base = baseUrl(request, env);
  const subtitles = await listSubtitles(
    config,
    normalizedType,
    id,
    extra,
    base,
    env,
    fetchImpl,
  );
  return jsonResponse({ subtitles }, { headers: { "Cache-Control": "no-store" } });
}

function parseExtra(extraPart: string | null, url: URL): Record<string, string> {
  const extra: Record<string, string> = {};
  if (extraPart) {
    for (const [key, value] of new URLSearchParams(extraPart)) extra[key] = value;
  }
  for (const [key, value] of url.searchParams) extra[key] = value;
  return extra;
}

/**
 * Handles /subtitles/{type}/{id}.json and /subtitles/{type}/{id}/{extra}.json
 * for both configured and unconfigured install URLs.
 */
async function handleSubtitlesRoute(
  config: AddonConfig,
  rest: string[],
  url: URL,
  request: Request,
  env: Env,
  fetchImpl: typeof fetch,
): Promise<Response> {
  if (rest.length !== 2 && rest.length !== 3) {
    return jsonResponse({ error: "not_found" }, { status: 404 });
  }
  const type = safeDecodeSegment(rest[0]);
  let id: string | null;
  let extraPart: string | null = null;
  if (rest.length === 2) {
    id = stripSuffix(safeDecodeSegment(rest[1]), ".json");
  } else {
    // With extras the `.json` suffix lives at the end of the extra segment;
    // the id itself has no suffix (e.g. /subtitles/series/tt123:1:1/extra.json).
    id = safeDecodeSegment(rest[1]);
    // Keep the extra part encoded: URLSearchParams decodes each key/value
    // separately, preserving encoded `&`/`=` inside filenames.
    extraPart = stripSuffix(rest[2], ".json");
  }
  if (id === null || (rest.length === 3 && extraPart === null)) {
    return jsonResponse({ error: "invalid_subtitles_path" }, { status: 400 });
  }
  return await handleSubtitlesRequest(
    config,
    type,
    id,
    parseExtra(extraPart, url),
    request,
    env,
    fetchImpl,
  );
}

function isTokenLang(value: unknown, allowAuto = false): value is string {
  if (typeof value !== "string") return false;
  if (allowAuto && value === "auto") return true;
  return /^[a-z]{2,3}(?:-[A-Za-z]{2,4})?$/.test(value);
}

async function producePublicSrt(
  payload: { url: string; source: string; target: string; dual: boolean; hearing: boolean },
  env: Env,
  fetchImpl: typeof fetch,
): Promise<string> {
  const raw = await fetchSourceSubtitle(payload.url, env, fetchImpl);
  let cues: Cue[] = stripAdCues(parseSrt(raw));
  if (!cues.length) throw new SourceError("empty_subtitle", "A legenda original não contém falas.");

  cues = cues
    .map((cue) => ({ ...cue, text: cleanCueText(cue.text) }))
    .filter((cue) => cue.text !== "");
  if (!payload.hearing) {
    const filtered = cues.filter((cue) => !isSoundDescription(cue.text));
    if (filtered.length) cues = filtered;
  }
  if (!cues.length) throw new SourceError("empty_subtitle", "A legenda original não contém falas.");

  const originals = cues.map((cue) => cue.text);
  const sameLanguage = payload.source.toLowerCase() === payload.target.toLowerCase();
  const translations = sameLanguage ? originals.slice() : await translateTexts(originals, {
    sourceLang: payload.source,
    targetLang: payload.target,
    concurrency: envInt(env, "TRANSLATE_CONCURRENCY", 3, 1, 6),
    maxChars: envInt(env, "MAX_BATCH_CHARS", 6500, 500, 7000),
    maxItems: envInt(env, "MAX_BATCH_ITEMS", 50, 1, 60),
    timeoutMs: envInt(env, "TRANSLATE_TIMEOUT_MS", 20000, 2000, 60000),
    fetchImpl,
  });
  return renderTranslatedSrt(cues, originals, translations, payload.dual && !sameLanguage);
}

async function handlePublicSrt(
  token: string | null,
  env: Env,
  fetchImpl: typeof fetch,
): Promise<Response> {
  if (!token) return textResponse("Legenda inválida.", { status: 400 });
  const payload = await verifyToken<PublicTokenPayload>(token, env, "pub");
  if (
    !payload ||
    typeof payload.u !== "string" ||
    !isTokenLang(payload.s, true) ||
    !isTokenLang(payload.t) ||
    typeof payload.d !== "boolean" ||
    typeof payload.h !== "boolean"
  ) {
    return textResponse("Legenda inválida ou expirada.", { status: 400 });
  }
  if (!normalizeSourceUrl(payload.u, env)) {
    return textResponse("Origem de legenda não permitida.", { status: 400 });
  }

  const normalized = {
    url: normalizeSourceUrl(payload.u, env) as string,
    source: payload.s,
    target: payload.t,
    dual: payload.d,
    hearing: payload.h,
  };
  const cacheKey = `pub:${await sha256Hex(
    JSON.stringify([
      normalized.url,
      normalized.source,
      normalized.target,
      normalized.dual,
      normalized.hearing,
    ]),
  )}`;

  try {
    const srt = await cachedJob(
      cacheKey,
      cacheTtlMs(env),
      () => producePublicSrt(normalized, env, fetchImpl),
    );
    return srtResponse(srt, { headers: { "Cache-Control": "public, max-age=86400" } });
  } catch (error) {
    const code = error instanceof SourceError ? error.code : "translation_failed";
    logFailure("public-srt", error);
    const message = code === "translation_unavailable" || code === "translation_failed"
      ? "Não foi possível traduzir a legenda agora. Tente novamente em instantes."
      : "Não foi possível obter ou processar a legenda original.";
    return textResponse(message, { status: code === "source_not_allowed" ? 400 : 502 });
  }
}

async function handleAutoSubsSrt(
  config: AddonConfig,
  token: string | null,
  env: Env,
  fetchImpl: typeof fetch,
): Promise<Response> {
  const key = apiKeyFor(config, env);
  if (!key) return textResponse("Chave da API Auto-Subs não configurada.", { status: 401 });
  if (!token) return textResponse("Legenda inválida.", { status: 400 });
  const payload = await verifyToken<{ i?: unknown }>(token, env, "autosubs");
  if (!payload || typeof payload.i !== "string" || !payload.i) {
    return textResponse("Legenda inválida ou expirada.", { status: 400 });
  }
  const itemId = payload.i;
  const cacheKey = `as:${await sha256Hex(`${autoSubsApiRoot(env)}|${key}|${itemId}`)}`;
  try {
    const srt = await cachedJob(
      cacheKey,
      Math.min(cacheTtlMs(env), 60 * 60 * 1000),
      () => downloadAutoSubsSubtitle(key, itemId, env, fetchImpl),
    );
    return srtResponse(srt, { headers: { "Cache-Control": "public, max-age=3600" } });
  } catch (error) {
    const message = redactSecrets(errorMessage(error), [key]);
    logFailure("autosubs-download", message, [key]);
    const status = error instanceof AutoSubsError
      ? (error.status === 403 ? 403 : error.status === 429 ? 429 : error.status === 504 ? 504 : 502)
      : 502;
    const headers: Record<string, string> = {};
    if (status === 504) headers["Retry-After"] = "5";
    if (status === 403) headers["WWW-Authenticate"] = 'Bearer realm="Auto-Subs"';
    // Never echo upstream auth errors: they can contain the rejected key.
    const safeMessage = status === 403
      ? "Chave da API Auto-Subs inválida ou expirada."
      : status === 429
      ? "Limite de requisições do Auto-Subs atingido. Tente novamente em instantes."
      : message || "Não foi possível obter a legenda traduzida do Auto-Subs.";
    return textResponse(safeMessage, { status, headers });
  }
}

async function handleTestKey(
  request: Request,
  env: Env,
  fetchImpl: typeof fetch,
): Promise<Response> {
  let body: Record<string, unknown> = {};
  try {
    const raw = await request.text();
    if (raw.length > 4096) return jsonResponse({ ok: false, error: "bad_request" });
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      body = parsed as Record<string, unknown>;
    }
  } catch {
    return jsonResponse({ ok: false, error: "bad_request" }, { status: 400 });
  }

  const provided = typeof body.key === "string" ? body.key.trim().slice(0, 256) : "";
  const key = provided || (body.useServerKey === true ? envString(env, "AUTO_SUBS_API_KEY") : "");
  if (!key) return jsonResponse({ ok: false, error: "no_key" });

  try {
    const me = await fetchAutoSubsMe(key, env, fetchImpl, true);
    const lang = me.language && typeof me.language === "object"
      ? {
        code: typeof me.language.code === "string" ? me.language.code : undefined,
        code3: typeof me.language.code3 === "string" ? me.language.code3 : undefined,
        name: typeof me.language.name === "string" ? me.language.name : undefined,
        native: typeof me.language.native === "string" ? me.language.native : undefined,
      }
      : null;
    return jsonResponse({
      ok: true,
      plan: typeof me.plan === "string" ? me.plan : null,
      language: lang,
    });
  } catch (error) {
    const err = error instanceof AutoSubsError
      ? error
      : new AutoSubsError("unknown", errorMessage(error));
    const safeMessage = redactSecrets(err.message, [key]);
    return jsonResponse({
      ok: false,
      error: err.code,
      // Keep the friendly Portuguese mapping in the UI when upstream only
      // echoed the error code (e.g. message === "invalid_key").
      message: safeMessage && safeMessage !== err.code ? safeMessage : undefined,
    });
  }
}

async function route(request: Request, env: Env, deps: AppDeps): Promise<Response> {
  const method = request.method.toUpperCase();
  const url = new URL(request.url);
  const fetchImpl = deps.fetchImpl ?? fetch;

  if (method === "OPTIONS") return preflightResponse();
  if (method === "POST") {
    if (url.pathname === "/api/autosubs/test") {
      return await handleTestKey(request, env, fetchImpl);
    }
    return jsonResponse({ error: "method_not_allowed" }, { status: 405 });
  }
  if (method !== "GET" && method !== "HEAD") {
    return jsonResponse({ error: "method_not_allowed" }, {
      status: 405,
      headers: { Allow: "GET, HEAD, OPTIONS, POST" },
    });
  }

  const pathname = url.pathname;
  if (pathname === "/healthz" || pathname === "/health") {
    const fallback = defaultConfig(env);
    return jsonResponse({
      ok: true,
      service: ADDON_ID,
      version: ADDON_VERSION,
      defaultEngine: fallback.engine,
      defaultLang: fallback.lang,
      hasServerKey: Boolean(envString(env, "AUTO_SUBS_API_KEY")),
    });
  }
  if (pathname === "/" || pathname === "/configure" || pathname === "/configure/") {
    return handleConfigure(env);
  }
  if (pathname === "/robots.txt") {
    return textResponse("User-agent: *\nDisallow: /\n", {
      headers: { "Cache-Control": "public, max-age=3600" },
    });
  }
  if (pathname === "/assets/logo.svg") {
    return assetResponse(LOGO_SVG, "image/svg+xml; charset=utf-8");
  }
  if (pathname === "/assets/logo.png" || pathname === "/favicon.ico") {
    return assetResponse(
      new Blob([base64ToBytes(LOGO_PNG_BASE64)], { type: "image/png" }),
      "image/png",
    );
  }

  try {
    if (pathname === "/manifest.json") {
      const base = baseUrl(request, env);
      return jsonResponse(buildManifest(defaultConfig(env), base, env), {
        headers: { "Cache-Control": "public, max-age=300" },
      });
    }

    const segments = splitPath(pathname);
    if (!segments.length) return jsonResponse({ error: "not_found" }, { status: 404 });

    // Public translated SRT. The signed token carries everything needed, so
    // this URL never contains the Auto-Subs key.
    if (segments[0] === "srt") {
      const token = segments.length === 2 ? stripSuffix(segments[1], ".srt") : null;
      return await handlePublicSrt(token, env, fetchImpl);
    }

    // Auto-Subs proxy on an unconfigured install (uses env key, if present).
    if (segments[0] === "autosubs") {
      const token = segments.length === 2 ? stripSuffix(segments[1], ".srt") : null;
      return await handleAutoSubsSrt(defaultConfig(env), token, env, fetchImpl);
    }

    // Unconfigured subtitle list.
    if (segments[0] === "subtitles") {
      return await handleSubtitlesRoute(
        defaultConfig(env),
        segments.slice(1),
        url,
        request,
        env,
        fetchImpl,
      );
    }

    // Everything below starts with a config segment.
    if (segments.length === 2 && segments[1] === "manifest.json") {
      const config = decodeConfig(safeDecodeSegment(segments[0]), env);
      const base = baseUrl(request, env);
      return jsonResponse(buildManifest(config, base, env), {
        headers: { "Cache-Control": "no-store" },
      });
    }

    if (segments.length === 3 && segments[1] === "autosubs") {
      const config = decodeConfig(safeDecodeSegment(segments[0]), env);
      const token = stripSuffix(safeDecodeSegment(segments[2]), ".srt");
      return await handleAutoSubsSrt(config, token, env, fetchImpl);
    }

    if (segments.length >= 3 && segments[1] === "subtitles") {
      const config = decodeConfig(safeDecodeSegment(segments[0]), env);
      return await handleSubtitlesRoute(
        config,
        segments.slice(2),
        url,
        request,
        env,
        fetchImpl,
      );
    }

    return jsonResponse({ error: "not_found" }, { status: 404 });
  } catch (error) {
    if (error instanceof ConfigError) {
      return jsonResponse({ error: error.message }, { status: 400 });
    }
    throw error;
  }
}

/** Framework-agnostic request handler used by Deno, Cloudflare Workers and tests. */
export async function handleRequest(
  request: Request,
  env: Env = {},
  deps: AppDeps = {},
): Promise<Response> {
  try {
    return await route(request, env, deps);
  } catch (error) {
    console.error(`[app] unhandled error: ${redactSecrets(errorMessage(error))}`);
    return jsonResponse({ error: "internal_error" }, { status: 500 });
  }
}
