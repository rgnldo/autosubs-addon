/**
 * Live smoke test: boots the addon on a random local port, asks for a real
 * public track (OpenSubtitles v3) and translates it through the real keyless
 * Google endpoint. Requires internet access.
 *
 *   deno task smoke
 *   deno task smoke tt0903747:1:1 series
 */
import { handleRequest } from "../src/app.ts";
import { encodeConfig, sanitizeConfig } from "../src/config.ts";

const type = (Deno.args[1] ?? "movie") as "movie" | "series";
const videoId = Deno.args[0] ?? "tt0111161";

const env = {
  ...Deno.env.toObject(),
  TOKEN_SECRET: Deno.env.get("TOKEN_SECRET") ?? `smoke-${crypto.randomUUID()}`,
};

let announcePort: (port: number) => void = () => {};
const portPromise = new Promise<number>((resolve) => {
  announcePort = resolve;
});

const server = Deno.serve(
  {
    port: 0,
    hostname: "127.0.0.1",
    onListen: ({ port }) => announcePort(port),
  },
  (request) => handleRequest(request, env),
);

const port = await portPromise;
const base = `http://127.0.0.1:${port}`;

function check(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(`SMOKE FAIL: ${message}`);
}

async function getJson(path: string): Promise<Record<string, unknown>> {
  const response = await fetch(`${base}${path}`);
  check(response.ok, `${path} returned HTTP ${response.status}`);
  return await response.json() as Record<string, unknown>;
}

try {
  console.log(`Addon local em ${base} — testando ${type} ${videoId}\n`);

  const health = await getJson("/healthz");
  check(health.ok === true, "healthz.ok");
  console.log(`healthz: ok · versão ${health.version}`);

  const manifestResponse = await fetch(`${base}/manifest.json`);
  check(manifestResponse.ok, "manifest.json");
  const manifest = await manifestResponse.json();
  check(manifest.resources?.includes("subtitles"), "manifest resources");
  console.log(`manifest: ${manifest.name} v${manifest.version} · ${manifest.id}`);

  const pageResponse = await fetch(`${base}/configure`);
  const page = await pageResponse.text();
  check(pageResponse.ok && page.includes("AutoSubs Tradutor"), "configure page");

  const config = encodeConfig(sanitizeConfig({
    v: 1,
    engine: "public",
    lang: "pt-BR",
    key: "",
    dual: false,
    hearing: false,
    max: 2,
  }, env));

  const listStart = Date.now();
  const list = await getJson(`/${config}/subtitles/${type}/${encodeURIComponent(videoId)}.json`);
  const subtitles = list.subtitles as Array<
    { id: string; url: string; lang: string; label: string }
  >;
  check(Array.isArray(subtitles), "subtitles array");
  check(subtitles.length > 0, "at least one public track (OpenSubtitles v3 returned nothing)");
  check(subtitles[0].lang === "pob", "target language code should be pob");
  console.log(
    `busca: ${subtitles.length} faixa(s) em ${Date.now() - listStart} ms · "${subtitles[0].label}"`,
  );

  const srtStart = Date.now();
  const srtResponse = await fetch(subtitles[0].url);
  check(srtResponse.ok, `SRT URL returned HTTP ${srtResponse.status}`);
  check((srtResponse.headers.get("content-type") ?? "").includes("subrip"), "SRT content-type");
  const srt = await srtResponse.text();
  check(srt.includes("-->"), "translated SRT contains timestamps");
  const cues = srt.split(/\n\s*\n/).filter((block) => block.includes("-->"));
  check(cues.length > 10, `expected many cues, got ${cues.length}`);
  console.log(
    `tradução: ${cues.length} cues em ${Date.now() - srtStart} ms · ${srt.length} bytes\n`,
  );
  console.log(srt.split("\n").slice(0, 20).join("\n"));
  console.log("\nSMOKE OK");
} finally {
  await server.shutdown();
}
