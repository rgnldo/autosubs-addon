import { assert, assertEquals, assertRejects } from "./assert.ts";
import {
  AutoSubsError,
  downloadAutoSubsSubtitle,
  resolveAutoSubsLanguage,
} from "../src/autosubs.ts";

Deno.test("autosubs: language resolution follows Auto-Subs code3 conventions", () => {
  assertEquals(resolveAutoSubsLanguage({ code3: "por" }, undefined, "en").id, "pt-BR");
  assertEquals(resolveAutoSubsLanguage({ code3: "pot" }, undefined, "en").id, "pt-PT");
  assertEquals(
    resolveAutoSubsLanguage(null, { id: "tt1.S01E01.pot.d~release", name: "x" }, "en").id,
    "pt-PT",
  );
  assertEquals(
    resolveAutoSubsLanguage(null, { id: "tt1.por.d~release", name: "x" }, "en").id,
    "pt-BR",
  );
  assertEquals(resolveAutoSubsLanguage(null, { id: "x", lang: "Spanish" }, "en").id, "es");
  assertEquals(resolveAutoSubsLanguage(null, { id: "x", lang: "eng" }, "pt-BR").id, "en");
  assertEquals(resolveAutoSubsLanguage(null, undefined, "pt-BR").id, "pt-BR");
});

Deno.test("autosubs: download loop retries while pending and returns the SRT", async () => {
  let calls = 0;
  const mockFetch = async () => {
    await Promise.resolve();
    calls++;
    if (calls < 3) {
      return new Response(JSON.stringify({ state: "translating", message: "Em andamento" }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }
    return new Response("  \n1\n00:00:01,000 --> 00:00:02,000\nOlá\n", {
      status: 200,
      headers: { "content-type": "application/x-subrip" },
    });
  };
  const srt = await downloadAutoSubsSubtitle("key-1", "item-1", {
    AUTO_SUBS_WAIT_MS: "2000",
    AUTO_SUBS_POLL_MS: "10",
  }, mockFetch as unknown as typeof fetch);
  assertEquals(srt, "1\n00:00:01,000 --> 00:00:02,000\nOlá\n");
  assertEquals(calls, 3);
});

Deno.test("autosubs: download loop times out with still_translating after the wait budget", async () => {
  let calls = 0;
  const mockFetch = async () => {
    await Promise.resolve();
    calls++;
    return new Response(JSON.stringify({ state: "translating", message: "Em andamento" }), {
      status: 202,
      headers: { "content-type": "application/json" },
    });
  };
  const err = await assertRejects(
    () =>
      downloadAutoSubsSubtitle("key-2", "item-2", {
        AUTO_SUBS_WAIT_MS: "130",
        AUTO_SUBS_POLL_MS: "20",
      }, mockFetch as unknown as typeof fetch),
    /andamento/,
  );
  assert(err instanceof AutoSubsError, "expected AutoSubsError");
  assertEquals(err.code, "still_translating");
  assertEquals(err.status, 504);
  assert(calls >= 2, "should poll more than once");
});

Deno.test("autosubs: download loop maps API errors and redacts the key", async () => {
  const mockFetch = async () => {
    await Promise.resolve();
    return new Response(
      JSON.stringify({ ok: false, error: "rate_limited", message: "Slow down key-3" }),
      {
        status: 429,
        headers: { "content-type": "application/json" },
      },
    );
  };
  const err = await assertRejects(
    () =>
      downloadAutoSubsSubtitle("key-3", "item-3", {
        AUTO_SUBS_WAIT_MS: "500",
        AUTO_SUBS_POLL_MS: "10",
      }, mockFetch as unknown as typeof fetch),
  );
  assert(err instanceof AutoSubsError, "expected AutoSubsError");
  assertEquals(err.code, "rate_limited");
  assertEquals(err.status, 429);
  assert(!err.message.includes("key-3"), "key must be redacted from error messages");
});
