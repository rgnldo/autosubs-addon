import { Env, envString } from "./config.ts";
import { errorMessage, fetchWithTimeout } from "./http.ts";
import { fromStremioCode } from "./languages.ts";

export interface SubtitleQuery {
  type: "movie" | "series";
  id: string;
  extra: Record<string, string>;
}

export interface SourceCandidate {
  id: string;
  url: string;
  /** Raw OpenSubtitles language code (e.g. eng, spa, pob). */
  langCode: string;
  /** Canonical language id (e.g. en, es, pt-BR). */
  langId: string;
  name: string;
  release: string;
  index: number;
}

export class SourceError extends Error {
  code: string;
  constructor(code: string, message: string) {
    super(message);
    this.name = "SourceError";
    this.code = code;
  }
}

const EXTRA_KEYS = ["videoHash", "videoSize", "filename", "videoDuration", "videoFps"];

export function pickExtra(extra: Record<string, string> | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!extra) return out;
  for (const key of EXTRA_KEYS) {
    const value = extra[key];
    if (typeof value !== "string") continue;
    const text = value.trim();
    if (!text) continue;
    out[key] = text.slice(0, 240);
  }
  return out;
}

export interface ParsedTitleId {
  imdb: string;
  season?: string;
  episode?: string;
  valid: boolean;
}

/** Parses `tt1234567` or `tt1234567:1:2` (movie/series are checked by the caller). */
export function parseTitleId(type: string, rawId: string): ParsedTitleId {
  const id = String(rawId ?? "").trim();
  const parts = id.split(":");
  const imdb = parts[0] || "";
  if (!/^tt\d{5,}$/.test(imdb)) return { imdb, valid: false };
  if (type === "series") {
    const season = parts[1];
    const episode = parts[2];
    if (!season || !episode || !/^\d+$/.test(season) || !/^\d+$/.test(episode)) {
      return { imdb, season, episode, valid: false };
    }
    return { imdb, season, episode, valid: true };
  }
  if (type === "movie") return { imdb, valid: true };
  return { imdb, valid: false };
}

export function openSubtitlesBase(env: Env): string {
  return (envString(env, "OPENSUBTITLES_BASE", "https://opensubtitles-v3.strem.io")).replace(
    /\/+$/,
    "",
  );
}

/** Hosts from which the public engine is willing to download a subtitle. */
export function sourceHostAllowed(url: URL, env: Env): boolean {
  if (url.protocol !== "https:") return false;
  const host = url.hostname.toLowerCase();
  const allowed = ["strem.io"];
  try {
    allowed.push(new URL(openSubtitlesBase(env)).hostname.toLowerCase());
  } catch {
    // Ignore a malformed override; the default allowlist still applies.
  }
  for (const value of envString(env, "ALLOWED_SOURCE_HOSTS").split(",")) {
    const hostname = value.trim().toLowerCase();
    if (hostname) allowed.push(hostname);
  }
  return allowed.some((domain) => host === domain || host.endsWith(`.${domain}`));
}

export function normalizeSourceUrl(raw: string, env: Env): string | null {
  let value = String(raw ?? "").trim();
  if (!value) return null;
  if (value.startsWith("//")) value = `https:${value}`;
  if (value.startsWith("http://")) value = `https://${value.slice("http://".length)}`;
  try {
    const url = new URL(value);
    if (!sourceHostAllowed(url, env)) return null;
    return url.toString();
  } catch {
    return null;
  }
}

/** Searches Stremio's keyless OpenSubtitles v3 proxy. */
export async function searchOpenSubtitles(
  query: SubtitleQuery,
  env: Env,
  fetchImpl: typeof fetch = fetch,
): Promise<SourceCandidate[]> {
  const type = query.type;
  const id = String(query.id ?? "").trim();
  if ((type !== "movie" && type !== "series") || !id) return [];
  if (!parseTitleId(type, id).valid) return [];

  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(pickExtra(query.extra))) params.set(key, value);
  const qs = params.toString();
  const url = `${openSubtitlesBase(env)}/subtitles/${encodeURIComponent(type)}/${
    encodeURIComponent(id)
  }.json${qs ? `?${qs}` : ""}`;

  let response: Response;
  try {
    response = await fetchWithTimeout(
      fetchImpl,
      url,
      {
        headers: {
          "User-Agent": "AutoSubsAddon/1.0 (Stremio addon)",
          Accept: "application/json",
        },
      },
      12000,
    );
  } catch (error) {
    throw new SourceError(
      "source_unreachable",
      `OpenSubtitles v3 request failed: ${errorMessage(error)}`,
    );
  }
  if (!response.ok) {
    throw new SourceError("source_http", `OpenSubtitles v3 HTTP ${response.status}`);
  }
  let data: unknown;
  try {
    data = await response.json();
  } catch {
    throw new SourceError("source_bad_response", "OpenSubtitles v3 returned malformed JSON");
  }
  const rows = Array.isArray(data) ? data : (data && typeof data === "object" &&
      Array.isArray((data as { subtitles?: unknown }).subtitles))
    ? (data as { subtitles: unknown[] }).subtitles
    : [];

  const candidates: SourceCandidate[] = [];
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    if (!row || typeof row !== "object") continue;
    const item = row as Record<string, unknown>;
    const normalizedUrl = normalizeSourceUrl(String(item.url ?? ""), env);
    if (!normalizedUrl) continue;
    const langCode = String(item.lang ?? item.language ?? "").trim().toLowerCase();
    const lang = fromStremioCode(langCode);
    const name = String(item.subtitleFileName || item.movieReleaseName || `Legenda ${i + 1}`)
      .trim();
    const release = String(item.movieReleaseName || "").trim();
    candidates.push({
      id: String(item.id ?? `${i}`),
      url: normalizedUrl,
      langCode,
      langId: lang?.id ?? "",
      name,
      release,
      index: i,
    });
  }
  return candidates;
}

function filenameTokens(extra: Record<string, string>): string[] {
  const filename = String(extra.filename ?? "").toLowerCase();
  if (!filename) return [];
  const base = filename.replace(/\.[a-z0-9]{2,4}$/i, "");
  return Array.from(new Set(base.split(/[^a-z0-9]+/).filter((token) => token.length >= 3)));
}

function matchScore(candidate: SourceCandidate, tokens: string[]): number {
  if (!tokens.length) return 0;
  const haystack = `${candidate.name} ${candidate.release}`.toLowerCase();
  let score = 0;
  for (const token of tokens) {
    if (haystack.includes(token)) score++;
  }
  return score;
}

/**
 * Picks the best tracks: English first (using the player's filename to prefer
 * a matching release), any language only when no English track exists.
 * Duplicate releases are collapsed and at most `max` tracks are returned.
 */
export function selectCandidates(
  candidates: SourceCandidate[],
  config: { lang: string; max: number },
  extra: Record<string, string> = {},
): SourceCandidate[] {
  const english = candidates.filter((candidate) => candidate.langId === "en");
  const pool = english.length ? english : candidates.slice();
  const tokens = filenameTokens(extra);
  const scored = pool.map((candidate) => ({
    candidate,
    match: matchScore(candidate, tokens),
    order: candidate.index,
  }));
  scored.sort((a, b) => (b.match - a.match) || (a.order - b.order));

  const seen = new Set<string>();
  const out: SourceCandidate[] = [];
  const max = Math.min(5, Math.max(1, config.max || 3));
  for (const entry of scored) {
    const candidate = entry.candidate;
    const key = `${candidate.langId}|${
      candidate.name.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()
    }`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(candidate);
    if (out.length >= max) break;
  }
  return out;
}

/** Downloads the source SRT from an allowlisted OpenSubtitles v3 URL. */
export async function fetchSourceSubtitle(
  rawUrl: string,
  env: Env,
  fetchImpl: typeof fetch = fetch,
): Promise<string> {
  const normalized = normalizeSourceUrl(rawUrl, env);
  if (!normalized) {
    throw new SourceError("source_not_allowed", "Subtitle source URL is not allowlisted");
  }
  let response: Response;
  try {
    response = await fetchWithTimeout(
      fetchImpl,
      normalized,
      {
        headers: {
          "User-Agent": "AutoSubsAddon/1.0 (Stremio addon)",
          Referer: "https://www.stremio.com/",
          Accept: "*/*",
        },
      },
      20000,
    );
  } catch (error) {
    throw new SourceError("source_unreachable", `Subtitle download failed: ${errorMessage(error)}`);
  }
  if (!response.ok) {
    throw new SourceError("source_http", `Subtitle download HTTP ${response.status}`);
  }
  const declaredLength = Number(response.headers.get("content-length") ?? 0);
  if (declaredLength > 8 * 1024 * 1024) {
    throw new SourceError("source_too_large", "Subtitle file is too large");
  }
  const body = await response.text();
  if (body.length > 8 * 1024 * 1024) {
    throw new SourceError("source_too_large", "Subtitle file is too large");
  }
  const trimmed = body.trimStart();
  if (trimmed.startsWith("<") || /^<!doctype/i.test(trimmed)) {
    throw new SourceError("source_html", "Subtitle download returned an HTML page");
  }
  if (trimmed.startsWith("PK")) {
    throw new SourceError("source_zip", "Subtitle download returned a ZIP archive");
  }
  if (!body.includes("-->")) {
    throw new SourceError("source_invalid", "Subtitle file contains no cues");
  }
  return body;
}
