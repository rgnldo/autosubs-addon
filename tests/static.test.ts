import { assertEquals } from "./assert.ts";
import { buildManifest } from "../src/app.ts";
import { defaultConfig } from "../src/config.ts";
import staticManifest from "../manifest.json" with { type: "json" };
import staticConfig from "../config.json" with { type: "json" };

const PAGES_BASE = "https://rgnldo.github.io/autosubs-addon";

Deno.test("github: root manifest.json matches the runtime default manifest", () => {
  assertEquals(staticManifest, buildManifest(defaultConfig({}), PAGES_BASE, {}));
  assertEquals(staticManifest.id, "org.rgnldo.autosubs.translator");
  assertEquals(staticManifest.logo, `${PAGES_BASE}/assets/logo.png`);
  assertEquals(staticManifest.resources, ["subtitles"]);
});

Deno.test("github: root config.json matches the default addon configuration", () => {
  assertEquals(staticConfig, defaultConfig({}));
  assertEquals(staticConfig.engine, "auto");
  assertEquals(staticConfig.lang, "pt-BR");
  assertEquals(staticConfig.key, "");
});
