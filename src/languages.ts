/**
 * Supported target languages.
 *
 * The 39 entries mirror the languages Auto-Subs supports (32 interface
 * languages + 7 target-only languages). `stremio` is the ISO 639-2/B code
 * used in the subtitle response (Nuvio maps `pob` to pt-BR), `google` is the
 * target code accepted by the keyless Google Translate endpoint and
 * `autoSubs` is the code3 Auto-Subs uses in its API.
 */
export interface LangDef {
  /** Canonical id used by this addon and in install URLs. */
  id: string;
  /** English name. */
  name: string;
  /** Endonym shown in the picker. */
  native: string;
  /** ISO 639-2/B code sent to Stremio/Nuvio in `subtitles[].lang`. */
  stremio: string;
  /** Target code for Google Translate. */
  google: string;
  /** Auto-Subs code3, or "" when Auto-Subs does not support the language. */
  autoSubs: string;
  flag: string;
  rtl?: boolean;
  aliases?: string[];
}

export const LANGUAGES: readonly LangDef[] = [
  {
    id: "pt-BR",
    name: "Portuguese (Brazil)",
    native: "Português (Brasil)",
    stremio: "pob",
    google: "pt-BR",
    autoSubs: "por",
    flag: "🇧🇷",
    aliases: ["pt", "pt-br", "pt_br", "ptbr", "pb", "pob", "br", "brazilian", "portuguese-br"],
  },
  {
    id: "en",
    name: "English",
    native: "English",
    stremio: "eng",
    google: "en",
    autoSubs: "eng",
    flag: "🇬🇧",
    aliases: ["eng"],
  },
  {
    id: "es",
    name: "Spanish",
    native: "Español",
    stremio: "spa",
    google: "es",
    autoSubs: "spa",
    flag: "🇪🇸",
    aliases: ["spa", "spn", "sp", "esp", "es-419", "es-la", "latino"],
  },
  {
    id: "pt-PT",
    name: "Portuguese (Portugal)",
    native: "Português (Portugal)",
    stremio: "por",
    google: "pt-PT",
    autoSubs: "pot",
    flag: "🇵🇹",
    aliases: ["pt-pt", "pt_pt", "pot", "por", "portugal", "european-portuguese"],
  },
  {
    id: "fr",
    name: "French",
    native: "Français",
    stremio: "fra",
    google: "fr",
    autoSubs: "fre",
    flag: "🇫🇷",
    aliases: ["fra", "fre"],
  },
  {
    id: "de",
    name: "German",
    native: "Deutsch",
    stremio: "deu",
    google: "de",
    autoSubs: "ger",
    flag: "🇩🇪",
    aliases: ["deu", "ger"],
  },
  {
    id: "it",
    name: "Italian",
    native: "Italiano",
    stremio: "ita",
    google: "it",
    autoSubs: "ita",
    flag: "🇮🇹",
    aliases: ["ita"],
  },
  {
    id: "nl",
    name: "Dutch",
    native: "Nederlands",
    stremio: "nld",
    google: "nl",
    autoSubs: "dut",
    flag: "🇳🇱",
    aliases: ["nld", "dut"],
  },
  {
    id: "pl",
    name: "Polish",
    native: "Polski",
    stremio: "pol",
    google: "pl",
    autoSubs: "pol",
    flag: "🇵🇱",
    aliases: ["pol"],
  },
  {
    id: "ru",
    name: "Russian",
    native: "Русский",
    stremio: "rus",
    google: "ru",
    autoSubs: "rus",
    flag: "🇷🇺",
    aliases: ["rus"],
  },
  {
    id: "uk",
    name: "Ukrainian",
    native: "Українська",
    stremio: "ukr",
    google: "uk",
    autoSubs: "ukr",
    flag: "🇺🇦",
    aliases: ["ukr"],
  },
  {
    id: "cs",
    name: "Czech",
    native: "Čeština",
    stremio: "ces",
    google: "cs",
    autoSubs: "cze",
    flag: "🇨🇿",
    aliases: ["ces", "cze"],
  },
  {
    id: "sk",
    name: "Slovak",
    native: "Slovenčina",
    stremio: "slo",
    google: "sk",
    autoSubs: "slo",
    flag: "🇸🇰",
    aliases: ["slo", "slk"],
  },
  {
    id: "hu",
    name: "Hungarian",
    native: "Magyar",
    stremio: "hun",
    google: "hu",
    autoSubs: "hun",
    flag: "🇭🇺",
    aliases: ["hun"],
  },
  {
    id: "ro",
    name: "Romanian",
    native: "Română",
    stremio: "rum",
    google: "ro",
    autoSubs: "rum",
    flag: "🇷🇴",
    aliases: ["rum", "ron"],
  },
  {
    id: "bg",
    name: "Bulgarian",
    native: "Български",
    stremio: "bul",
    google: "bg",
    autoSubs: "bul",
    flag: "🇧🇬",
    aliases: ["bul"],
  },
  {
    id: "hr",
    name: "Croatian",
    native: "Hrvatski",
    stremio: "hrv",
    google: "hr",
    autoSubs: "hrv",
    flag: "🇭🇷",
    aliases: ["hrv"],
  },
  {
    id: "sr",
    name: "Serbian",
    native: "Српски",
    stremio: "srp",
    google: "sr",
    autoSubs: "srp",
    flag: "🇷🇸",
    aliases: ["srp"],
  },
  {
    id: "el",
    name: "Greek",
    native: "Ελληνικά",
    stremio: "ell",
    google: "el",
    autoSubs: "gre",
    flag: "🇬🇷",
    aliases: ["ell", "gre"],
  },
  {
    id: "tr",
    name: "Turkish",
    native: "Türkçe",
    stremio: "tur",
    google: "tr",
    autoSubs: "tur",
    flag: "🇹🇷",
    aliases: ["tur"],
  },
  {
    id: "ar",
    name: "Arabic",
    native: "العربية",
    stremio: "ara",
    google: "ar",
    autoSubs: "ara",
    flag: "🇸🇦",
    rtl: true,
    aliases: ["ara"],
  },
  {
    id: "he",
    name: "Hebrew",
    native: "עברית",
    stremio: "heb",
    google: "he",
    autoSubs: "heb",
    flag: "🇮🇱",
    rtl: true,
    aliases: ["heb", "iw"],
  },
  {
    id: "fa",
    name: "Persian",
    native: "فارسی",
    stremio: "fas",
    google: "fa",
    autoSubs: "per",
    flag: "🇮🇷",
    rtl: true,
    aliases: ["fas", "per"],
  },
  {
    id: "ur",
    name: "Urdu",
    native: "اردو",
    stremio: "urd",
    google: "ur",
    autoSubs: "urd",
    flag: "🇵🇰",
    rtl: true,
    aliases: ["urd"],
  },
  {
    id: "hi",
    name: "Hindi",
    native: "हिन्दी",
    stremio: "hin",
    google: "hi",
    autoSubs: "hin",
    flag: "🇮🇳",
    aliases: ["hin"],
  },
  {
    id: "bn",
    name: "Bengali",
    native: "বাংলা",
    stremio: "ben",
    google: "bn",
    autoSubs: "ben",
    flag: "🇧🇩",
    aliases: ["ben"],
  },
  {
    id: "ta",
    name: "Tamil",
    native: "தமிழ்",
    stremio: "tam",
    google: "ta",
    autoSubs: "tam",
    flag: "🇮🇳",
    aliases: ["tam"],
  },
  {
    id: "id",
    name: "Indonesian",
    native: "Bahasa Indonesia",
    stremio: "ind",
    google: "id",
    autoSubs: "ind",
    flag: "🇮🇩",
    aliases: ["ind", "in"],
  },
  {
    id: "ms",
    name: "Malay",
    native: "Bahasa Melayu",
    stremio: "may",
    google: "ms",
    autoSubs: "may",
    flag: "🇲🇾",
    aliases: ["may", "msa"],
  },
  {
    id: "vi",
    name: "Vietnamese",
    native: "Tiếng Việt",
    stremio: "vie",
    google: "vi",
    autoSubs: "vie",
    flag: "🇻🇳",
    aliases: ["vie"],
  },
  {
    id: "th",
    name: "Thai",
    native: "ไทย",
    stremio: "tha",
    google: "th",
    autoSubs: "tha",
    flag: "🇹🇭",
    aliases: ["tha"],
  },
  {
    id: "ja",
    name: "Japanese",
    native: "日本語",
    stremio: "jpn",
    google: "ja",
    autoSubs: "jpn",
    flag: "🇯🇵",
    aliases: ["jpn"],
  },
  {
    id: "ko",
    name: "Korean",
    native: "한국어",
    stremio: "kor",
    google: "ko",
    autoSubs: "kor",
    flag: "🇰🇷",
    aliases: ["kor"],
  },
  {
    id: "zh",
    name: "Chinese",
    native: "中文",
    stremio: "chi",
    google: "zh-CN",
    autoSubs: "chi",
    flag: "🇨🇳",
    aliases: ["chi", "zho", "zh-cn", "zh_cn", "zhs", "cmn", "mandarin"],
  },
  {
    id: "sv",
    name: "Swedish",
    native: "Svenska",
    stremio: "swe",
    google: "sv",
    autoSubs: "swe",
    flag: "🇸🇪",
    aliases: ["swe"],
  },
  {
    id: "no",
    name: "Norwegian",
    native: "Norsk",
    stremio: "nor",
    google: "no",
    autoSubs: "nor",
    flag: "🇳🇴",
    aliases: ["nor", "nb", "nn"],
  },
  {
    id: "da",
    name: "Danish",
    native: "Dansk",
    stremio: "dan",
    google: "da",
    autoSubs: "dan",
    flag: "🇩🇰",
    aliases: ["dan"],
  },
  {
    id: "fi",
    name: "Finnish",
    native: "Suomi",
    stremio: "fin",
    google: "fi",
    autoSubs: "fin",
    flag: "🇫🇮",
    aliases: ["fin"],
  },
  {
    id: "sq",
    name: "Albanian",
    native: "Shqip",
    stremio: "alb",
    google: "sq",
    autoSubs: "alb",
    flag: "🇦🇱",
    aliases: ["alb", "sqi"],
  },
];

export const DEFAULT_TARGET_LANG = "pt-BR";

const BY_ID = new Map<string, LangDef>();
const BY_ALIAS = new Map<string, LangDef>();

for (const lang of LANGUAGES) {
  BY_ID.set(lang.id.toLowerCase(), lang);
  BY_ALIAS.set(lang.id.toLowerCase(), lang);
  for (const alias of lang.aliases ?? []) BY_ALIAS.set(alias.toLowerCase(), lang);
  BY_ALIAS.set(lang.native.toLowerCase(), lang);
  BY_ALIAS.set(lang.name.toLowerCase(), lang);
}

function lookup(value: unknown): LangDef | undefined {
  if (typeof value !== "string") return undefined;
  const key = value.trim().toLowerCase().replace(/\s+/g, " ");
  if (!key) return undefined;
  return BY_ID.get(key) ?? BY_ALIAS.get(key) ?? BY_ALIAS.get(key.replace(/_/g, "-"));
}

/** Finds a language by canonical id, alias or display name. */
export function findLang(value: unknown): LangDef | undefined {
  return lookup(value);
}

/** Finds a language, falling back to Brazilian Portuguese. */
export function langOr(value: unknown, fallback: string = DEFAULT_TARGET_LANG): LangDef {
  return lookup(value) ?? lookup(fallback) ?? LANGUAGES[0];
}

/** Normalizes any accepted language spelling to the canonical id. */
export function normalizeLang(value: unknown, fallback: string = DEFAULT_TARGET_LANG): string {
  return langOr(value, fallback).id;
}

/**
 * Auto-Subs code3 → language. Auto-Subs uses `por` for Brazilian Portuguese
 * and `pot` for European Portuguese (unlike OpenSubtitles, where `por` is
 * European Portuguese and `pob` is Brazilian).
 */
export function fromAutoSubsCode(code: unknown): LangDef | undefined {
  if (typeof code !== "string") return undefined;
  const key = code.trim().toLowerCase();
  if (key === "por") return findLang("pt-BR");
  if (key === "pot") return findLang("pt-PT");
  const direct = lookup(key);
  if (direct?.autoSubs === key) return direct;
  return LANGUAGES.find((lang) => lang.autoSubs === key);
}

/**
 * OpenSubtitles / Stremio code → language. Here `pob` is Brazilian
 * Portuguese and `por` is European Portuguese.
 */
export function fromStremioCode(code: unknown): LangDef | undefined {
  const direct = lookup(code);
  if (direct && direct.stremio === String(code).trim().toLowerCase()) return direct;
  const key = String(code ?? "").trim().toLowerCase();
  if (key === "pob" || key === "pb") return findLang("pt-BR");
  if (key === "por") return findLang("pt-PT");
  return LANGUAGES.find((lang) => lang.stremio === key);
}

/** Maps an OpenSubtitles/Stremio language code to a Google source code. */
export function stremioCodeToGoogle(code: unknown): string {
  const lang = fromStremioCode(code) ?? lookup(code);
  return lang?.google ?? "auto";
}

/** Auto-Subs code3 for a canonical language id ("" when unsupported). */
export function autoSubsCode(langId: unknown): string {
  return langOr(langId).autoSubs;
}

/** Human label used in the picker and descriptions. */
export function langLabel(langId: unknown): string {
  return langOr(langId).native;
}

/** Convenience map for tests and for `getLang`. */
export function getLang(langId: unknown): LangDef {
  return langOr(langId);
}
