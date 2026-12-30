import { assert, assertEquals, assertIncludes, assertNotIncludes } from "./assert.ts";
import { handleRequest } from "../src/app.ts";
import { AddonConfig, encodeConfig, Env, sanitizeConfig } from "../src/config.ts";
import { signToken } from "../src/token.ts";

const BASE = "https://addon.test";
const SRC_A = "https://subs5.strem.io/en/download/a.srt";
const SRC_B = "https://subs5.strem.io/en/download/b.srt";
const SRC_SERIES = "https://subs5.strem.io/en/download/series.srt";

const ENV: Env = {
  TOKEN_SECRET: "app-test-secret",
  DEFAULT_HEARING: "false",
  AUTO_SUBS_WAIT_MS: "4000",
  AUTO_SUBS_POLL_MS: "10",
};

const SRT_A = [
  "1",
  "00:00:01,000 --> 00:00:02,500",
  "Hello world",
  "",
  "2",
  "00:00:03,000 --> 00:00:04,000",
  "[door creaks]",
  "",
  "3",
  "00:00:05,000 --> 00:00:06,000",
  "How are you?",
  "",
  "4",
  "00:00:07,000 --> 00:00:08,000",
  "Visit www.opensubtitles.org",
  "",
].join("\n");
const SRT_B = "1\n00:00:10,000 --> 00:00:11,000\nGood morning\n";
const SRT_SERIES = "1\n00:00:01,000 --> 00:00:02,000\nWelcome back\n";
const SRT_AUTOSUBS = [
  "1",
  "00:00:01,000 --> 00:00:02,500",
  "Olá, mundo (Auto-Subs)",
  "",
  "2",
  "00:00:03,000 --> 00:00:04,000",
  "Como você está? (Auto-Subs)",
  "",
].join("\n");

function urlOf(input: string | URL | Request): URL {
  if (typeof input === "string") return new URL(input);
  if (input instanceof URL) return input;
  return new URL(input.url);
}

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8" },
  });
}

interface MockState {
  calls: Array<{ url: URL; method: string }>;
  sourceCounts: Record<string, number>;
  googleCalls: number;
  downloadCounts: Record<string, number>;
}

function createMock() {
  const state: MockState = { calls: [], sourceCounts: {}, googleCalls: 0, downloadCounts: {} };

  const fetchImpl = async (
    input: string | URL | Request,
    init?: RequestInit,
  ): Promise<Response> => {
    await Promise.resolve();
    const url = urlOf(input);
    const method = (init?.method ?? "GET").toUpperCase();
    state.calls.push({ url, method });
    const host = url.hostname;
    const path = decodeURIComponent(url.pathname);

    if (host === "opensubtitles-v3.strem.io") {
      if (path === "/subtitles/movie/tt0111161.json") {
        return json({
          subtitles: [
            {
              id: "a",
              url: SRC_A,
              lang: "eng",
              subtitleFileName: "The.Movie.2024.1080p.BluRay.x264-GROUP.srt",
              movieReleaseName: "The.Movie.2024.1080p.BluRay.x264-GROUP",
            },
            {
              id: "a-dup",
              url: SRC_A,
              lang: "eng",
              subtitleFileName: "The.Movie.2024.1080p.BluRay.x264-GROUP.srt",
              movieReleaseName: "The.Movie.2024.1080p.BluRay.x264-GROUP",
            },
            {
              id: "b",
              url: SRC_B,
              lang: "eng",
              subtitleFileName: "The.Movie.2024.720p.WEB-DL.srt",
              movieReleaseName: "The.Movie.2024.720p.WEB-DL",
            },
            {
              id: "c",
              url: "https://subs5.strem.io/es/download/c.srt",
              lang: "spa",
              subtitleFileName: "The.Movie.2024.Spanish.srt",
              movieReleaseName: "The.Movie.2024.Spanish",
            },
          ],
        });
      }
      if (path === "/subtitles/series/tt0903747:1:1.json") {
        return json({
          subtitles: [
            {
              id: "s1",
              url: SRC_SERIES,
              lang: "eng",
              subtitleFileName: "Breaking.Bad.S01E01.1080p.BluRay.srt",
              movieReleaseName: "Breaking.Bad.S01E01.1080p.BluRay",
            },
          ],
        });
      }
      return json({ subtitles: [] });
    }

    if (host === "subs5.strem.io") {
      state.sourceCounts[path] = (state.sourceCounts[path] ?? 0) + 1;
      if (path.endsWith("/a.srt")) return new Response(SRT_A, { status: 200 });
      if (path.endsWith("/b.srt")) return new Response(SRT_B, { status: 200 });
      if (path.endsWith("/series.srt")) return new Response(SRT_SERIES, { status: 200 });
      return new Response("not found", { status: 404 });
    }

    if (host === "clients5.google.com" || host === "translate.googleapis.com") {
      state.googleCalls++;
      if (path === "/translate_a/t") {
        const dictionary: Record<string, string> = {
          "Hello world": "Olá, mundo",
          "How are you?": "Como você está?",
          "[door creaks]": "[porta range]",
          "Good morning": "Bom dia",
          "Welcome back": "Bem-vindo de volta",
        };
        const qs = url.searchParams.getAll("q");
        return json(qs.map((q) => dictionary[q] ?? q));
      }
      return new Response("not found", { status: 404 });
    }

    if (host === "kodi.auto-subs.com") {
      const key = url.searchParams.get("key") ?? "";
      if (key !== "valid-key" && key !== "env-key") {
        return json({ ok: false, error: "invalid_key" }, 403);
      }
      if (path === "/kodi/v1/me") {
        return json({
          ok: true,
          plan: key === "env-key" ? "binge" : "solo",
          language: { code: "pt-BR", code3: "por", name: "Portuguese (Brazil)" },
        });
      }
      if (path === "/kodi/v1/search") {
        const imdb = url.searchParams.get("imdb");
        const season = url.searchParams.get("season");
        const episode = url.searchParams.get("episode");
        if (imdb === "tt0111161") {
          return json({
            ok: true,
            subtitles: [{
              id: "tt0111161.por.d~The.Movie.2024",
              name: "Auto-Subs · The Movie",
              state: "not_cached",
              sync: true,
              match: true,
            }],
          });
        }
        if (imdb === "tt0903747" && season === "1" && episode === "1") {
          return json({
            ok: true,
            subtitles: [{
              id: "tt0903747.S01E01.por.d~Breaking.Bad",
              name: "Auto-Subs · Breaking Bad S01E01",
              state: "not_cached",
              sync: true,
              match: true,
            }],
          });
        }
        return json({ ok: true, subtitles: [] });
      }
      if (path === "/kodi/v1/download") {
        const id = url.searchParams.get("id") ?? "";
        state.downloadCounts[id] = (state.downloadCounts[id] ?? 0) + 1;
        if (state.downloadCounts[id] === 1) {
          // First call: the API is still translating and answers with a notice.
          return json({ state: "translating", message: "Traduzindo..." });
        }
        // Later calls: SRT, preceded by the keep-alive spaces the real API sends.
        return new Response(`   \n${SRT_AUTOSUBS}`, {
          status: 200,
          headers: { "content-type": "application/x-subrip; charset=utf-8" },
        });
      }
    }

    return json({ error: "unexpected_url", url: url.toString(), method }, 500);
  };

  return { state, fetchImpl: fetchImpl as unknown as typeof fetch };
}

function segment(overrides: Partial<AddonConfig> = {}, env: Env = ENV): string {
  const config = sanitizeConfig({
    v: 1,
    engine: "public",
    lang: "pt-BR",
    key: "",
    dual: false,
    hearing: false,
    max: 2,
    ...overrides,
  }, env);
  return encodeConfig(config);
}

async function call(
  path: string,
  mock: ReturnType<typeof createMock>,
  options: { env?: Env; init?: RequestInit } = {},
): Promise<Response> {
  return await handleRequest(
    new Request(`${BASE}${path}`, options.init),
    options.env ?? ENV,
    { fetchImpl: mock.fetchImpl },
  );
}

Deno.test("app: health, configure page, assets and default manifest", async () => {
  const mock = createMock();

  const health = await call("/healthz", mock);
  assertEquals(health.status, 200);
  const healthBody = await health.json();
  assertEquals(healthBody.ok, true);
  assertEquals(healthBody.version, "1.0.0");
  assertEquals(healthBody.defaultLang, "pt-BR");
  assertEquals(healthBody.hasServerKey, false);

  const page = await call("/", mock);
  assertEquals(page.status, 200);
  assertIncludes(page.headers.get("content-type") ?? "", "text/html");
  const html = await page.text();
  assertIncludes(html, "AutoSubs Tradutor");
  assertIncludes(html, "Público grátis");
  assertIncludes(html, "org.rgnldo.autosubs.translator");
  assertIncludes(html, '<option value="pt-BR" selected>');
  assertIncludes(html, "https://github.com/rgnldo/autosubs-addon");
  const configure = await call("/configure", mock);
  assertEquals(configure.status, 200);

  const png = await call("/assets/logo.png", mock);
  assertEquals(png.status, 200);
  assertEquals(png.headers.get("content-type"), "image/png");
  const bytes = new Uint8Array(await png.arrayBuffer());
  assertEquals(Array.from(bytes.slice(0, 4)), [137, 80, 78, 71]);
  const svg = await call("/assets/logo.svg", mock);
  assertIncludes(await svg.text(), "<svg");

  const manifestRes = await call("/manifest.json", mock);
  assertEquals(manifestRes.status, 200);
  const manifest = await manifestRes.json();
  assertEquals(manifest.id, "org.rgnldo.autosubs.translator");
  assertEquals(manifest.name, "AutoSubs Tradutor");
  assertEquals(manifest.resources, ["subtitles"]);
  assertEquals(manifest.types, ["movie", "series"]);
  assertEquals(manifest.idPrefixes, ["tt"]);
  assertEquals(manifest.logo, `${BASE}/assets/logo.png`);
  assertEquals(manifest.behaviorHints, { configurable: true, configurationRequired: false });
  assertIncludes(manifest.description, "Português (Brasil)");
  assertIncludes(manifest.description, "Tradução pública gratuita");
});

Deno.test("app: configured manifest, raw JSON config and invalid config", async () => {
  const mock = createMock();
  const seg = segment({ engine: "public", dual: true });
  const res = await call(`/${seg}/manifest.json`, mock);
  assertEquals(res.status, 200);
  const manifest = await res.json();
  assertEquals(manifest.id, "org.rgnldo.autosubs.translator");
  assertIncludes(manifest.description, "OpenSubtitles v3 + Google Translate");
  assertIncludes(manifest.description, "Português (Brasil)");

  const rawJson = encodeURIComponent(JSON.stringify({ engine: "public", lang: "en", dual: false }));
  const rawRes = await call(`/${rawJson}/manifest.json`, mock);
  assertEquals(rawRes.status, 200);
  assertIncludes((await rawRes.json()).description, "para English.");

  for (const bad of ["not-valid-config!!", "WzFd", "bnVsbA"]) {
    const invalid = await call(`/${bad}/manifest.json`, mock);
    assertEquals(invalid.status, 400);
    const body = await invalid.json();
    assert(typeof body.error === "string" && body.error.length > 0, "error code expected");
  }
});

Deno.test("app: public engine lists translated tracks and translates on SRT fetch", async () => {
  const mock = createMock();
  const seg = segment({ engine: "public", max: 2, hearing: false, dual: false });
  const listRes = await call(`/${seg}/subtitles/movie/tt0111161.json`, mock);
  assertEquals(listRes.status, 200);
  assertEquals(listRes.headers.get("access-control-allow-origin"), "*");
  const list = await listRes.json();
  assertEquals(list.subtitles.length, 2);

  const first = list.subtitles[0];
  const second = list.subtitles[1];
  assertEquals(first.lang, "pob");
  assertEquals(first.id, "public:0:a");
  assertEquals(second.id, "public:1:b");
  assertIncludes(first.label, "AutoSubs IA");
  assertIncludes(first.label, "The.Movie.2024.1080p.BluRay.x264-GROUP");
  assert(first.url.startsWith(`${BASE}/srt/`), "SRT URL should be token based");
  assert(first.url.endsWith(".srt"), "SRT URL should end with .srt");
  assertNotIncludes(first.url, "key");
  assertNotIncludes(JSON.stringify(list), "subs5.strem.io");
  assertEquals(second.url.startsWith(`${BASE}/srt/`), true);
  assertEquals(new Set([first.id, second.id]).size, 2);

  const srtRes = await call(new URL(first.url).pathname, mock);
  assertEquals(srtRes.status, 200);
  assertIncludes(srtRes.headers.get("content-type") ?? "", "application/x-subrip");
  const srt = await srtRes.text();
  // Cue 1 translated, cue 2 (sound only) dropped, cue 3 translated, cue 4 (ad) dropped.
  assertIncludes(srt, "1\n00:00:01,000 --> 00:00:02,500\nOlá, mundo\n");
  assertIncludes(srt, "2\n00:00:05,000 --> 00:00:06,000\nComo você está?\n");
  assertEquals((srt.match(/-->/g) ?? []).length, 2);
  assertNotIncludes(srt, "Hello world");
  assertNotIncludes(srt, "[porta range]");
  assertNotIncludes(srt, "opensubtitles");
  assertEquals(mock.state.sourceCounts["/en/download/a.srt"], 1);
  assertEquals(mock.state.googleCalls, 1);
  const translatedQs = mock.state.calls
    .filter((entry) => entry.url.hostname === "clients5.google.com")
    .flatMap((entry) => entry.url.searchParams.getAll("q"));
  assertEquals(translatedQs, ["Hello world", "How are you?"]);

  // Second request hits the in-memory cache (no extra source or translate call).
  const cachedRes = await call(new URL(first.url).pathname, mock);
  assertEquals(cachedRes.status, 200);
  assertEquals(await cachedRes.text(), srt);
  assertEquals(mock.state.sourceCounts["/en/download/a.srt"], 1);
  assertEquals(mock.state.googleCalls, 1);

  // Tampered token is rejected.
  const token = new URL(first.url).pathname.split("/").pop()!.replace(/\.srt$/, "");
  const flipped = token.slice(0, -1) + (token.endsWith("A") ? "B" : "A");
  const badRes = await call(`/srt/${flipped}.srt`, mock);
  assertEquals(badRes.status, 400);
});

Deno.test("app: public dual mode keeps original + translation and sound cues", async () => {
  const mock = createMock();
  const seg = segment({ engine: "public", max: 1, hearing: true, dual: true });
  const list = await (await call(`/${seg}/subtitles/movie/tt0111161.json`, mock)).json();
  assertEquals(list.subtitles.length, 1);
  assertIncludes(list.subtitles[0].label, "AutoSubs IA (dual)");
  const srt = await (await call(new URL(list.subtitles[0].url).pathname, mock)).text();
  assertIncludes(srt, "1\n00:00:01,000 --> 00:00:02,500\nHello world\nOlá, mundo\n");
  assertIncludes(srt, "2\n00:00:03,000 --> 00:00:04,000\n[door creaks]\n[porta range]\n");
  assertIncludes(srt, "3\n00:00:05,000 --> 00:00:06,000\nHow are you?\nComo você está?\n");
  assertEquals((srt.match(/-->/g) ?? []).length, 3);
});

Deno.test("app: path extras, series ids and encoded characters are handled", async () => {
  const mock = createMock();
  const seg = segment({ engine: "public", max: 1 });
  const extraPath =
    `/${seg}/subtitles/series/tt0903747:1:1/videoHash=abc123&filename=Breaking.Bad.S01E01.1080p.mkv.json`;
  const res = await call(extraPath, mock);
  assertEquals(res.status, 200);
  const list = await res.json();
  assertEquals(list.subtitles.length, 1);
  assertIncludes(list.subtitles[0].label, "Breaking.Bad.S01E01.1080p.BluRay");
  const searchCall = mock.state.calls.find((entry) =>
    entry.url.hostname === "opensubtitles-v3.strem.io"
  );
  assert(searchCall, "OpenSubtitles search should have been called");
  assertEquals(decodeURIComponent(searchCall.url.pathname), "/subtitles/series/tt0903747:1:1.json");
  assertEquals(searchCall.url.searchParams.get("videoHash"), "abc123");
  assertEquals(searchCall.url.searchParams.get("filename"), "Breaking.Bad.S01E01.1080p.mkv");

  // Encoded ampersand inside filename must survive as part of the value.
  const ampPath = `/${seg}/subtitles/movie/tt0111161/filename=A%26B.mkv.json`;
  const ampRes = await call(ampPath, mock);
  assertEquals(ampRes.status, 200);
  const lastSearch = mock.state.calls.filter((entry) =>
    entry.url.hostname === "opensubtitles-v3.strem.io"
  ).at(-1);
  assertEquals(lastSearch?.url.searchParams.get("filename"), "A&B.mkv");
});

Deno.test("app: Auto-Subs engine returns official track and proxies download", async () => {
  const mock = createMock();
  const seg = segment({ engine: "autosubs", key: "valid-key", lang: "pt-BR" });
  const listRes = await call(`/${seg}/subtitles/series/tt0903747:1:1.json`, mock);
  assertEquals(listRes.status, 200);
  const list = await listRes.json();
  assertEquals(list.subtitles.length, 1);
  const track = list.subtitles[0];
  assertEquals(track.lang, "pob");
  assertEquals(track.id, "autosubs:tt0903747.S01E01.por.d~Breaking.Bad");
  assertIncludes(track.label, "Auto-Subs");
  assert(track.url.startsWith(`${BASE}/${seg}/autosubs/`), "proxy URL expected");
  assert(track.url.endsWith(".srt"), "proxy URL should end with .srt");
  assertNotIncludes(track.url, "valid-key");

  const searchCall = mock.state.calls.find((entry) => entry.url.pathname === "/kodi/v1/search");
  assert(searchCall, "Auto-Subs search should have been called");
  assertEquals(searchCall.url.searchParams.get("key"), "valid-key");
  assertEquals(searchCall.url.searchParams.get("imdb"), "tt0903747");
  assertEquals(searchCall.url.searchParams.get("season"), "1");
  assertEquals(searchCall.url.searchParams.get("episode"), "1");
  assertEquals(searchCall.url.searchParams.get("langs"), "por");

  const srtRes = await call(new URL(track.url).pathname, mock);
  assertEquals(srtRes.status, 200);
  const srt = await srtRes.text();
  assertEquals(srt, SRT_AUTOSUBS);
  assertEquals(mock.state.downloadCounts["tt0903747.S01E01.por.d~Breaking.Bad"], 2);

  // Cached afterwards.
  const cached = await call(new URL(track.url).pathname, mock);
  assertEquals(cached.status, 200);
  assertEquals(await cached.text(), srt);
  assertEquals(mock.state.downloadCounts["tt0903747.S01E01.por.d~Breaking.Bad"], 2);
});

Deno.test("app: auto engine falls back to public on invalid key; autosubs-only stays empty", async () => {
  const mock = createMock();
  const autoSeg = segment({ engine: "auto", key: "bad-key", max: 2 });
  const autoRes = await call(`/${autoSeg}/subtitles/movie/tt0111161.json`, mock);
  assertEquals(autoRes.status, 200);
  const autoList = await autoRes.json();
  assertEquals(autoList.subtitles.length, 2);
  assert(
    autoList.subtitles.every((item: { id: string }) => item.id.startsWith("public:")),
    "public fallback expected",
  );

  const mock2 = createMock();
  const strictSeg = segment({ engine: "autosubs", key: "bad-key", max: 2 });
  const strictRes = await call(`/${strictSeg}/subtitles/movie/tt0111161.json`, mock2);
  assertEquals(strictRes.status, 200);
  assertEquals(await strictRes.json(), { subtitles: [] });
  assert(
    mock2.state.calls.every((entry) => entry.url.hostname === "kodi.auto-subs.com"),
    "no public fallback in autosubs mode",
  );
});

Deno.test("app: server-side env key works without appearing in URLs", async () => {
  const env: Env = { ...ENV, AUTO_SUBS_API_KEY: "env-key" };
  const mock = createMock();
  const seg = segment({ engine: "auto", key: "" }, env);
  const listRes = await call(`/${seg}/subtitles/movie/tt0111161.json`, mock, { env });
  assertEquals(listRes.status, 200);
  const list = await listRes.json();
  assertEquals(list.subtitles.length, 1);
  const track = list.subtitles[0];
  assertEquals(track.lang, "pob");
  assert(track.url.startsWith(`${BASE}/${seg}/autosubs/`), "proxy URL expected");
  assertNotIncludes(track.url, "env-key");

  const rootManifest = await (await call("/manifest.json", mock, { env })).json();
  assertNotIncludes(JSON.stringify(rootManifest), "env-key");
  const page = await (await call("/configure", mock, { env })).text();
  assertIncludes(page, "Esta instância já tem uma chave Auto-Subs configurada no servidor");
  assertNotIncludes(page, "env-key");

  const srt = await (await call(new URL(track.url).pathname, mock, { env })).text();
  assertEquals(srt, SRT_AUTOSUBS);
  const downloadCall = mock.state.calls.find((entry) => entry.url.pathname === "/kodi/v1/download");
  assertEquals(downloadCall?.url.searchParams.get("key"), "env-key");
});

Deno.test("app: Auto-Subs invalid key on download maps to 403 and redacts the key", async () => {
  const mock = createMock();
  const seg = segment({ engine: "auto", key: "valid-key" });
  const token = await signToken({ i: "some-item" }, ENV, "autosubs");
  // Simulate a key that became invalid after listing: download endpoint 403s.
  const invalidFetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = urlOf(input);
    if (url.hostname === "kodi.auto-subs.com" && url.pathname === "/kodi/v1/download") {
      return json(
        { ok: false, error: "invalid_key", message: "Invalid key for secret-key-123" },
        403,
      );
    }
    return await mock.fetchImpl(input, init);
  }) as unknown as typeof fetch;
  const res = await handleRequest(
    new Request(`${BASE}/${seg}/autosubs/${token}.srt`),
    ENV,
    { fetchImpl: invalidFetch },
  );
  assertEquals(res.status, 403);
  const body = await res.text();
  assertIncludes(body, "Chave da API Auto-Subs inválida");
  assertNotIncludes(body, "secret-key-123");
  assertNotIncludes(body, "valid-key");
});

Deno.test("app: token for a non-allowlisted host is rejected without fetching", async () => {
  const mock = createMock();
  const token = await signToken(
    {
      u: "https://evil.example/secret.srt",
      s: "en",
      t: "pt-BR",
      d: false,
      h: false,
    },
    ENV,
    "pub",
  );
  const res = await call(`/srt/${token}.srt`, mock);
  assertEquals(res.status, 400);
  assertIncludes(await res.text(), "não permitida");
  assertEquals(mock.state.calls.length, 0);
});

Deno.test("app: test-key endpoint validates keys and never echoes them", async () => {
  const mock = createMock();
  const ok = await call("/api/autosubs/test", mock, {
    init: {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ key: "valid-key" }),
    },
  });
  assertEquals(ok.status, 200);
  const okBody = await ok.json();
  assertEquals(okBody.ok, true);
  assertEquals(okBody.plan, "solo");
  assertEquals(okBody.language.code3, "por");
  assertNotIncludes(JSON.stringify(okBody), "valid-key");

  const bad = await call("/api/autosubs/test", mock, {
    init: {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ key: "wrong-key" }),
    },
  });
  const badBody = await bad.json();
  assertEquals(badBody.ok, false);
  assertEquals(badBody.error, "invalid_key");

  const env: Env = { ...ENV, AUTO_SUBS_API_KEY: "env-key" };
  const server = await call("/api/autosubs/test", mock, {
    env,
    init: {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ useServerKey: true }),
    },
  });
  const serverBody = await server.json();
  assertEquals(serverBody.ok, true);
  assertEquals(serverBody.plan, "binge");

  const missing = await call("/api/autosubs/test", mock, {
    init: { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" },
  });
  assertEquals((await missing.json()).error, "no_key");

  const malformed = await call("/api/autosubs/test", mock, {
    init: { method: "POST", headers: { "Content-Type": "application/json" }, body: "{oops" },
  });
  assertEquals(malformed.status, 400);
});

Deno.test("app: method handling, invalid ids, missing suffix and CORS preflight", async () => {
  const mock = createMock();
  const preflight = await call("/manifest.json", mock, { init: { method: "OPTIONS" } });
  assertEquals(preflight.status, 204);
  assertEquals(preflight.headers.get("access-control-allow-origin"), "*");

  const post = await call("/manifest.json", mock, { init: { method: "POST", body: "{}" } });
  assertEquals(post.status, 405);

  const seg = segment({ engine: "public" });
  const invalidId = await call(`/${seg}/subtitles/movie/not-an-imdb-id.json`, mock);
  assertEquals(invalidId.status, 200);
  assertEquals(await invalidId.json(), { subtitles: [] });

  const badType = await call(`/${seg}/subtitles/anime/tt0111161.json`, mock);
  assertEquals(await badType.json(), { subtitles: [] });

  const noSuffix = await call(`/${seg}/subtitles/movie/tt0111161`, mock);
  assertEquals(noSuffix.status, 400);

  const notFound = await call("/does-not-exist", mock);
  assertEquals(notFound.status, 404);

  const seriesWithoutEpisode = await call(`/${seg}/subtitles/series/tt0903747.json`, mock);
  assertEquals(await seriesWithoutEpisode.json(), { subtitles: [] });
  assertEquals(mock.state.calls.length, 0);
});
