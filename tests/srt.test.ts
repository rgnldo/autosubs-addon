import { assert, assertEquals, assertIncludes, assertNotIncludes } from "./assert.ts";
import {
  buildSrt,
  cleanCueText,
  formatSrtTime,
  isAdCue,
  isSoundDescription,
  parseSrt,
  renderTranslatedSrt,
  stripAdCues,
} from "../src/srt.ts";

const SAMPLE = "\uFEFF1\r\n00:00:01,000 --> 00:00:03,500\r\n<i>Hello</i>\r\nworld\r\n\r\n" +
  "2\r\n00:00:04,000 --> 00:00:05,250\r\n{\\an8}[door creaks]\r\n\r\n" +
  "3\r\n00:00:06,000 --> 00:00:07,000\r\nVisit www.opensubtitles.org\r\n";

Deno.test("srt: parses BOM/CRLF, tags and timestamps", () => {
  const cues = parseSrt(SAMPLE);
  assertEquals(cues.length, 3);
  assertEquals(cues[0].index, 1);
  assertEquals(cues[0].startMs, 1000);
  assertEquals(cues[0].endMs, 3500);
  assertEquals(cues[1].startMs, 4000);
  assertEquals(cues[1].endMs, 5250);
  assertEquals(cues[2].startMs, 6000);
  assertEquals(cues[2].endMs, 7000);
  assertEquals(cleanCueText(cues[0].text), "Hello\nworld");
  assertEquals(cleanCueText(cues[1].text), "[door creaks]");
});

Deno.test("srt: sound descriptions and ad cues are detected", () => {
  assert(isSoundDescription("[door creaks]"));
  assert(isSoundDescription("(tense music)"));
  assert(isSoundDescription("♪ ♪"));
  assert(!isSoundDescription("Hello world"));
  assert(!isSoundDescription("[whispering] I love you"));
  assert(isAdCue("Visit www.opensubtitles.org"));
  assert(isAdCue("Subtitles downloaded from Addic7ed.com"));
  assert(!isAdCue("I watched a movie online yesterday."));
  const cues = stripAdCues(parseSrt(SAMPLE));
  assertEquals(cues.length, 2);
});

Deno.test("srt: parses files without blank lines between cues", () => {
  const text =
    "1\n00:00:01,000 --> 00:00:02,000\nFirst line\n2\n00:00:03,000 --> 00:00:04,000\nSecond line\n";
  const cues = parseSrt(text);
  assertEquals(cues.length, 2);
  assertEquals(cues[0].text.trim(), "First line");
  assertEquals(cues[1].text.trim(), "Second line");
});

Deno.test("srt: parses basic WebVTT and drops header/NOTE", () => {
  const vtt = [
    "WEBVTT",
    "",
    "NOTE this is a comment",
    "",
    "cue-1",
    "00:00:01.000 --> 00:00:02.500 align:start position:0%",
    "Hello <b>there</b>",
    "",
    "00:01:02.250 --> 00:01:03.000",
    "Second cue",
    "",
  ].join("\n");
  const cues = parseSrt(vtt);
  assertEquals(cues.length, 2);
  assertEquals(cues[0].startMs, 1000);
  assertEquals(cues[0].endMs, 2500);
  assertEquals(cleanCueText(cues[0].text), "Hello there");
  assertEquals(cues[1].startMs, 62_250);
});

Deno.test("srt: formats timestamps and builds sequential SRT", () => {
  assertEquals(formatSrtTime(0), "00:00:00,000");
  assertEquals(formatSrtTime(3_661_001), "01:01:01,001");
  const out = buildSrt([
    { index: 99, startMs: 3_661_001, endMs: 7_322_002, text: "A\n\nB" },
    { index: 5, startMs: 1000, endMs: 2000, text: "" },
  ]);
  assertEquals(
    out,
    "1\n01:01:01,001 --> 02:02:02,002\nA\nB\n\n2\n00:00:01,000 --> 00:00:02,000\n \n",
  );
});

Deno.test("srt: renders translated single and dual subtitles preserving timing", () => {
  const cues = [
    { index: 1, startMs: 1000, endMs: 2000, text: "Hello" },
    { index: 2, startMs: 2500, endMs: 3000, text: "Bye" },
  ];
  const single = renderTranslatedSrt(cues, ["Hello", "Bye"], ["Olá", "Tchau"], false);
  assertIncludes(single, "00:00:01,000 --> 00:00:02,000\nOlá\n");
  assertIncludes(single, "00:00:02,500 --> 00:00:03,000\nTchau\n");
  assertNotIncludes(single, "Hello");

  const dual = renderTranslatedSrt(cues, ["Hello", "Bye"], ["Olá", "Tchau"], true);
  assertIncludes(dual, "Hello\nOlá");
  assertIncludes(dual, "Bye\nTchau");
  assertEquals((dual.match(/-->/g) ?? []).length, 2);
  assertIncludes(dual, "2\n00:00:02,500 --> 00:00:03,000");
});
