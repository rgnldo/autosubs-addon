import { decodeBase64UrlText, encodeBase64UrlText, stripControlChars } from "./http.ts";
import { DEFAULT_TARGET_LANG, normalizeLang } from "./languages.ts";
import fileConfig from "../config.json" with { type: "json" };

export const ADDON_ID = "org.rgnldo.autosubs.translator";
export const ADDON_NAME = "AutoSubs Tradutor";
export const ADDON_VERSION = "1.0.0";
export const CONFIG_VERSION = 1;

export type Engine = "auto" | "autosubs" | "public";

export interface AddonConfig {
  v: number;
  /** auto = Auto-Subs first, public fallback; autosubs = Auto-Subs only; public = keyless only. */
  engine: Engine;
  /** Canonical language id (see languages.ts), e.g. pt-BR. */
  lang: string;
  /** Optional Auto-Subs API key. Empty means "use AUTO_SUBS_API_KEY from the server, if any". */
  key: string;
  /** Show original + translation in every cue. Used by the public engine. */
  dual: boolean;
  /** Keep sound-description cues like [door creaks]. Used by the public engine. */
  hearing: boolean;
  /** Maximum number of public-engine tracks returned per title (1-5). */
  max: number;
}

/** Environment bindings (Deno env / Workers vars / test object). */
export type Env = Record<string, string | undefined>;

export class ConfigError extends Error {
  constructor(message = "invalid_config") {
    super(message);
    this.name = "ConfigError";
  }
}

export function envString(env: Env, key: string, fallback = ""): string {
  const value = env[key];
  return typeof value === "string" && value.trim() !== "" ? value.trim() : fallback;
}

export function envInt(env: Env, key: string, fallback: number, min: number, max: number): number {
  const raw = envString(env, key);
  if (!raw) return fallback;
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, parsed));
}

export function envBool(env: Env, key: string, fallback: boolean): boolean {
  const raw = envString(env, key).toLowerCase();
  if (!raw) return fallback;
  if (["1", "true", "on", "yes", "sim"].includes(raw)) return true;
  if (["0", "false", "off", "no", "nao", "não"].includes(raw)) return false;
  return fallback;
}

function normalizeEngine(value: unknown, fallback: Engine = "auto"): Engine {
  const key = String(value ?? "").trim().toLowerCase();
  if (key === "auto" || key === "automatico" || key === "automático") return "auto";
  if (key === "autosubs" || key === "auto-subs" || key === "auto_subs" || key === "oficial") {
    return "autosubs";
  }
  if (
    key === "public" || key === "publico" || key === "público" || key === "gratis" ||
    key === "grátis"
  ) {
    return "public";
  }
  return fallback;
}

function sanitizeKey(value: unknown): string {
  if (typeof value !== "string") return "";
  return stripControlChars(value).trim().slice(0, 256);
}

function sanitizeMax(value: unknown, fallback: number): number {
  const parsed = typeof value === "number" ? value : Number.parseInt(String(value ?? ""), 10);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(5, Math.max(1, Math.trunc(parsed)));
}

function boolValue(value: unknown, fallback: boolean): boolean {
  if (typeof value === "boolean") return value;
  if (typeof value === "number") return value !== 0;
  if (typeof value === "string") {
    const key = value.trim().toLowerCase();
    if (["1", "true", "on", "yes", "sim"].includes(key)) return true;
    if (["0", "false", "off", "no", "nao", "não"].includes(key)) return false;
  }
  return fallback;
}

/**
 * Defaults stored in the repository's root `config.json` (the JSON file kept
 * on GitHub). The `key` field is intentionally ignored here: a key committed
 * to a public repository must never become a server default.
 */
function fileBase(): AddonConfig {
  const raw = (fileConfig && typeof fileConfig === "object" && !Array.isArray(fileConfig))
    ? fileConfig as Record<string, unknown>
    : {};
  return {
    v: CONFIG_VERSION,
    engine: normalizeEngine(raw.engine, "auto"),
    lang: normalizeLang(raw.lang, DEFAULT_TARGET_LANG),
    key: "",
    dual: boolValue(raw.dual, false),
    hearing: boolValue(raw.hearing, true),
    max: sanitizeMax(raw.max, 3),
  };
}

function baseFromEnv(env: Env): AddonConfig {
  const base = fileBase();
  return {
    v: CONFIG_VERSION,
    engine: normalizeEngine(env.DEFAULT_ENGINE, base.engine),
    lang: normalizeLang(env.DEFAULT_TARGET_LANG, base.lang),
    // The server-side key is deliberately never copied into the config object;
    // it is looked up at request time so it never leaks into install URLs.
    key: "",
    dual: envBool(env, "DEFAULT_DUAL", base.dual),
    hearing: envBool(env, "DEFAULT_HEARING", base.hearing),
    max: envInt(env, "MAX_PUBLIC_TRACKS", base.max, 1, 5),
  };
}

/** Configuration used by the unconfigured `/manifest.json` and `/subtitles/...` routes. */
export function defaultConfig(env: Env = {}): AddonConfig {
  return baseFromEnv(env);
}

/**
 * Coerces arbitrary input into a safe config. Unknown fields are dropped,
 * languages are normalized and numeric/boolean fields are clamped.
 */
export function sanitizeConfig(raw: unknown, env: Env = {}): AddonConfig {
  const base = baseFromEnv(env);
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return base;
  const obj = raw as Record<string, unknown>;
  return {
    v: CONFIG_VERSION,
    engine: normalizeEngine(obj.engine, base.engine),
    lang: normalizeLang(obj.lang ?? obj.targetLanguage, base.lang),
    key: sanitizeKey(obj.key ?? obj.apiKey),
    dual: boolValue(obj.dual ?? obj.dualSubtitles, base.dual),
    hearing: boolValue(obj.hearing ?? obj.hearingImpaired, base.hearing),
    max: sanitizeMax(obj.max ?? obj.maxTracks, base.max),
  };
}

/** Stable, compact JSON used inside the base64url path segment. */
export function configPayload(config: AddonConfig): AddonConfig {
  return {
    v: CONFIG_VERSION,
    engine: config.engine,
    lang: config.lang,
    key: config.key,
    dual: config.dual,
    hearing: config.hearing,
    max: config.max,
  };
}

export function encodeConfig(config: AddonConfig): string {
  return encodeBase64UrlText(JSON.stringify(configPayload(config)));
}

/**
 * Decodes a config path segment. Accepts both our base64url JSON (preferred)
 * and a URL-encoded JSON object, which makes hand-written install links work.
 */
export function decodeConfig(segment: string, env: Env = {}): AddonConfig {
  let text = String(segment ?? "").trim();
  if (!text) throw new ConfigError("missing_config");
  if (text.length > 4096) throw new ConfigError("config_too_long");
  try {
    if (text.startsWith("%7B") || text.startsWith("%7b")) text = decodeURIComponent(text);
  } catch {
    throw new ConfigError("invalid_config");
  }
  let parsed: unknown;
  try {
    if (text.startsWith("{")) {
      parsed = JSON.parse(text);
    } else {
      // Reject anything that is not URL-safe base64 before decoding.
      if (!/^[A-Za-z0-9_-]+={0,2}$/.test(text)) throw new ConfigError("invalid_config");
      const json = decodeBase64UrlText(text.replace(/=+$/, ""));
      parsed = JSON.parse(json);
    }
  } catch (error) {
    if (error instanceof ConfigError) throw error;
    throw new ConfigError("invalid_config");
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new ConfigError("invalid_config");
  }
  return sanitizeConfig(parsed, env);
}

/** API key for a request: config key first, then the server-side env key. */
export function apiKeyFor(config: AddonConfig, env: Env): string {
  return sanitizeKey(config.key) || sanitizeKey(envString(env, "AUTO_SUBS_API_KEY"));
}
