import { decodeEntities } from "./http.ts";

export interface Cue {
  index: number;
  startMs: number;
  endMs: number;
  text: string;
}

const TIMING_RE =
  /^\s*(?:(\d{1,3}):)?(\d{1,3}):(\d{1,2})([,.])(\d{1,3})\s*-->\s*(?:(\d{1,3}):)?(\d{1,3}):(\d{1,2})([,.])(\d{1,3})(?:\s+.*)?$/;

function msValue(field: string): number {
  return Number.parseInt(field.padEnd(3, "0").slice(0, 3), 10) || 0;
}

function toMs(hours: string | undefined, minutes: string, seconds: string, ms: string): number {
  return ((Number(hours) || 0) * 3600 + (Number(minutes) || 0) * 60 + (Number(seconds) || 0)) *
      1000 +
    msValue(ms);
}

export function parseTimingLine(line: string): { startMs: number; endMs: number } | null {
  const match = TIMING_RE.exec(line);
  if (!match) return null;
  return {
    startMs: toMs(match[1], match[2], match[3], match[5]),
    endMs: toMs(match[6], match[7], match[8], match[10]),
  };
}

/**
 * Parses SRT (and basic WebVTT) into cues. Every timestamp is converted to
 * milliseconds so it can be written back byte-for-byte equivalent in SRT.
 */
export function parseSrt(input: string): Cue[] {
  let body = String(input ?? "").replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  if (!body.trim()) return [];

  // WebVTT: drop the header (and NOTE/STYLE blocks) and let the timing scanner
  // below find the cues. The scanner ignores any text that is not a timing.
  const firstNonEmpty = body.split("\n").find((line) => line.trim() !== "") ?? "";
  const isVtt = /^WEBVTT(?:\s|$)/i.test(firstNonEmpty.trim());
  if (isVtt) {
    const blocks = body.split(/\n{2,}/);
    body = blocks
      .slice(1)
      .filter((block) => !/^\s*(NOTE|STYLE|REGION)(?:\s|$)/i.test(block))
      .join("\n\n");
  }

  const lines = body.split("\n");
  const timings: Array<{ line: number; startMs: number; endMs: number }> = [];
  for (let i = 0; i < lines.length; i++) {
    const parsed = parseTimingLine(lines[i]);
    if (parsed) timings.push({ line: i, ...parsed });
  }

  const cues: Cue[] = [];
  for (let k = 0; k < timings.length; k++) {
    const timing = timings[k];
    const nextLine = k + 1 < timings.length ? timings[k + 1].line : lines.length;

    let start = timing.line + 1;
    let end = nextLine;
    while (start < end && lines[start].trim() === "") start++;
    while (end > start && lines[end - 1].trim() === "") end--;

    // In files without a blank line between cues, the next cue's numeric index
    // sits immediately before its timing line. Do not treat it as dialogue.
    if (k + 1 < timings.length && end > start && /^\d+$/.test(lines[end - 1].trim())) {
      end--;
      while (end > start && lines[end - 1].trim() === "") end--;
    }

    let index = cues.length + 1;
    for (let j = timing.line - 1; j >= 0; j--) {
      const value = lines[j].trim();
      if (value === "") continue;
      if (/^\d+$/.test(value)) index = Number.parseInt(value, 10);
      break;
    }

    cues.push({
      index,
      startMs: timing.startMs,
      endMs: timing.endMs,
      text: lines.slice(start, end).join("\n"),
    });
  }
  return cues;
}

export function formatSrtTime(ms: number): string {
  let value = Math.max(0, Math.round(Number(ms) || 0));
  const hours = Math.floor(value / 3_600_000);
  value -= hours * 3_600_000;
  const minutes = Math.floor(value / 60_000);
  value -= minutes * 60_000;
  const seconds = Math.floor(value / 1000);
  const millis = value - seconds * 1000;
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}:${
    String(seconds).padStart(2, "0")
  },${String(millis).padStart(3, "0")}`;
}

export function buildSrt(cues: Cue[]): string {
  const blocks = cues.map((cue, i) => {
    const text = String(cue.text ?? "")
      .replace(/\r\n?/g, "\n")
      .replace(/\n{2,}/g, "\n")
      .replace(/^\n+|\n+$/g, "");
    const cleanText = text || " ";
    return `${i + 1}\n${formatSrtTime(cue.startMs)} --> ${
      formatSrtTime(cue.endMs)
    }\n${cleanText}\n`;
  });
  return blocks.join("\n").replace(/\n*$/, "\n");
}

/** Removes styling tags/ASS overrides and normalizes whitespace. */
export function cleanCueText(raw: string): string {
  let text = String(raw ?? "").replace(/\r\n?/g, "\n").replace(/\\[Nn]/g, "\n");
  text = text.replace(/<br\s*\/?>/gi, "\n");
  text = text.replace(/<[^>]*>/g, "");
  text = text.replace(/\{[^}]*\}/g, "");
  text = decodeEntities(text);
  const lines = text
    .split("\n")
    .map((line) => line.replace(/[ \t\u00a0]+/g, " ").trim())
    .filter((line) => line !== "");
  return lines.join("\n").trim();
}

export function hasLetters(text: string): boolean {
  return /\p{L}/u.test(String(text ?? ""));
}

/**
 * True for cues that are only sound descriptions or music marks, e.g.
 * "[door creaks]", "(tense music)" or "♪ ♪". Those can be dropped when the
 * viewer does not want hearing-impaired annotations.
 */
export function isSoundDescription(text: string): boolean {
  const cleaned = cleanCueText(text);
  if (!cleaned) return true;
  const remainder = cleaned
    .replace(/\[[^\]]*\]|\([^)]*\)|[♪♫♬♩]/g, "")
    .replace(/[\s\p{P}\p{S}]+/gu, "");
  return remainder === "";
}

const AD_PATTERNS: RegExp[] = [
  /opensubtitles(?:\.org|\.com)?/i,
  /osdb\.link/i,
  /advertise your product/i,
  /watch online movies/i,
  /become (?:a )?vip member/i,
  /remove all ads/i,
  /support us and become/i,
  /subtitles? (?:downloaded|provided|brought) (?:from|by|to you)/i,
  /www\.(?:opensubtitles|osdb|addic7ed|subscene)/i,
  /addic7ed\.com/i,
  /subscene\.com/i,
  /podnapisi\.net/i,
  /best subtitles? site/i,
];

/** Conservative ad-cue detector: only drops cues that clearly promote a site. */
export function isAdCue(text: string): boolean {
  const cleaned = cleanCueText(text);
  if (!cleaned) return false;
  return AD_PATTERNS.some((pattern) => pattern.test(cleaned));
}

export function stripAdCues(cues: Cue[]): Cue[] {
  return cues.filter((cue) => !isAdCue(cue.text));
}

/** Converts parsed cues into the final SRT (renumbered, timestamps untouched). */
export function renderTranslatedSrt(
  cues: Cue[],
  originals: string[],
  translations: string[],
  dual: boolean,
): string {
  const output: Cue[] = [];
  for (let i = 0; i < cues.length; i++) {
    const translated = String(translations[i] ?? "").trim();
    const original = String(originals[i] ?? "").trim();
    const text = dual
      ? (translated ? `${original}\n${translated}` : original)
      : (translated || original);
    if (!text) continue;
    output.push({ index: output.length + 1, startMs: cues[i].startMs, endMs: cues[i].endMs, text });
  }
  return buildSrt(output);
}
