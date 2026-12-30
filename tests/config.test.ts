import { assert, assertEquals, assertThrows } from "./assert.ts";
import {
  ConfigError,
  decodeConfig,
  defaultConfig,
  encodeConfig,
  sanitizeConfig,
} from "../src/config.ts";
import {
  autoSubsCode,
  findLang,
  fromAutoSubsCode,
  fromStremioCode,
  LANGUAGES,
  normalizeLang,
  stremioCodeToGoogle,
} from "../src/languages.ts";
import { signToken, verifyToken } from "../src/token.ts";

Deno.test("languages: 39 unique Auto-Subs languages with required mappings", () => {
  assertEquals(LANGUAGES.length, 39);
  assertEquals(new Set(LANGUAGES.map((lang) => lang.id)).size, 39);
  assertEquals(
    new Set(LANGUAGES.filter((lang) => lang.autoSubs).map((lang) => lang.autoSubs)).size,
    39,
  );
  for (const lang of LANGUAGES) {
    assert(lang.stremio && lang.google && lang.autoSubs, `incomplete language ${lang.id}`);
  }
  assertEquals(findLang("pt-br")?.id, "pt-BR");
  assertEquals(findLang("Português (Brasil)")?.id, "pt-BR");
  assertEquals(normalizeLang("xx-unknown", "pt-BR"), "pt-BR");
});

Deno.test("languages: por/pob/pot conventions per provider", () => {
  assertEquals(fromAutoSubsCode("por")?.id, "pt-BR");
  assertEquals(fromAutoSubsCode("pot")?.id, "pt-PT");
  assertEquals(fromAutoSubsCode("eng")?.id, "en");
  assertEquals(fromStremioCode("pob")?.id, "pt-BR");
  assertEquals(fromStremioCode("por")?.id, "pt-PT");
  assertEquals(fromStremioCode("eng")?.id, "en");
  assertEquals(findLang("por")?.id, "pt-PT");
  assertEquals(autoSubsCode("pt-BR"), "por");
  assertEquals(autoSubsCode("pt-PT"), "pot");
  assertEquals(stremioCodeToGoogle("eng"), "en");
  assertEquals(stremioCodeToGoogle("pob"), "pt-BR");
  assertEquals(stremioCodeToGoogle("spa"), "es");
  assertEquals(stremioCodeToGoogle("unknown"), "auto");
});

Deno.test("config: defaults and env overrides", () => {
  const base = defaultConfig({});
  assertEquals(base.lang, "pt-BR");
  assertEquals(base.engine, "auto");
  assertEquals(base.dual, false);
  assertEquals(base.hearing, true);
  assertEquals(base.max, 3);
  assertEquals(base.key, "");

  const custom = defaultConfig({
    DEFAULT_ENGINE: "public",
    DEFAULT_TARGET_LANG: "en",
    DEFAULT_DUAL: "true",
    DEFAULT_HEARING: "false",
    MAX_PUBLIC_TRACKS: "9",
    AUTO_SUBS_API_KEY: "server-secret-key",
  });
  assertEquals(custom.engine, "public");
  assertEquals(custom.lang, "en");
  assertEquals(custom.dual, true);
  assertEquals(custom.hearing, false);
  assertEquals(custom.max, 5);
  // Server key never enters URLs/config payloads.
  assertEquals(custom.key, "");
});

Deno.test("config: encode/decode round-trip and sanitization", () => {
  const env = { TOKEN_SECRET: "x" };
  const raw = {
    v: 1,
    engine: "autosubs",
    lang: "pt-PT",
    key: "  key-123\u0000  ",
    dual: true,
    hearing: false,
    max: 4,
    unknown: "ignored",
  };
  const clean = sanitizeConfig(raw, env);
  assertEquals(clean, {
    v: 1,
    engine: "autosubs",
    lang: "pt-PT",
    key: "key-123",
    dual: true,
    hearing: false,
    max: 4,
  });
  const segment = encodeConfig(clean);
  assert(/^[A-Za-z0-9_-]+$/.test(segment), "segment must be URL-safe base64");
  assertEquals(decodeConfig(segment, env), clean);

  // Clamps and aliases.
  const aliased = sanitizeConfig({
    engine: "nope",
    lang: "eng",
    key: 123,
    dual: "on",
    hearing: "off",
    max: 99,
  }, env);
  assertEquals(aliased.engine, "auto");
  assertEquals(aliased.lang, "en");
  assertEquals(aliased.key, "");
  assertEquals(aliased.dual, true);
  assertEquals(aliased.hearing, false);
  assertEquals(aliased.max, 5);

  // URL-encoded raw JSON is accepted as a convenience for hand-made links.
  const rawJson = encodeURIComponent(JSON.stringify({ engine: "public", lang: "es" }));
  const decoded = decodeConfig(rawJson, env);
  assertEquals(decoded.engine, "public");
  assertEquals(decoded.lang, "es");
});

Deno.test("config: invalid segments throw ConfigError", () => {
  for (const bad of ["", "not base64!!", "WzFd", "bnVsbA", "InZhbGlkIg"]) {
    const err = assertThrows(() => decodeConfig(bad, {}));
    assert(err instanceof ConfigError, `expected ConfigError for ${bad}, got ${err.name}`);
  }
});

Deno.test("token: signs, verifies and rejects tampering or purpose confusion", async () => {
  const env = { TOKEN_SECRET: "unit-test-secret" };
  const token = await signToken(
    { i: "tt123.por", u: "https://example.test/a.srt" },
    env,
    "autosubs",
  );
  assertEquals(token.split(".").length, 2);
  const payload = await verifyToken<{ i: string }>(token, env, "autosubs");
  assertEquals(payload?.i, "tt123.por");
  assertEquals(await verifyToken(token, env, "pub"), null);
  const tampered = token.slice(0, -1) + (token.endsWith("A") ? "B" : "A");
  assertEquals(await verifyToken(tampered, env, "autosubs"), null);
  assertEquals(await verifyToken(token, { TOKEN_SECRET: "other" }, "autosubs"), null);
  assertEquals(await verifyToken("garbage", env, "autosubs"), null);
  assertEquals(await verifyToken("a.b.c", env, "autosubs"), null);
  assertEquals(await verifyToken("!!!.???", env, "autosubs"), null);
  assert(
    (await signToken({ a: 1 }, {})) !== "",
    "default secret still signs (self-hosted convenience)",
  );
});
