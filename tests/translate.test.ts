import { assert, assertEquals, assertRejects } from "./assert.ts";
import {
  makeBatches,
  parseGoogleMultiItem,
  parseGoogleSingle,
  postprocessTranslation,
  translateTexts,
} from "../src/translate.ts";

function urlOf(input: string | URL | Request): URL {
  if (typeof input === "string") return new URL(input);
  if (input instanceof URL) return input;
  return new URL(input.url);
}

const noSleep = async (_ms: number) => {};

Deno.test("translate: parses Google response shapes", () => {
  assertEquals(parseGoogleMultiItem("Olá"), "Olá");
  assertEquals(parseGoogleMultiItem(["Olá", "en"]), "Olá");
  assertEquals(parseGoogleMultiItem([["Olá"], [" mundo"]]), "Olá mundo");
  assertEquals(parseGoogleMultiItem({ trans: "Olá" }), "Olá");
  assertEquals(parseGoogleMultiItem({ translation: "Olá" }), "Olá");
  assertEquals(
    parseGoogleMultiItem({ sentences: [{ trans: "Olá " }, { trans: "mundo" }] }),
    "Olá mundo",
  );
  assertEquals(parseGoogleMultiItem(null), "");
  assertEquals(parseGoogleSingle({ sentences: [{ trans: "Um" }, { trans: " dois" }] }), "Um dois");
  assertEquals(parseGoogleSingle([[["Olá", "Hello"], [" mundo", " world"]]]), "Olá mundo");
  assertEquals(parseGoogleSingle("Olá"), "Olá");
});

Deno.test("translate: batches respect item and encoded-size limits", () => {
  const byItems = makeBatches(["a", "b", "c", "d", "e"], 5000, 2);
  assertEquals(byItems, [["a", "b"], ["c", "d"], ["e"]]);
  const pieces = makeBatches(["aaaa", "bbbb", "cccc"], 24, 10);
  assertEquals(pieces, [["aaaa", "bbbb"], ["cccc"]]);
  assertEquals(makeBatches([], 5000, 35), []);
});

Deno.test("translate: multi-item request, dedupe, order and non-letter text", async () => {
  const calls: URL[] = [];
  const dictionary: Record<string, string> = {
    "Hello there": "Olá pessoal",
    "Goodbye now": "Adeus agora",
  };
  const mockFetch = async (input: string | URL | Request) => {
    await Promise.resolve();
    const url = urlOf(input);
    calls.push(url);
    assertEquals(url.hostname, "clients5.google.com");
    assertEquals(url.searchParams.get("client"), "dict-chrome-ex");
    assertEquals(url.searchParams.get("sl"), "en");
    assertEquals(url.searchParams.get("tl"), "pt-BR");
    const qs = url.searchParams.getAll("q");
    return new Response(JSON.stringify(qs.map((q) => dictionary[q] ?? q)), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  };

  const out = await translateTexts(
    ["Hello there", "Goodbye now", "Hello there", "", "12345"],
    {
      sourceLang: "en",
      targetLang: "pt-BR",
      fetchImpl: mockFetch as unknown as typeof fetch,
      sleepImpl: noSleep,
      concurrency: 1,
    },
  );
  assertEquals(out, ["Olá pessoal", "Adeus agora", "Olá pessoal", "", "12345"]);
  assertEquals(calls.length, 1);
  assertEquals(calls[0].searchParams.getAll("q"), ["Hello there", "Goodbye now"]);
});

Deno.test("translate: handles sl=auto nested responses", async () => {
  const mockFetch = async (input: string | URL | Request) => {
    await Promise.resolve();
    const url = urlOf(input);
    assertEquals(url.searchParams.get("sl"), "auto");
    const qs = url.searchParams.getAll("q");
    return new Response(JSON.stringify(qs.map((q) => [`[${q}]`, "en"])), { status: 200 });
  };
  const out = await translateTexts(["Alpha one", "Beta two"], {
    sourceLang: "auto",
    targetLang: "pt-BR",
    fetchImpl: mockFetch as unknown as typeof fetch,
    sleepImpl: noSleep,
  });
  assertEquals(out, ["[Alpha one]", "[Beta two]"]);
});

Deno.test("translate: falls back to single endpoint when multi fails", async () => {
  let multiCalls = 0;
  let singleCalls = 0;
  const dictionary: Record<string, string> = { "Single one": "Um", "Single two": "Dois" };
  const mockFetch = async (input: string | URL | Request) => {
    await Promise.resolve();
    const url = urlOf(input);
    if (url.pathname === "/translate_a/t") {
      multiCalls++;
      return new Response("unavailable", { status: 503 });
    }
    if (url.pathname === "/translate_a/single") {
      singleCalls++;
      const q = url.searchParams.get("q") ?? "";
      return new Response(JSON.stringify({ sentences: [{ trans: dictionary[q] ?? q }] }), {
        status: 200,
      });
    }
    return new Response("no", { status: 500 });
  };
  const out = await translateTexts(["Single one", "Single two"], {
    sourceLang: "en",
    targetLang: "pt-BR",
    fetchImpl: mockFetch as unknown as typeof fetch,
    sleepImpl: noSleep,
  });
  assertEquals(out, ["Um", "Dois"]);
  assert(multiCalls >= 2, "multi endpoint should have been tried");
  assertEquals(singleCalls, 2);
});

Deno.test("translate: uses MyMemory when Google is completely unavailable", async () => {
  const mockFetch = async (input: string | URL | Request) => {
    await Promise.resolve();
    const url = urlOf(input);
    if (url.hostname === "api.mymemory.translated.net") {
      const q = url.searchParams.get("q") ?? "";
      return new Response(
        JSON.stringify({
          responseData: { translatedText: `MM:${q}` },
          responseStatus: 200,
        }),
        { status: 200 },
      );
    }
    return new Response("down", { status: 503 });
  };
  const out = await translateTexts(["Fallback cue"], {
    sourceLang: "en",
    targetLang: "pt-BR",
    fetchImpl: mockFetch as unknown as typeof fetch,
    sleepImpl: noSleep,
  });
  assertEquals(out, ["MM:Fallback cue"]);
});

Deno.test("translate: throws only when every batch fails", async () => {
  const mockFetch = async () => {
    await Promise.resolve();
    return new Response("down", { status: 503 });
  };
  const originalWarn = console.warn;
  console.warn = () => {};
  try {
    await assertRejects(
      () =>
        translateTexts(["Zzz one", "Zzz two"], {
          sourceLang: "en",
          targetLang: "es",
          fetchImpl: mockFetch as unknown as typeof fetch,
          sleepImpl: noSleep,
        }),
      /translation_unavailable/,
    );
  } finally {
    console.warn = originalWarn;
  }
});

Deno.test("translate: same language and empty input skip network", async () => {
  const mockFetch = async () => {
    await Promise.resolve();
    throw new Error("network should not be called");
  };
  const same = await translateTexts(["Keep me"], {
    sourceLang: "en",
    targetLang: "en",
    fetchImpl: mockFetch as unknown as typeof fetch,
    sleepImpl: noSleep,
  });
  assertEquals(same, ["Keep me"]);
  assertEquals(await translateTexts([], { targetLang: "pt-BR" }), []);
});

Deno.test("translate: postprocessing decodes entities and normalizes whitespace", () => {
  assertEquals(
    postprocessTranslation("  Ol&aacute;  &#39;mundo&#39; &amp; &quot;tudo&quot;  "),
    "Ol&aacute; 'mundo' & \"tudo\"",
  );
  assertEquals(postprocessTranslation("Line 1  \n\n  Line 2\u00a0 ok"), "Line 1\nLine 2 ok");
  assertEquals(postprocessTranslation(null), "");
});
