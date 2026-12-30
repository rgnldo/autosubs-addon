import { assert, assertEquals, assertRejects } from "./assert.ts";
import {
  fetchSourceSubtitle,
  normalizeSourceUrl,
  parseTitleId,
  pickExtra,
  selectCandidates,
  type SourceCandidate,
} from "../src/opensubtitles.ts";

function candidate(over: Partial<SourceCandidate>): SourceCandidate {
  return {
    id: "1",
    url: "https://subs5.strem.io/en/download/1.srt",
    langCode: "eng",
    langId: "en",
    name: "Release.srt",
    release: "Release",
    index: 0,
    ...over,
  };
}

Deno.test("opensubtitles: parses movie and series IMDb ids", () => {
  assertEquals(parseTitleId("movie", "tt0111161"), { imdb: "tt0111161", valid: true });
  assertEquals(parseTitleId("series", "tt0903747:1:2"), {
    imdb: "tt0903747",
    season: "1",
    episode: "2",
    valid: true,
  });
  assertEquals(parseTitleId("series", "tt0903747").valid, false);
  assertEquals(parseTitleId("series", "tt0903747:1").valid, false);
  assertEquals(parseTitleId("movie", "kitsu:123").valid, false);
  assertEquals(parseTitleId("anime", "tt0111161").valid, false);
});

Deno.test("opensubtitles: extra fields are allowlisted and truncated", () => {
  const extra = pickExtra({
    filename: "  Movie.2024.mkv  ",
    videoHash: "abc",
    videoSize: "123",
    evil: "drop-me",
    videoFps: "x".repeat(500),
  });
  assertEquals(Object.keys(extra).sort(), ["filename", "videoFps", "videoHash", "videoSize"]);
  assertEquals(extra.filename, "Movie.2024.mkv");
  assertEquals(extra.videoFps.length, 240);
  assertEquals(pickExtra(undefined), {});
});

Deno.test("opensubtitles: source URLs require https and an allowlisted host", () => {
  assertEquals(
    normalizeSourceUrl("http://subs5.strem.io/en/download/a.srt", {}),
    "https://subs5.strem.io/en/download/a.srt",
  );
  assertEquals(
    normalizeSourceUrl("//subs9.strem.io/en/download/a.srt", {}),
    "https://subs9.strem.io/en/download/a.srt",
  );
  assertEquals(normalizeSourceUrl("https://evil.example/a.srt", {}), null);
  assertEquals(normalizeSourceUrl("https://strem.io.evil.example/a.srt", {}), null);
  assertEquals(normalizeSourceUrl("javascript:alert(1)", {}), null);
  assertEquals(
    normalizeSourceUrl("https://mirror.example/a.srt", { ALLOWED_SOURCE_HOSTS: "mirror.example" }),
    "https://mirror.example/a.srt",
  );
});

Deno.test("opensubtitles: selects English first, dedupes, matches filename and respects max", () => {
  const list = [
    candidate({ id: "es1", langCode: "spa", langId: "es", name: "Spanish.srt", index: 0 }),
    candidate({
      id: "en1",
      name: "Movie.2024.720p.WEB-DL.srt",
      release: "Movie.2024.720p.WEB-DL",
      index: 1,
    }),
    candidate({
      id: "en2",
      name: "Movie.2024.1080p.BluRay.x264-GROUP.srt",
      release: "Movie.2024.1080p.BluRay.x264-GROUP",
      index: 2,
    }),
    candidate({
      id: "en2-dup",
      name: "Movie.2024.1080p.BluRay.x264-GROUP.srt",
      release: "Movie.2024.1080p.BluRay.x264-GROUP",
      index: 3,
    }),
  ];

  const selected = selectCandidates(list, { lang: "pt-BR", max: 2 }, {
    filename: "Movie.2024.1080p.BluRay.x264-GROUP.mkv",
  });
  assertEquals(selected.map((item) => item.id), ["en2", "en1"]);

  const capped = selectCandidates(list, { lang: "pt-BR", max: 1 });
  assertEquals(capped.map((item) => item.id), ["en1"]);

  // Without any English track, non-English candidates are used.
  const noEnglish = selectCandidates([list[0]], { lang: "pt-BR", max: 3 });
  assertEquals(noEnglish.map((item) => item.id), ["es1"]);
});

Deno.test("opensubtitles: download rejects HTML, ZIP and empty files", async () => {
  const makeFetch = (body: string, status = 200) =>
    (async () => {
      await Promise.resolve();
      return new Response(body, { status });
    }) as unknown as typeof fetch;

  await assertRejects(
    () => fetchSourceSubtitle("https://subs5.strem.io/en/download/x.srt", {}, makeFetch("<html>")),
    /HTML/,
  );
  await assertRejects(
    () =>
      fetchSourceSubtitle(
        "https://subs5.strem.io/en/download/x.srt",
        {},
        makeFetch("PK\u0003\u0004"),
      ),
    /ZIP/,
  );
  await assertRejects(
    () =>
      fetchSourceSubtitle(
        "https://subs5.strem.io/en/download/x.srt",
        {},
        makeFetch("no cues here"),
      ),
    /no cues/,
  );
  await assertRejects(
    () =>
      fetchSourceSubtitle(
        "https://evil.example/x.srt",
        {},
        makeFetch("1\n00:00:01,000 --> 00:00:02,000\nHi"),
      ),
    /allowlisted/,
  );

  const ok = await fetchSourceSubtitle(
    "https://subs5.strem.io/en/download/x.srt",
    {},
    makeFetch("1\n00:00:01,000 --> 00:00:02,000\nHi\n"),
  );
  assert(ok.includes("-->"));
});
