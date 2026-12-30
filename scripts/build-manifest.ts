/**
 * Regenerates the GitHub-hosted root manifest.json from config.json.
 *
 *   deno task manifest
 *
 * The runtime builds the same manifest dynamically; tests/static.test.ts
 * verifies that the committed file stays in sync.
 */
import { buildManifest } from "../src/app.ts";
import { defaultConfig } from "../src/config.ts";

const PAGES_BASE = "https://rgnldo.github.io/autosubs-addon";

const manifest = buildManifest(defaultConfig({}), PAGES_BASE, {});
await Deno.writeTextFile("manifest.json", `${JSON.stringify(manifest, null, 2)}\n`);
console.log(`manifest.json atualizado (${manifest.id} v${manifest.version})`);
