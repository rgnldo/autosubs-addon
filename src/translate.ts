import { decodeEntities, errorMessage, fetchWithTimeout, sleep } from "./http.ts";

const MULTI_HOSTS = [
  "https://clients5.google.com",
  "https://translate.googleapis.com",
];
const SINGLE_HOSTS = [
  "https://translate.googleapis.com",
  "https://translate.google.com",
];
const BROWSER_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36";

const TM_MAX = 50_000;
const translationMemory = new Map<string, string>();

function tmKey(sourceLang: string, targetLang: string, text: string): string {
  return `${sourceLang}\u0000${targetLang}\u0000${text}`;
}

function tmGet(key: string): string | undefined {
  return translationMemory.get(key);
}

function tmSet(key: string, value: string): void {
  if (translationMemory.size >= TM_MAX) {
    const oldest = translationMemory.keys().next().value;
    if (oldest !== undefined) translationMemory.delete(oldest);
  }
  translationMemory.set(key, value);
}

let hostCursor = 0;
let singleHostCursor = 0;
let lastRequestAt = 0;
let cooldownUntil = 0;

async function rateLimit(sleepImpl: (ms: number) => Promise<void>, minGapMs = 90): Promise<void> {
  const now = Date.now();
  const earliest = Math.max(lastRequestAt + minGapMs, cooldownUntil, now);
  lastRequestAt = earliest;
  const wait = earliest - now;
  if (wait > 0) await sleepImpl(wait);
}

function applyCooldown(ms: number): void {
  cooldownUntil = Math.max(cooldownUntil, Date.now() + ms);
}

class TranslateHttpError extends Error {
  status?: number;
  retryAfter?: number;

  constructor(message: string, status?: number, retryAfter?: number) {
    super(message);
    this.name = "TranslateHttpError";
    this.status = status;
    this.retryAfter = retryAfter;
  }
}

export interface TranslateOptions {
  sourceLang?: string;
  targetLang: string;
  concurrency?: number;
  maxChars?: number;
  maxItems?: number;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
  sleepImpl?: (ms: number) => Promise<void>;
  onProgress?: (progress: { done: number; total: number; batches: number }) => void;
}

/** Parses one element of the `translate_a/t` response (handles sl=auto's nested shape). */
export function parseGoogleMultiItem(item: unknown): string {
  if (typeof item === "string") return item;
  if (Array.isArray(item)) {
    // sl=auto returns [translation, detectedSourceLanguage] per item.
    if (typeof item[0] === "string") return item[0];
    if (Array.isArray(item[0])) {
      let out = "";
      for (const segment of item) {
        if (Array.isArray(segment) && typeof segment[0] === "string") out += segment[0];
        else if (typeof segment === "string") out += segment;
      }
      return out;
    }
    return "";
  }
  if (item && typeof item === "object") {
    const obj = item as Record<string, unknown>;
    if (typeof obj.trans === "string") return obj.trans;
    if (typeof obj.translation === "string") return obj.translation;
    if (Array.isArray(obj.sentences)) {
      return obj.sentences.map((sentence) => {
        if (sentence && typeof sentence === "object") {
          const trans = (sentence as Record<string, unknown>).trans;
          return typeof trans === "string" ? trans : "";
        }
        return "";
      }).join("");
    }
  }
  return "";
}

export function parseGoogleSingle(data: unknown): string {
  if (typeof data === "string") return data;
  if (data && typeof data === "object") {
    const obj = data as Record<string, unknown>;
    if (Array.isArray(obj.sentences)) {
      return obj.sentences.map((sentence) => {
        if (sentence && typeof sentence === "object") {
          const trans = (sentence as Record<string, unknown>).trans;
          return typeof trans === "string" ? trans : "";
        }
        return "";
      }).join("");
    }
  }
  if (Array.isArray(data) && Array.isArray(data[0])) {
    return data[0].map((segment) => (Array.isArray(segment) ? String(segment[0] ?? "") : "")).join(
      "",
    );
  }
  return parseGoogleMultiItem(data);
}

function hasLettersIn(text: string): boolean {
  return /\p{L}/u.test(text);
}

/** Splits texts into GET-sized batches (encoded URL length + item count). */
export function makeBatches(
  texts: string[],
  maxChars = 6500,
  maxItems = 50,
): string[][] {
  const batches: string[][] = [];
  let current: string[] = [];
  let currentChars = 0;
  for (const text of texts) {
    const encodedSize = encodeURIComponent(text).length + 8;
    if (
      current.length > 0 && (currentChars + encodedSize > maxChars || current.length >= maxItems)
    ) {
      batches.push(current);
      current = [];
      currentChars = 0;
    }
    current.push(text);
    currentChars += encodedSize;
  }
  if (current.length) batches.push(current);
  return batches;
}

async function googleMultiOnHost(
  host: string,
  batch: string[],
  sourceLang: string,
  targetLang: string,
  options: { fetchImpl: typeof fetch; sleepImpl: (ms: number) => Promise<void>; timeoutMs: number },
): Promise<string[]> {
  const params = new URLSearchParams();
  params.set("client", "dict-chrome-ex");
  params.set("sl", sourceLang || "auto");
  params.set("tl", targetLang);
  for (const text of batch) params.append("q", text);
  const url = `${host}/translate_a/t?${params.toString()}`;
  if (url.length > 7900) throw new Error("Google batch URL too long");

  await rateLimit(options.sleepImpl, 90);
  let response: Response;
  try {
    response = await fetchWithTimeout(
      options.fetchImpl,
      url,
      { headers: { "User-Agent": BROWSER_UA, Accept: "application/json" } },
      options.timeoutMs,
    );
  } catch (error) {
    throw new TranslateHttpError(`Google request failed: ${errorMessage(error)}`);
  }
  if (!response.ok) {
    const retryAfter = Number(response.headers.get("retry-after"));
    throw new TranslateHttpError(
      `Google HTTP ${response.status}`,
      response.status,
      Number.isFinite(retryAfter) ? retryAfter : undefined,
    );
  }
  let data: unknown;
  try {
    data = await response.json();
  } catch {
    throw new TranslateHttpError("Google returned malformed JSON");
  }
  const items = Array.isArray(data) ? data : [data];
  if (items.length !== batch.length) {
    if (batch.length === 1) {
      const single = parseGoogleMultiItem(data);
      if (single) return [single];
    }
    throw new TranslateHttpError("Google returned an unexpected number of translations");
  }
  const out = items.map(parseGoogleMultiItem);
  for (let i = 0; i < out.length; i++) {
    if (!out[i] && hasLettersIn(batch[i])) {
      throw new TranslateHttpError("Google returned an empty translation");
    }
  }
  return out;
}

async function googleSingle(
  text: string,
  sourceLang: string,
  targetLang: string,
  options: { fetchImpl: typeof fetch; sleepImpl: (ms: number) => Promise<void>; timeoutMs: number },
): Promise<string> {
  let lastError: unknown;
  for (let attempt = 0; attempt < SINGLE_HOSTS.length; attempt++) {
    const host = SINGLE_HOSTS[(singleHostCursor + attempt) % SINGLE_HOSTS.length];
    try {
      const params = new URLSearchParams();
      params.set("client", "gtx");
      params.set("sl", sourceLang || "auto");
      params.set("tl", targetLang);
      params.set("dt", "t");
      params.set("dj", "1");
      params.set("q", text);
      await rateLimit(options.sleepImpl, 120);
      const response = await fetchWithTimeout(
        options.fetchImpl,
        `${host}/translate_a/single?${params.toString()}`,
        { headers: { "User-Agent": BROWSER_UA, Accept: "application/json" } },
        options.timeoutMs,
      );
      if (!response.ok) {
        throw new TranslateHttpError(`Google single HTTP ${response.status}`, response.status);
      }
      const out = parseGoogleSingle(await response.json());
      if (!out && hasLettersIn(text)) {
        throw new TranslateHttpError("Google single returned no text");
      }
      singleHostCursor = (singleHostCursor + attempt + 1) % SINGLE_HOSTS.length;
      return out;
    } catch (error) {
      lastError = error;
      if (error instanceof TranslateHttpError && error.status === 429) {
        applyCooldown(4000);
        await options.sleepImpl(600);
      }
    }
  }
  throw lastError instanceof Error ? lastError : new TranslateHttpError("Google single failed");
}

function splitForMyMemory(text: string, limit = 450): string[] {
  if (text.length <= limit) return [text];
  const chunks: string[] = [];
  let current = "";
  for (const piece of text.split(/(\s+)/)) {
    if (current && current.length + piece.length > limit) {
      chunks.push(current.trim());
      current = "";
    }
    if (piece.length > limit) {
      for (let i = 0; i < piece.length; i += limit) chunks.push(piece.slice(i, i + limit));
    } else {
      current += piece;
    }
  }
  if (current.trim()) chunks.push(current.trim());
  return chunks.length ? chunks : [text];
}

async function myMemoryTranslate(
  text: string,
  sourceLang: string,
  targetLang: string,
  options: { fetchImpl: typeof fetch; timeoutMs: number },
): Promise<string> {
  if (!sourceLang || sourceLang === "auto") {
    throw new TranslateHttpError("MyMemory needs a known source language");
  }
  const chunks = splitForMyMemory(text);
  const out: string[] = [];
  for (const chunk of chunks) {
    const params = new URLSearchParams();
    params.set("q", chunk);
    params.set("langpair", `${sourceLang}|${targetLang}`);
    const response = await fetchWithTimeout(
      options.fetchImpl,
      `https://api.mymemory.translated.net/get?${params.toString()}`,
      { headers: { "User-Agent": BROWSER_UA, Accept: "application/json" } },
      options.timeoutMs,
    );
    if (!response.ok) {
      throw new TranslateHttpError(`MyMemory HTTP ${response.status}`, response.status);
    }
    const data = await response.json() as {
      responseData?: { translatedText?: string };
      quotaFinished?: boolean;
      responseStatus?: number | string;
    };
    const translated = data?.responseData?.translatedText;
    if (!translated || data.quotaFinished) {
      throw new TranslateHttpError("MyMemory returned no translation");
    }
    out.push(decodeEntities(translated));
  }
  return out.join(" ");
}

async function googleBatchResilient(
  batch: string[],
  sourceLang: string,
  targetLang: string,
  options: {
    fetchImpl: typeof fetch;
    sleepImpl: (ms: number) => Promise<void>;
    timeoutMs: number;
  },
  depth = 0,
): Promise<string[]> {
  let lastError: unknown;
  let sawRateLimit = false;
  for (let attempt = 0; attempt < MULTI_HOSTS.length; attempt++) {
    const host = MULTI_HOSTS[(hostCursor + attempt) % MULTI_HOSTS.length];
    try {
      const out = await googleMultiOnHost(host, batch, sourceLang, targetLang, options);
      hostCursor = (hostCursor + attempt + 1) % MULTI_HOSTS.length;
      return out;
    } catch (error) {
      lastError = error;
      if (error instanceof TranslateHttpError && error.status === 429) {
        sawRateLimit = true;
        applyCooldown(5000);
        await options.sleepImpl(500 + attempt * 500);
      }
    }
  }

  // Rate limits often hit the whole batch; split it so only the unlucky cues
  // need a fallback and the rest still get translated by Google.
  if (batch.length > 1 && depth < 8) {
    if (sawRateLimit) await options.sleepImpl(1200);
    const mid = Math.floor(batch.length / 2);
    const left = await googleBatchResilient(
      batch.slice(0, mid),
      sourceLang,
      targetLang,
      options,
      depth + 1,
    );
    const right = await googleBatchResilient(
      batch.slice(mid),
      sourceLang,
      targetLang,
      options,
      depth + 1,
    );
    return left.concat(right);
  }

  const single = batch[0];
  if (depth < 8) {
    try {
      return [await googleSingle(single, sourceLang, targetLang, options)];
    } catch (error) {
      lastError = error;
    }
    try {
      return [await myMemoryTranslate(single, sourceLang, targetLang, options)];
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError instanceof Error ? lastError : new TranslateHttpError("Translation failed");
}

export function postprocessTranslation(text: unknown): string {
  let out = decodeEntities(text === undefined || text === null ? "" : String(text));
  out = out.replace(/\r/g, "").replace(/[ \t\u00a0]+/g, " ");
  out = out.replace(/ *\n */g, "\n").replace(/\n{2,}/g, "\n");
  return out.trim();
}

async function runPool<T>(
  items: T[],
  limit: number,
  worker: (item: T, index: number) => Promise<void>,
): Promise<void> {
  let cursor = 0;
  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (cursor < items.length) {
      const index = cursor++;
      await worker(items[index], index);
    }
  });
  await Promise.all(runners);
}

/**
 * Translates an array of cue strings, preserving order and duplicates.
 * Uses Google's keyless multi-item endpoint first, then single/MyMemory
 * fallbacks. A cue that cannot be translated is left in its original language
 * unless every batch failed, in which case this throws.
 */
export async function translateTexts(
  texts: string[],
  options: TranslateOptions,
): Promise<string[]> {
  const sourceLang = options.sourceLang || "en";
  const targetLang = options.targetLang;
  const fetchImpl = options.fetchImpl ?? fetch;
  const sleepImpl = options.sleepImpl ?? sleep;
  const concurrency = Math.max(1, Math.min(8, options.concurrency ?? 3));
  const maxChars = Math.max(500, Math.min(7000, options.maxChars ?? 6500));
  const maxItems = Math.max(1, Math.min(60, options.maxItems ?? 50));
  const timeoutMs = Math.max(1000, options.timeoutMs ?? 20000);

  if (!texts.length) return [];
  if (sourceLang.toLowerCase() === targetLang.toLowerCase()) return texts.slice();

  const unique: string[] = [];
  const seen = new Set<string>();
  for (const text of texts) {
    if (typeof text !== "string" || text === "" || seen.has(text)) continue;
    seen.add(text);
    unique.push(text);
  }

  const results = new Map<string, string>();
  const pending: string[] = [];
  for (const text of unique) {
    if (!hasLettersIn(text)) {
      results.set(text, text);
      continue;
    }
    const key = tmKey(sourceLang, targetLang, text);
    const cached = tmGet(key);
    if (cached !== undefined) results.set(text, cached);
    else pending.push(text);
  }

  const batches = makeBatches(pending, maxChars, maxItems);
  let done = 0;
  let failedBatches = 0;

  await runPool(batches, concurrency, async (batch) => {
    try {
      const translations = await googleBatchResilient(batch, sourceLang, targetLang, {
        fetchImpl,
        sleepImpl,
        timeoutMs,
      });
      if (!Array.isArray(translations) || translations.length !== batch.length) {
        throw new Error("Translation batch returned the wrong number of results");
      }
      for (let i = 0; i < batch.length; i++) {
        const cleaned = postprocessTranslation(translations[i]);
        const value = cleaned || batch[i];
        results.set(batch[i], value);
        tmSet(tmKey(sourceLang, targetLang, batch[i]), value);
      }
    } catch (error) {
      failedBatches++;
      // Keep the subtitle usable: untranslatable cues stay in the source language.
      for (const source of batch) {
        if (!results.has(source)) results.set(source, source);
      }
      console.warn(`[translate] batch failed (${batch.length} cues): ${errorMessage(error)}`);
    } finally {
      done += batch.length;
      options.onProgress?.({ done, total: pending.length, batches: batches.length });
    }
  });

  if (batches.length > 0 && failedBatches === batches.length) {
    throw new Error("translation_unavailable");
  }

  return texts.map((text) => results.get(text) ?? text);
}
