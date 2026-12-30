import { ADDON_VERSION, AddonConfig } from "./config.ts";
import { LANGUAGES } from "./languages.ts";

export interface ConfigurePageOptions {
  defaults: AddonConfig;
  hasServerKey: boolean;
  repoUrl: string;
}

function escapeHtml(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function safeJsonForScript(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}

export function renderConfigurePage(options: ConfigurePageOptions): string {
  const { defaults, hasServerKey, repoUrl } = options;
  const langOptions = LANGUAGES.map((lang) => {
    const selected = lang.id === defaults.lang ? " selected" : "";
    const publicOnly = lang.autoSubs ? "" : ' data-public-only="1"';
    return `<option value="${escapeHtml(lang.id)}"${selected}${publicOnly}>${lang.flag} ${
      escapeHtml(lang.native)
    } — ${escapeHtml(lang.name)}</option>`;
  }).join("\n            ");

  const checked = (engine: string) => defaults.engine === engine ? " checked" : "";
  const boot = safeJsonForScript({
    defaults,
    hasServerKey,
    repoUrl,
    version: ADDON_VERSION,
  });

  return `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>AutoSubs Tradutor — configure seu addon</title>
<meta name="description" content="Configure o AutoSubs Tradutor: legendas traduzidas por IA para Stremio e Nuvio com Auto-Subs ou tradução pública gratuita.">
<meta name="theme-color" content="#070812">
<link rel="icon" type="image/svg+xml" href="/assets/logo.svg">
<link rel="apple-touch-icon" href="/assets/logo.png">
<style>
  :root {
    color-scheme: dark;
    --bg: #070812;
    --bg-2: #0b0c1a;
    --surface: rgba(16, 18, 36, 0.86);
    --surface-2: #15172d;
    --surface-3: #1b1e39;
    --line: #282b4c;
    --line-soft: rgba(255, 255, 255, 0.08);
    --ink: #f3f5ff;
    --soft: #a3a8ca;
    --muted: #747aa3;
    --cyan: #49e0e7;
    --violet: #a276ff;
    --ok: #4ee6a8;
    --warn: #ffb768;
    --danger: #ff7188;
    --grad: linear-gradient(100deg, var(--cyan), #7e9dff 48%, var(--violet));
    --radius: 20px;
    --sans: Inter, "Segoe UI", system-ui, -apple-system, BlinkMacSystemFont, Roboto, "Helvetica Neue", Arial, sans-serif;
    --mono: "IBM Plex Mono", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  }
  * { box-sizing: border-box; }
  html { scroll-behavior: smooth; }
  body {
    margin: 0;
    min-height: 100vh;
    background: var(--bg);
    color: var(--ink);
    font-family: var(--sans);
    font-size: 16px;
    line-height: 1.55;
    -webkit-font-smoothing: antialiased;
    overflow-x: hidden;
  }
  a { color: var(--cyan); text-decoration: none; }
  a:hover { text-decoration: underline; }
  button, input, select, textarea { font: inherit; }
  button { cursor: pointer; }
  .bg-orbs {
    position: fixed;
    inset: 0;
    z-index: -1;
    pointer-events: none;
    background:
      radial-gradient(620px 420px at 8% -5%, rgba(73, 224, 231, 0.18), transparent 65%),
      radial-gradient(760px 520px at 95% 4%, rgba(162, 118, 255, 0.22), transparent 65%),
      radial-gradient(700px 500px at 50% 105%, rgba(73, 224, 231, 0.08), transparent 70%),
      linear-gradient(180deg, #070812 0%, #090a17 55%, #070812 100%);
  }
  .noise {
    position: fixed;
    inset: 0;
    z-index: -1;
    opacity: 0.035;
    pointer-events: none;
    background-image: radial-gradient(#fff 0.5px, transparent 0.6px);
    background-size: 4px 4px;
  }
  .wrap { width: min(1180px, calc(100% - 40px)); margin: 0 auto; }
  .topbar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 20px;
    padding: 24px 0 10px;
  }
  .brand { display: inline-flex; align-items: center; gap: 12px; color: var(--ink); font-weight: 700; letter-spacing: -0.01em; }
  .brand:hover { text-decoration: none; }
  .brand img { width: 40px; height: 40px; border-radius: 11px; box-shadow: 0 10px 30px -12px rgba(162, 118, 255, 0.8); }
  .brand small { display: block; color: var(--muted); font-size: 0.72rem; font-weight: 600; letter-spacing: 0.08em; text-transform: uppercase; }
  .nav { display: flex; align-items: center; gap: 22px; font-size: 0.9rem; }
  .nav a { color: var(--soft); }
  .nav a:hover { color: var(--ink); text-decoration: none; }
  .nav .nav-cta { color: var(--ink); border: 1px solid var(--line); border-radius: 999px; padding: 8px 14px; background: rgba(255, 255, 255, 0.03); }
  .nav .nav-cta:hover { border-color: rgba(73, 224, 231, 0.55); }

  .hero { padding: 68px 0 44px; max-width: 900px; }
  .eyebrow {
    display: inline-flex; align-items: center; gap: 9px;
    padding: 7px 13px; border: 1px solid rgba(73, 224, 231, 0.28); border-radius: 999px;
    background: rgba(73, 224, 231, 0.07); color: #b8f5f7; font-size: 0.8rem; font-weight: 600;
    letter-spacing: 0.02em;
  }
  .eyebrow .pulse { width: 7px; height: 7px; border-radius: 50%; background: var(--ok); box-shadow: 0 0 0 4px rgba(78, 230, 168, 0.16); }
  h1 { margin: 22px 0 18px; font-size: clamp(2.15rem, 5.2vw, 4.05rem); line-height: 1.04; letter-spacing: -0.045em; font-weight: 760; }
  .grad { background: var(--grad); -webkit-background-clip: text; background-clip: text; color: transparent; }
  .lede { margin: 0; max-width: 720px; color: #c2c6e0; font-size: clamp(1rem, 1.5vw, 1.14rem); }
  .chips { display: flex; flex-wrap: wrap; gap: 9px; margin-top: 26px; }
  .chip { display: inline-flex; align-items: center; gap: 7px; padding: 7px 12px; border-radius: 999px; border: 1px solid var(--line-soft); background: rgba(255,255,255,0.035); color: var(--soft); font-size: 0.82rem; }
  .chip b { color: var(--ink); font-weight: 600; }

  .workspace { display: grid; grid-template-columns: minmax(0, 1.08fr) minmax(0, 0.92fr); gap: 24px; align-items: start; margin-top: 16px; }
  .panel {
    background: var(--surface);
    border: 1px solid var(--line);
    border-radius: var(--radius);
    box-shadow: 0 34px 80px -46px rgba(0, 0, 0, 0.85), inset 0 1px 0 rgba(255, 255, 255, 0.04);
    backdrop-filter: blur(14px);
  }
  .form-panel { padding: 8px 28px 12px; }
  .step { padding: 24px 0; border-bottom: 1px solid var(--line-soft); }
  .step:last-child { border-bottom: 0; }
  .step-head { display: flex; align-items: center; gap: 12px; margin-bottom: 14px; }
  .num { display: inline-grid; place-items: center; width: 27px; height: 27px; border-radius: 9px; background: rgba(73, 224, 231, 0.10); border: 1px solid rgba(73, 224, 231, 0.28); color: var(--cyan); font-size: 0.8rem; font-weight: 700; flex: 0 0 auto; }
  .step h2 { margin: 0; font-size: 1.04rem; letter-spacing: -0.01em; font-weight: 680; }
  .step-help { margin: 0 0 13px; color: var(--muted); font-size: 0.86rem; }

  .engine-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px; }
  .engine-card {
    position: relative; display: flex; flex-direction: column; gap: 6px;
    padding: 14px 13px 13px; min-height: 128px;
    border-radius: 15px; border: 1px solid var(--line); background: rgba(255,255,255,0.025);
    cursor: pointer; transition: border-color 0.16s ease, background 0.16s ease, transform 0.16s ease;
  }
  .engine-card:hover { border-color: #3a3e6b; transform: translateY(-1px); }
  .engine-card input { position: absolute; opacity: 0; pointer-events: none; }
  .engine-card .ec-top { display: flex; align-items: center; gap: 8px; }
  .engine-card .ec-icon { display: inline-grid; place-items: center; width: 28px; height: 28px; border-radius: 9px; background: rgba(255,255,255,0.06); font-size: 0.95rem; }
  .engine-card .ec-title { font-weight: 680; font-size: 0.92rem; }
  .engine-card .ec-desc { color: var(--muted); font-size: 0.78rem; line-height: 1.45; }
  .engine-card .ec-tag { align-self: flex-start; font-size: 0.62rem; font-weight: 700; line-height: 1.5; letter-spacing: 0.05em; text-transform: uppercase; color: var(--ok); background: rgba(78, 230, 168, 0.10); border: 1px solid rgba(78, 230, 168, 0.24); border-radius: 999px; padding: 2px 7px; }
  .engine-card .ec-tag-spacer { visibility: hidden; }
  .engine-card.selected { border-color: rgba(73, 224, 231, 0.72); background: linear-gradient(180deg, rgba(73, 224, 231, 0.10), rgba(162, 118, 255, 0.06)); box-shadow: 0 0 0 3px rgba(73, 224, 231, 0.07); }
  .engine-card.selected .ec-icon { background: rgba(73, 224, 231, 0.16); }

  .field-label { display: block; margin: 0 0 6px; color: var(--soft); font-size: 0.8rem; font-weight: 600; letter-spacing: 0.01em; }
  .select-wrap { position: relative; }
  .select-wrap::after { content: "▾"; position: absolute; right: 14px; top: 50%; transform: translateY(-50%); color: var(--muted); pointer-events: none; }
  select, .text-input, textarea {
    width: 100%; color: var(--ink); background: #0c0e1d; border: 1px solid var(--line);
    border-radius: 12px; padding: 12px 13px; outline: none; transition: border-color 0.15s ease, box-shadow 0.15s ease;
  }
  select { appearance: none; padding-right: 38px; cursor: pointer; }
  select:focus, .text-input:focus, textarea:focus { border-color: rgba(73, 224, 231, 0.7); box-shadow: 0 0 0 3px rgba(73, 224, 231, 0.10); }
  .hint { margin: 8px 0 0; color: var(--muted); font-size: 0.8rem; line-height: 1.5; }
  .hint strong { color: var(--soft); font-weight: 600; }
  .hint.warn { color: #e6c28d; }

  .key-row { display: flex; gap: 8px; }
  .key-row .text-input { flex: 1 1 auto; min-width: 0; font-family: var(--mono); font-size: 0.86rem; letter-spacing: 0.01em; }
  .key-row .btn { flex: 0 0 auto; white-space: nowrap; }
  .mini-actions { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 10px; align-items: center; }
  .key-status { margin-top: 10px; padding: 10px 12px; border-radius: 11px; border: 1px solid var(--line); background: rgba(255,255,255,0.025); color: var(--soft); font-size: 0.82rem; display: none; }
  .key-status.show { display: block; }
  .key-status.ok { border-color: rgba(78, 230, 168, 0.35); background: rgba(78, 230, 168, 0.07); color: #c7f8e5; }
  .key-status.err { border-color: rgba(255, 113, 136, 0.36); background: rgba(255, 113, 136, 0.07); color: #ffd0d8; }
  .key-status.warn { border-color: rgba(255, 183, 104, 0.35); background: rgba(255, 183, 104, 0.07); color: #ffe0bd; }
  .server-key-note { display: flex; gap: 9px; margin-top: 10px; padding: 10px 12px; border-radius: 11px; border: 1px dashed rgba(73, 224, 231, 0.35); color: #c3f3f5; font-size: 0.8rem; background: rgba(73, 224, 231, 0.05); }
  .server-key-note[hidden] { display: none; }

  .switch-row { display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; padding: 11px 0; }
  .switch-row + .switch-row { border-top: 1px solid var(--line-soft); }
  .switch-copy strong { display: block; font-size: 0.9rem; font-weight: 620; }
  .switch-copy span { display: block; margin-top: 2px; color: var(--muted); font-size: 0.79rem; line-height: 1.45; }
  .switch { position: relative; flex: 0 0 auto; width: 46px; height: 27px; margin-top: 2px; }
  .switch input { position: absolute; opacity: 0; width: 100%; height: 100%; margin: 0; cursor: pointer; z-index: 2; }
  .switch .track { position: absolute; inset: 0; border-radius: 999px; background: #222542; border: 1px solid #34385f; transition: background 0.16s ease, border-color 0.16s ease; }
  .switch .track::after { content: ""; position: absolute; left: 3px; top: 3px; width: 19px; height: 19px; border-radius: 50%; background: #aeb3d3; transition: transform 0.16s ease, background 0.16s ease; }
  .switch input:checked + .track { background: linear-gradient(90deg, rgba(73, 224, 231, 0.45), rgba(162, 118, 255, 0.55)); border-color: rgba(73, 224, 231, 0.55); }
  .switch input:checked + .track::after { transform: translateX(19px); background: #fff; }
  .switch input:focus-visible + .track { box-shadow: 0 0 0 3px rgba(73, 224, 231, 0.2); }

  .btn {
    display: inline-flex; align-items: center; justify-content: center; gap: 8px;
    min-height: 42px; padding: 10px 14px; border-radius: 12px; border: 1px solid var(--line);
    background: rgba(255,255,255,0.035); color: var(--ink); font-weight: 640; font-size: 0.86rem;
    transition: transform 0.14s ease, border-color 0.14s ease, background 0.14s ease, opacity 0.14s ease;
    text-decoration: none; user-select: none;
  }
  .btn:hover { text-decoration: none; border-color: #444a7d; background: rgba(255,255,255,0.06); transform: translateY(-1px); }
  .btn:active { transform: translateY(0); }
  .btn:focus-visible { outline: none; box-shadow: 0 0 0 3px rgba(73, 224, 231, 0.25); }
  .btn:disabled { opacity: 0.55; cursor: wait; transform: none; }
  .btn.primary { color: #061014; background: var(--grad); border-color: transparent; box-shadow: 0 12px 30px -14px rgba(73, 224, 231, 0.8); }
  .btn.primary:hover { filter: brightness(1.06); }
  .btn.stremio { background: rgba(162, 118, 255, 0.13); border-color: rgba(162, 118, 255, 0.42); color: #e3d7ff; }
  .btn.ghost { background: transparent; }
  .btn.small { min-height: 36px; padding: 7px 11px; font-size: 0.8rem; border-radius: 10px; }

  .result-panel { padding: 26px 26px 24px; position: sticky; top: 18px; overflow: hidden; }
  .result-panel::before { content: ""; position: absolute; inset: 0 0 auto 0; height: 3px; background: var(--grad); opacity: 0.9; }
  .result-head { display: flex; align-items: center; gap: 10px; }
  .result-head .dot { width: 9px; height: 9px; border-radius: 50%; background: var(--ok); box-shadow: 0 0 0 4px rgba(78, 230, 168, 0.14); flex: 0 0 auto; }
  .result-head h2 { margin: 0; font-size: 1.16rem; letter-spacing: -0.015em; }
  .result-sub { margin: 9px 0 16px; color: var(--soft); font-size: 0.88rem; }
  .summary { display: flex; flex-wrap: wrap; gap: 7px; margin-bottom: 16px; }
  .summary span { display: inline-flex; align-items: center; gap: 5px; padding: 5px 10px; border-radius: 999px; background: rgba(255,255,255,0.045); border: 1px solid var(--line-soft); color: var(--soft); font-size: 0.76rem; font-weight: 600; }
  .summary span b { color: var(--ink); font-weight: 680; }
  #manifest-url { display: block; width: 100%; min-height: 108px; resize: vertical; font-family: var(--mono); font-size: 0.75rem; line-height: 1.55; color: #cfe9ff; word-break: break-all; background: #090b18; }
  .actions { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-top: 10px; }
  .actions.three { grid-template-columns: 1fr 1fr; }
  .privacy-note { display: flex; gap: 9px; margin-top: 16px; padding: 11px 12px; border-radius: 12px; background: rgba(255, 183, 104, 0.055); border: 1px solid rgba(255, 183, 104, 0.2); color: #e9cda9; font-size: 0.77rem; line-height: 1.5; }
  .privacy-note b { color: #ffe3c2; }
  .result-foot { margin: 14px 0 0; color: var(--muted); font-size: 0.78rem; }
  .result-foot code { color: var(--soft); font-family: var(--mono); font-size: 0.73rem; }

  .section { padding: 74px 0 0; }
  .section-kicker { margin: 0 0 8px; color: var(--cyan); font-size: 0.78rem; font-weight: 700; letter-spacing: 0.12em; text-transform: uppercase; }
  .section h2 { margin: 0 0 12px; font-size: clamp(1.5rem, 2.8vw, 2.1rem); letter-spacing: -0.03em; line-height: 1.12; }
  .section > p.section-lede { margin: 0 0 26px; max-width: 720px; color: var(--soft); }
  .info-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 16px; }
  .info-card { padding: 22px; border-radius: 18px; background: rgba(255,255,255,0.025); border: 1px solid var(--line-soft); }
  .info-card .ico { display: inline-grid; place-items: center; width: 38px; height: 38px; border-radius: 12px; background: rgba(73, 224, 231, 0.09); border: 1px solid rgba(73, 224, 231, 0.2); font-size: 1.05rem; margin-bottom: 12px; }
  .info-card h3 { margin: 0 0 6px; font-size: 1rem; }
  .info-card p { margin: 0; color: var(--muted); font-size: 0.87rem; }
  .install-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; }
  .install-card { padding: 24px; border-radius: 18px; background: rgba(255,255,255,0.025); border: 1px solid var(--line-soft); }
  .install-card h3 { margin: 0 0 4px; font-size: 1.15rem; display: flex; align-items: center; gap: 9px; }
  .pill { display: inline-flex; align-items: center; padding: 3px 9px; border-radius: 999px; background: rgba(162, 118, 255, 0.13); border: 1px solid rgba(162, 118, 255, 0.28); color: #d9c9ff; font-size: 0.68rem; font-weight: 700; letter-spacing: 0.05em; text-transform: uppercase; }
  .install-card ol { margin: 14px 0 0; padding-left: 20px; color: var(--soft); font-size: 0.9rem; }
  .install-card li { margin: 8px 0; padding-left: 3px; }
  .install-card li b { color: var(--ink); }
  .install-card code { font-family: var(--mono); font-size: 0.8em; color: #cfe9ff; background: rgba(255,255,255,0.05); padding: 1px 5px; border-radius: 5px; }
  .install-note { margin: 16px 0 0; padding: 12px 14px; border-radius: 12px; background: rgba(255,255,255,0.03); border: 1px solid var(--line-soft); color: var(--muted); font-size: 0.83rem; }
  .install-note b { color: var(--soft); }

  .faq { display: grid; gap: 10px; max-width: 880px; }
  details.qa { border: 1px solid var(--line-soft); border-radius: 14px; background: rgba(255,255,255,0.025); padding: 0 18px; }
  details.qa summary { cursor: pointer; list-style: none; padding: 16px 24px 16px 0; font-weight: 640; font-size: 0.94rem; position: relative; }
  details.qa summary::-webkit-details-marker { display: none; }
  details.qa summary::after { content: "+"; position: absolute; right: 0; top: 50%; transform: translateY(-50%); color: var(--cyan); font-size: 1.3rem; font-weight: 400; line-height: 1; }
  details.qa[open] summary::after { content: "–"; }
  details.qa p { margin: 0 0 16px; color: var(--soft); font-size: 0.88rem; line-height: 1.65; }
  details.qa code { font-family: var(--mono); font-size: 0.8em; color: #cfe9ff; background: rgba(255,255,255,0.05); padding: 1px 5px; border-radius: 5px; }

  footer { margin-top: 84px; padding: 28px 0 44px; border-top: 1px solid var(--line-soft); color: var(--muted); font-size: 0.82rem; }
  footer .foot { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 14px; align-items: center; }
  footer p { margin: 0; max-width: 720px; }
  footer a { color: var(--soft); }

  #toast {
    position: fixed; left: 50%; bottom: 26px; transform: translate(-50%, 18px);
    max-width: min(560px, calc(100% - 32px)); padding: 12px 16px; border-radius: 13px;
    background: #171a33; border: 1px solid #3a3f6c; color: var(--ink);
    box-shadow: 0 24px 60px -20px rgba(0, 0, 0, 0.9); font-size: 0.86rem; line-height: 1.45;
    opacity: 0; pointer-events: none; transition: opacity 0.2s ease, transform 0.2s ease; z-index: 50;
  }
  #toast.show { opacity: 1; transform: translate(-50%, 0); }
  #toast.ok { border-color: rgba(78, 230, 168, 0.45); }
  #toast.err { border-color: rgba(255, 113, 136, 0.45); }

  @media (max-width: 980px) {
    .workspace { grid-template-columns: 1fr; }
    .result-panel { position: static; }
    .info-grid { grid-template-columns: 1fr 1fr; }
    .hero { padding-top: 48px; }
  }
  @media (max-width: 720px) {
    .wrap { width: min(100% - 28px, 1180px); }
    .nav a:not(.nav-cta) { display: none; }
    .form-panel { padding: 4px 18px 8px; }
    .result-panel { padding: 22px 18px 20px; }
    .engine-grid { grid-template-columns: 1fr; }
    .engine-card { min-height: 0; }
    .info-grid, .install-grid { grid-template-columns: 1fr; }
    .actions { grid-template-columns: 1fr; }
    h1 { letter-spacing: -0.035em; }
    .section { padding-top: 56px; }
  }
  @media (prefers-reduced-motion: reduce) {
    html { scroll-behavior: auto; }
    *, *::before, *::after { transition: none !important; animation: none !important; }
  }
</style>
</head>
<body>
<div class="bg-orbs" aria-hidden="true"></div>
<div class="noise" aria-hidden="true"></div>

<div class="wrap">
  <header class="topbar">
    <a class="brand" href="/" aria-label="AutoSubs Tradutor — início">
      <img src="/assets/logo.svg" alt="" width="40" height="40">
      <span>AutoSubs Tradutor<small>Stremio · Nuvio</small></span>
    </a>
    <nav class="nav" aria-label="Navegação">
      <a href="#como-funciona">Como funciona</a>
      <a href="#instalar">Instalar</a>
      <a class="nav-cta" href="${escapeHtml(repoUrl)}" target="_blank" rel="noopener">GitHub ↗</a>
    </nav>
  </header>

  <main>
    <section class="hero">
      <span class="eyebrow"><span class="pulse"></span> Addon de legendas para Stremio e Nuvio</span>
      <h1>Legendas no seu idioma, <span class="grad">mesmo quando ainda não existem.</span></h1>
      <p class="lede">Escolha o motor, o idioma e gere seu link de instalação em segundos. Com a chave do Auto-Subs você usa a IA oficial da sua conta; sem chave, o modo público busca e traduz legendas de graça.</p>
      <div class="chips">
        <span class="chip"><b>IA Auto-Subs</b> com sua conta</span>
        <span class="chip"><b>Modo público</b> sem cadastro</span>
        <span class="chip"><b>Timestamps</b> originais intactos</span>
        <span class="chip"><b>Open source</b> · MIT</span>
      </div>
    </section>

    <section class="workspace" aria-label="Configurador do addon">
      <form class="panel form-panel" id="config-form" autocomplete="off">
        <div class="step">
          <div class="step-head"><span class="num">1</span><h2>Motor de tradução</h2></div>
          <div class="engine-grid" id="engine-grid" role="radiogroup" aria-label="Motor de tradução">
            <label class="engine-card" data-engine="auto">
              <input type="radio" name="engine" value="auto"${checked("auto")}>
              <span class="ec-tag">Recomendado</span>
              <span class="ec-top"><span class="ec-icon">⚡</span><span class="ec-title">Automático</span></span>
              <span class="ec-desc">Tenta o Auto-Subs com sua chave. Se não houver chave ou a API falhar, usa a tradução pública.</span>
            </label>
            <label class="engine-card" data-engine="autosubs">
              <input type="radio" name="engine" value="autosubs"${checked("autosubs")}>
              <span class="ec-tag ec-tag-spacer" aria-hidden="true">·</span>
              <span class="ec-top"><span class="ec-icon">🧠</span><span class="ec-title">Auto-Subs IA</span></span>
              <span class="ec-desc">Somente a API do Auto-Subs. Precisa de chave e conta; consome o limite de traduções do seu plano.</span>
            </label>
            <label class="engine-card" data-engine="public">
              <input type="radio" name="engine" value="public"${checked("public")}>
              <span class="ec-tag ec-tag-spacer" aria-hidden="true">·</span>
              <span class="ec-top"><span class="ec-icon">🌐</span><span class="ec-title">Público grátis</span></span>
              <span class="ec-desc">OpenSubtitles v3 + Google Translate. Sem chave e sem cadastro; sujeito a limites das APIs públicas.</span>
            </label>
          </div>
        </div>

        <div class="step">
          <div class="step-head"><span class="num">2</span><h2>Idioma de destino</h2></div>
          <label class="field-label" for="lang">Traduzir as legendas para</label>
          <div class="select-wrap">
            <select id="lang" name="lang">
            ${langOptions}
            </select>
          </div>
          <p class="hint" id="lang-hint">No modo <strong>Auto-Subs</strong>, o idioma vem da sua conta em <a href="https://dash.auto-subs.com/#settings" target="_blank" rel="noopener">dash.auto-subs.com</a>. Esta escolha vale para o modo público e para o fallback.</p>
        </div>

        <div class="step">
          <div class="step-head"><span class="num">3</span><h2>Chave da API Auto-Subs <span style="color:var(--muted);font-weight:500;font-size:.8rem">(opcional)</span></h2></div>
          <label class="field-label" for="api-key">Sua API key do dashboard</label>
          <div class="key-row">
            <input class="text-input" type="password" id="api-key" name="api-key" placeholder="${
    hasServerKey ? "Usando a chave configurada no servidor" : "Cole sua API key aqui"
  }" maxlength="256" spellcheck="false" autocomplete="off" autocapitalize="off" aria-describedby="key-hint">
            <button class="btn ghost small" type="button" id="toggle-key" aria-pressed="false" title="Mostrar ou ocultar a chave">Mostrar</button>
          </div>
          <div class="mini-actions">
            <button class="btn ghost small" type="button" id="test-key">Testar chave</button>
            <a class="btn ghost small" href="https://dash.auto-subs.com/#settings" target="_blank" rel="noopener">Abrir dashboard ↗</a>
          </div>
          <div class="server-key-note" id="server-key-note"${hasServerKey ? "" : " hidden"}>
            <span aria-hidden="true">🔐</span>
            <span>Esta instância já tem uma chave Auto-Subs configurada no servidor. Deixe o campo vazio para usá-la — ou cole outra chave para substituí-la só neste link.</span>
          </div>
          <div class="key-status" id="key-status" role="status" aria-live="polite"></div>
          <p class="hint" id="key-hint">A chave aparece em <strong>Settings / Installation</strong> no dashboard. Ela vai codificada no seu link de instalação (não é criptografada) e não é salva no servidor. <strong>Não compartilhe seu link.</strong></p>
        </div>

        <div class="step">
          <div class="step-head"><span class="num">4</span><h2>Opções da tradução pública</h2></div>
          <div class="switch-row">
            <div class="switch-copy">
              <strong>Legenda dupla (original + tradução)</strong>
              <span>Mostra a linha original e a traduzida juntas em cada cue. Ideal para aprender idiomas.</span>
            </div>
            <label class="switch" title="Legenda dupla">
              <input type="checkbox" id="dual" name="dual"${defaults.dual ? " checked" : ""}>
              <span class="track"></span>
            </label>
          </div>
          <div class="switch-row">
            <div class="switch-copy">
              <strong>Manter descrições sonoras</strong>
              <span>Preserva cues como <code>[porta range]</code> e <code>(música tensa)</code>. Desligue para uma leitura mais limpa.</span>
            </div>
            <label class="switch" title="Manter descrições sonoras">
              <input type="checkbox" id="hearing" name="hearing"${
    defaults.hearing ? " checked" : ""
  }>
              <span class="track"></span>
            </label>
          </div>
          <p class="hint">Estas opções são aplicadas pelo motor público. No motor Auto-Subs, as preferências são as da sua conta (dual e descrições sonoras são configurados no dashboard).</p>
        </div>
      </form>

      <aside class="panel result-panel" aria-label="Link de instalação">
        <div class="result-head"><span class="dot" aria-hidden="true"></span><h2>Seu addon está pronto</h2></div>
        <p class="result-sub">O link abaixo já leva todas as suas escolhas. Copie e instale no Nuvio ou no Stremio.</p>
        <div class="summary" id="summary" aria-live="polite"></div>
        <label class="field-label" for="manifest-url">URL do manifesto</label>
        <textarea id="manifest-url" readonly spellcheck="false" aria-label="URL do manifesto"></textarea>
        <div class="actions">
          <button class="btn primary" type="button" id="copy-btn">Copiar URL</button>
          <a class="btn stremio" id="stremio-btn" href="#">Instalar no Stremio</a>
        </div>
        <div class="actions">
          <button class="btn ghost" type="button" id="copy-nuvio">Copiar p/ Nuvio</button>
          <button class="btn ghost" type="button" id="test-manifest">Testar manifesto</button>
        </div>
        <div class="privacy-note">
          <span aria-hidden="true">🔒</span>
          <span><b>Privacidade:</b> sua chave Auto-Subs fica só no link. Em uma instância pública, quem opera o servidor consegue vê-la durante as requisições — para privacidade total, rode sua própria instância.</span>
        </div>
        <p class="result-foot">ID do addon: <code>org.rgnldo.autosubs.translator</code> · v${
    escapeHtml(ADDON_VERSION)
  }</p>
      </aside>
    </section>

    <section class="section" id="como-funciona">
      <p class="section-kicker">Como funciona</p>
      <h2>Uma camada de tradução entre você e as legendas.</h2>
      <p class="section-lede">O addon encontra a legenda original do filme ou episódio, traduz mantendo exatamente os tempos de cada fala e devolve um arquivo SRT pronto para o player.</p>
      <div class="info-grid">
        <article class="info-card">
          <span class="ico" aria-hidden="true">🔎</span>
          <h3>1. Encontra a legenda original</h3>
          <p>No modo Auto-Subs, a API oficial busca a melhor legenda para o seu arquivo. No modo público, usamos o catálogo aberto do OpenSubtitles v3, priorizando inglês e o nome do arquivo em reprodução.</p>
        </article>
        <article class="info-card">
          <span class="ico" aria-hidden="true">🧠</span>
          <h3>2. Traduz o texto</h3>
          <p>O Auto-Subs traduz com IA e corpus próprio, com opção de legenda dupla. O modo público usa o endpoint gratuito do Google Translate com fallback para MyMemory quando necessário.</p>
        </article>
        <article class="info-card">
          <span class="ico" aria-hidden="true">🎬</span>
          <h3>3. Devolve o SRT ao player</h3>
          <p>Os timestamps não são alterados. O resultado fica em cache no servidor e é entregue com <code>Content-Type</code> de SRT para Stremio, Nuvio e qualquer app compatível.</p>
        </article>
      </div>
    </section>

    <section class="section" id="instalar">
      <p class="section-kicker">Instalação</p>
      <h2>Copiou o link? Agora é só colar no app.</h2>
      <p class="section-lede">O mesmo link funciona no Nuvio e no Stremio. Sempre que mudar uma opção aqui, um novo link é gerado — remova a instalação antiga se não quiser duplicatas.</p>
      <div class="install-grid">
        <article class="install-card">
          <h3>Nuvio <span class="pill">TV · Mobile</span></h3>
          <ol>
            <li>Toque em <b>Copiar p/ Nuvio</b> no painel acima.</li>
            <li>Abra <b>Configurações → Geral → Conteúdo e descoberta → Addons</b>.</li>
            <li>Cole o link no campo <b>Addon URL</b> e selecione <b>Install Addon</b>.</li>
            <li>Confirme em <b>Done</b>. Durante a reprodução, abra as legendas e escolha a faixa <b>AutoSubs IA</b> no seu idioma.</li>
          </ol>
          <p class="install-note"><b>Dica:</b> o Nuvio só mostra idiomas preferidos se a opção “Show only preferred languages” estiver ligada. O código <code>pob</code> é reconhecido como Português (Brasil).</p>
        </article>
        <article class="install-card">
          <h3>Stremio <span class="pill">Web · Desktop · TV</span></h3>
          <ol>
            <li>Toque em <b>Instalar no Stremio</b> — ou copie a URL e abra <b>Addons → Install from URL</b>.</li>
            <li>Confirme a instalação quando o Stremio perguntar.</li>
            <li>Reproduza um filme ou episódio e abra o menu de <b>legendas</b>.</li>
            <li>Escolha a faixa <b>AutoSubs IA</b> no idioma configurado.</li>
          </ol>
          <p class="install-note"><b>Dica:</b> se o botão não abrir o app (alguns TVs e navegadores bloqueiam <code>stremio://</code>), use o botão <b>Copiar URL</b> e cole manualmente em Install from URL.</p>
        </article>
      </div>
    </section>

    <section class="section" id="faq">
      <p class="section-kicker">Perguntas frequentes</p>
      <h2>Antes de instalar.</h2>
      <div class="faq">
        <details class="qa" open>
          <summary>O Auto-Subs tem uma API pública gratuita?</summary>
          <p>O dashboard em <a href="https://dash.auto-subs.com/" target="_blank" rel="noopener">dash.auto-subs.com</a> fornece uma <b>chave pessoal</b> e o addon oficial usa os servidores do Auto-Subs. Este projeto é um cliente independente: com a sua chave, ele chama o mesmo backend público usado pelo addon oficial para Kodi (<code>/kodi/v1</code>). Isso consome o limite de traduções do seu plano e está sujeito aos termos do Auto-Subs. Sem chave, o addon usa o motor público (OpenSubtitles v3 + Google Translate).</p>
        </details>
        <details class="qa">
          <summary>Qual a diferença entre “Automático”, “Auto-Subs IA” e “Público grátis”?</summary>
          <p><b>Automático</b> tenta o Auto-Subs primeiro e cai para o modo público se não houver chave ou se a API retornar erro. <b>Auto-Subs IA</b> usa somente a API oficial e não mostra legenda se ela falhar. <b>Público grátis</b> ignora a chave e usa as APIs abertas, que podem ter limite de uso e qualidade variável.</p>
        </details>
        <details class="qa">
          <summary>Minha chave fica salva no servidor de vocês?</summary>
          <p>Não. Ela vai codificada em base64 no caminho do seu link de instalação e é usada apenas para chamar o Auto-Subs durante a sua requisição. Como base64 não é criptografia, qualquer pessoa com o link consegue ler a chave: trate o link como uma senha. Se preferir, defina <code>AUTO_SUBS_API_KEY</code> como variável de ambiente na sua própria instância e deixe o campo em branco.</p>
        </details>
        <details class="qa">
          <summary>Por que a primeira legenda de um título pode demorar?</summary>
          <p>No Auto-Subs, um título novo é traduzido na primeira vez que alguém o solicita e pode levar de segundos a alguns minutos; depois fica em cache. O addon aguarda até 2 minutos por padrão (ajustável em <code>AUTO_SUBS_WAIT_MS</code>). No modo público, a tradução normalmente sai em poucos segundos.</p>
        </details>
        <details class="qa">
          <summary>O addon funciona no GitHub Pages?</summary>
          <p>O <b>código</b> fica no GitHub, mas o GitHub Pages só serve arquivos estáticos. Como o addon precisa responder em <code>/subtitles/...</code> e traduzir sob demanda, rode-o em Deno Deploy, Cloudflare Workers, Docker ou outro host com HTTPS. O README do repositório traz o passo a passo.</p>
        </details>
      </div>
    </section>
  </main>

  <footer>
    <div class="foot">
      <p>AutoSubs Tradutor é um projeto independente, sem vínculo com Auto-Subs, Stremio ou Nuvio. Use apenas com conteúdo que você tem direito de acessar. Código licenciado em MIT.</p>
      <span><a href="${
    escapeHtml(repoUrl)
  }" target="_blank" rel="noopener">Ver código no GitHub ↗</a></span>
    </div>
  </footer>
</div>

<div id="toast" role="status" aria-live="polite"></div>

<script>
(function () {
  "use strict";
  var BOOT = ${boot};
  var form = document.getElementById("config-form");
  var langSelect = document.getElementById("lang");
  var keyInput = document.getElementById("api-key");
  var dualInput = document.getElementById("dual");
  var hearingInput = document.getElementById("hearing");
  var manifestEl = document.getElementById("manifest-url");
  var stremioBtn = document.getElementById("stremio-btn");
  var summaryEl = document.getElementById("summary");
  var statusEl = document.getElementById("key-status");
  var toastEl = document.getElementById("toast");
  var toastTimer = null;

  var ENGINE_LABEL = { auto: "Automático", autosubs: "Auto-Subs IA", public: "Público grátis" };
  var ENGINE_ICON = { auto: "⚡", autosubs: "🧠", public: "🌐" };

  function currentEngine() {
    var el = form.querySelector('input[name="engine"]:checked');
    return el ? el.value : "auto";
  }

  function b64url(text) {
    var bytes = new TextEncoder().encode(text);
    var binary = "";
    for (var i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
    return btoa(binary).replace(/\\+/g, "-").replace(/\\//g, "_").replace(/=+$/, "");
  }

  function buildConfig() {
    return {
      v: 1,
      engine: currentEngine(),
      lang: langSelect.value,
      key: keyInput.value.trim(),
      dual: !!dualInput.checked,
      hearing: !!hearingInput.checked,
      max: BOOT.defaults.max
    };
  }

  function buildUrl() {
    return location.origin + "/" + b64url(JSON.stringify(buildConfig())) + "/manifest.json";
  }

  function toast(message, kind) {
    toastEl.textContent = message;
    toastEl.className = "show" + (kind ? " " + kind : "");
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.className = ""; }, 4200);
  }

  function syncEngineCards() {
    var cards = document.querySelectorAll(".engine-card");
    var engine = currentEngine();
    for (var i = 0; i < cards.length; i++) {
      cards[i].classList.toggle("selected", cards[i].getAttribute("data-engine") === engine);
    }
    var usingAutoSubs = engine !== "public";
    document.getElementById("lang-hint").innerHTML = usingAutoSubs
      ? 'No modo escolhido, o <strong>Auto-Subs</strong> usa o idioma da sua conta em <a href="https://dash.auto-subs.com/#settings" target="_blank" rel="noopener">dash.auto-subs.com</a>. Esta escolha vale para o modo público e para o fallback.'
      : 'O modo <strong>Público grátis</strong> traduz para o idioma selecionado acima usando OpenSubtitles v3 + Google Translate.';
  }

  function update() {
    syncEngineCards();
    var cfg = buildConfig();
    var url = buildUrl();
    manifestEl.value = url;
    stremioBtn.href = url.replace(/^https?:\\/\\//, "stremio://");
    var langText = langSelect.options[langSelect.selectedIndex] ? langSelect.options[langSelect.selectedIndex].textContent : cfg.lang;
    var langShort = langText.split(" — ")[0] || cfg.lang;
    var keyText = cfg.key ? "chave no link" : (BOOT.hasServerKey ? "chave do servidor" : "sem chave");
    var parts = [
      "<span>" + ENGINE_ICON[cfg.engine] + " <b>" + ENGINE_LABEL[cfg.engine] + "</b></span>",
      "<span><b>" + escapeHtml(langShort) + "</b></span>",
      "<span><b>" + keyText + "</b></span>"
    ];
    if (cfg.dual) parts.push("<span><b>Legenda dupla</b></span>");
    summaryEl.innerHTML = parts.join("");
  }

  function escapeHtml(value) {
    return String(value).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }

  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text).then(function () { return true; }).catch(function () { return fallbackCopy(text); });
    }
    return Promise.resolve(fallbackCopy(text));
  }

  function fallbackCopy(text) {
    var area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.left = "-9999px";
    document.body.appendChild(area);
    area.select();
    var ok = false;
    try { ok = document.execCommand("copy"); } catch (e) { ok = false; }
    document.body.removeChild(area);
    return ok;
  }

  function flashButton(btn, label) {
    var original = btn.getAttribute("data-label") || btn.textContent;
    btn.setAttribute("data-label", original);
    btn.textContent = label;
    setTimeout(function () { btn.textContent = original; }, 1800);
  }

  function setKeyStatus(message, kind) {
    statusEl.textContent = message;
    statusEl.className = "key-status show" + (kind ? " " + kind : "");
  }

  function explainError(data) {
    if (!data) return "Resposta vazia do servidor.";
    if (data.message && data.message !== data.error) return data.message;
    switch (data.error) {
      case "invalid_key": return "Chave inválida. Copie novamente em dash.auto-subs.com → Settings / Installation.";
      case "network": return "Não foi possível falar com o Auto-Subs agora. Tente de novo em instantes.";
      case "no_key": return "Nenhuma chave informada.";
      case "rate_limited": return "Muitas tentativas em pouco tempo. Aguarde alguns segundos.";
      default: return "Não foi possível validar a chave (" + (data.error || "erro") + ").";
    }
  }

  form.addEventListener("change", update);
  form.addEventListener("input", update);
  form.addEventListener("submit", function (event) { event.preventDefault(); });

  document.getElementById("toggle-key").addEventListener("click", function () {
    var btn = this;
    var show = keyInput.type === "password";
    keyInput.type = show ? "text" : "password";
    btn.textContent = show ? "Ocultar" : "Mostrar";
    btn.setAttribute("aria-pressed", show ? "true" : "false");
  });

  document.getElementById("copy-btn").addEventListener("click", function () {
    var btn = this;
    copyText(manifestEl.value).then(function (ok) {
      if (ok) { flashButton(btn, "Copiado!"); toast("URL do manifesto copiada.", "ok"); }
      else { manifestEl.focus(); manifestEl.select(); toast("Não foi possível copiar automaticamente. A URL foi selecionada — use Ctrl+C.", "err"); }
    });
  });

  document.getElementById("copy-nuvio").addEventListener("click", function () {
    var btn = this;
    copyText(manifestEl.value).then(function (ok) {
      if (ok) {
        flashButton(btn, "Copiado!");
        toast("Copiado! No Nuvio: Configurações → Geral → Conteúdo e descoberta → Addons → cole em Addon URL → Install Addon.", "ok");
      } else { toast("Não foi possível copiar. Selecione a URL manualmente.", "err"); }
    });
  });

  stremioBtn.addEventListener("click", function () {
    toast("Se o Stremio não abrir, copie a URL e use Addons → Install from URL.", "");
  });

  document.getElementById("test-manifest").addEventListener("click", function () {
    var btn = this;
    btn.disabled = true;
    var url = manifestEl.value;
    fetch(url, { cache: "no-store" }).then(function (res) {
      if (!res.ok) throw new Error("HTTP " + res.status);
      return res.json();
    }).then(function (manifest) {
      if (!manifest || manifest.id !== "org.rgnldo.autosubs.translator") throw new Error("manifesto inesperado");
      toast("Manifesto OK — " + (manifest.name || "AutoSubs Tradutor") + " v" + (manifest.version || "?") + ".", "ok");
    }).catch(function (error) {
      toast("Falha ao testar o manifesto: " + (error && error.message ? error.message : "erro de rede") + ".", "err");
    }).finally(function () { btn.disabled = false; });
  });

  document.getElementById("test-key").addEventListener("click", function () {
    var btn = this;
    var key = keyInput.value.trim();
    var useServerKey = !key && BOOT.hasServerKey;
    if (!key && !useServerKey) {
      setKeyStatus("Digite uma chave para testar. Sem chave, o addon usa o modo público (Automático) ou não retorna legendas (Auto-Subs IA).", "warn");
      return;
    }
    btn.disabled = true;
    btn.textContent = "Testando…";
    setKeyStatus("Falando com o Auto-Subs…", "");
    fetch("/api/autosubs/test", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(useServerKey ? { useServerKey: true } : { key: key })
    }).then(function (res) { return res.json(); }).then(function (data) {
      if (data && data.ok) {
        var details = [];
        if (data.plan) details.push("plano: " + data.plan);
        if (data.language) details.push("idioma da conta: " + (data.language.native || data.language.name || data.language.code3 || data.language.code || "—"));
        setKeyStatus("Chave válida ✓" + (details.length ? " · " + details.join(" · ") : "") + ".", "ok");
      } else {
        setKeyStatus(explainError(data), "err");
      }
    }).catch(function () {
      setKeyStatus("Não foi possível contatar este servidor para testar a chave.", "err");
    }).finally(function () {
      btn.disabled = false;
      btn.textContent = "Testar chave";
    });
  });

  update();
})();
</script>
</body>
</html>`;
}
