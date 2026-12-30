import { assertEquals, assertIncludes } from "./assert.ts";
import worker from "../worker.ts";

Deno.test("worker: Cloudflare entrypoint answers health and manifest", async () => {
  const health = await worker.fetch(new Request("https://worker.test/healthz"), {});
  assertEquals(health.status, 200);
  assertEquals((await health.json()).ok, true);

  const manifest = await worker.fetch(new Request("https://worker.test/manifest.json"), {});
  assertEquals(manifest.status, 200);
  const body = await manifest.json();
  assertEquals(body.id, "org.rgnldo.autosubs.translator");
  assertEquals(body.logo, "https://worker.test/assets/logo.png");

  const page = await worker.fetch(new Request("https://worker.test/configure"), {
    DEFAULT_ENGINE: "public",
    AUTO_SUBS_API_KEY: "worker-secret-key",
  });
  const html = await page.text();
  assertIncludes(html, "AutoSubs Tradutor");
  assertIncludes(html, "Esta instância já tem uma chave Auto-Subs configurada no servidor");
  assertEquals(html.includes("worker-secret-key"), false);
});
