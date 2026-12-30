# AutoSubs Tradutor

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/rgnldo/autosubs-addon)

Addon de legendas para **Stremio** e **Nuvio** que traduz as legendas de filmes e episódios para o seu idioma, mantendo os timestamps originais intactos.

Tem dois motores:

- **Auto-Subs IA** — usa a sua chave pessoal do dashboard [dash.auto-subs.com](https://dash.auto-subs.com/) para pedir a tradução ao backend do Auto-Subs (a mesma API pública usada pelo addon oficial de Kodi). Requer conta e respeita o limite de traduções do seu plano.
- **Público grátis** — não precisa de chave nem cadastro: busca a legenda original no catálogo aberto do OpenSubtitles v3 (via Stremio) e traduz com o endpoint gratuito do Google Translate, com fallback para MyMemory.

O modo **Automático** (padrão) tenta o Auto-Subs primeiro e cai para o modo público se você não tiver chave ou se a API do Auto-Subs falhar.

> **Transparência sobre a API:** o Auto-Subs não publica uma API geral de desenvolvedor com documentação aberta. O dashboard fornece uma **API key pessoal**, e o addon oficial de Kodi chama `https://kodi.auto-subs.com/kodi/v1/{me,search,download,status}`. Este projeto é um cliente independente desse contrato público e **não tem vínculo com o Auto-Subs, Stremio ou Nuvio**. O uso da sua chave está sujeito aos [termos do Auto-Subs](https://auto-subs.com/terms.html) e ao limite do seu plano. Para uso sem conta, use o motor público.

---

## Recursos

- 39 idiomas de destino (os mesmos do Auto-Subs), incluindo **Português (Brasil)** (`pob`), **Português (Portugal)** (`por`), inglês, espanhol, francês, alemão, japonês, coreano, árabe, hebraico, hindi e russo.
- **Legenda dupla** (original + tradução) no motor público.
- **Descrições sonoras** (`[porta range]`, `(música tensa)`) preservadas ou removidas conforme a preferência.
- Remove cues de propaganda comuns em legendas do OpenSubtitles.
- Timestamps originais preservados; cue é remapeado para SRT UTF-8.
- Cache em memória por isolate e deduplicação de traduções em andamento.
- Página `/configure` em português que gera o link de instalação e testa sua chave.
- Zero dependências externas: roda em **Deno Deploy**, **Cloudflare Workers**, **Docker** ou qualquer runtime Web-standard.

---

## Como funciona

```
Nuvio / Stremio
      │  GET /<config>/subtitles/{type}/{id}.json
      ▼
┌─────────────────────────────┐
│  AutoSubs Tradutor          │
│                             │
│  1. engine Auto-Subs?       │──► kodi.auto-subs.com/kodi/v1/search
│       (API key da conta)    │       └─► devolve faixa "Auto-Subs IA"
│                             │
│  2. fallback / modo público │──► opensubtitles-v3.strem.io
│                             │       └─► escolhe legenda EN (ou outra)
│                             │
│  Ao baixar o SRT:           │──► Google Translate (sem chave)
│                             │       └─► MyMemory (fallback)
└─────────────────────────────┘
      │  SRT traduzido, mesmos timestamps
      ▼
   Player
```

- O motor público devolve até 3 faixas (configurável) por título, priorizando inglês e o nome do arquivo em reprodução (`filename`/`videoHash` enviados pelo player).
- A tradução acontece quando o player baixa o `.srt`, não na listagem. O primeiro play de um título traduz e guarda em cache; os próximos são instantâneos.
- No Auto-Subs, um título novo pode levar até ~2 minutos na primeira vez. O addon aguarda até `AUTO_SUBS_WAIT_MS` (padrão 115 s) e devolve `504` com `Retry-After` se a tradução ainda estiver em andamento.

---

## Rodando localmente

Requisitos: [Deno](https://deno.com/) 2.x.

```bash
deno task start
# abra http://localhost:8000/configure
```

Sem nenhuma variável de ambiente, o addon já funciona no modo público com português (Brasil) como destino. O manifest sem configuração fica em `http://localhost:8000/manifest.json`.

Para testar com um título real (precisa de internet):

```bash
deno task smoke                       # filme tt0111161 (Um Sonho de Liberdade)
deno task smoke tt0903747:1:1 series  # episódio
```

Testes e verificações:

```bash
deno task check   # tipos
deno lint
deno fmt --check
deno task test    # 42 testes offline com fetch mockado
```

---

## Deploy

O GitHub guarda o código, mas o addon precisa de um host que execute JavaScript no servidor — **GitHub Pages sozinho não funciona**, porque ele só serve arquivos estáticos e o addon responde em rotas dinâmicas como `/subtitles/...`.

### Opção 1 — Deno Deploy (recomendado, grátis)

1. Publique este repositório no GitHub (`rgnldo/autosubs-addon`).
2. Acesse [dash.deno.com/new](https://dash.deno.com/new) → **Deploy from GitHub** (ou importe o repositório).
3. Escolha o repositório e use:
   - **Entrypoint:** `main.ts`
   - **Framework preset:** nenhum / sem build
4. (Opcional) Em **Settings → Environment Variables**, defina `TOKEN_SECRET`, `PUBLIC_URL` e, se quiser, `AUTO_SUBS_API_KEY`.
5. Deploy. Sua URL será algo como `https://autosubs-addon.deno.dev`.
6. Abra `https://autosubs-addon.deno.dev/configure`, gere o link e instale no Nuvio/Stremio.

### Opção 2 — Cloudflare Workers (grátis)

1. No [dashboard da Cloudflare](https://dash.cloudflare.com/) → **Workers & Pages → Create → Import a repository**, conecte o GitHub.
2. O arquivo `wrangler.toml` já aponta para `worker.ts` e define os padrões.
3. (Opcional) Configure secrets:
   ```bash
   npx wrangler secret put TOKEN_SECRET
   npx wrangler secret put AUTO_SUBS_API_KEY
   ```
   ou `npx wrangler deploy` localmente.
4. A URL `https://autosubs-addon.<seu-subdominio>.workers.dev` está pronta. Abra `/configure`.

> O Cloudflare Workers limita o tempo de resposta por requisição em algumas configurações. Se você usa o Auto-Subs para títulos novos que demoram mais de 30–60 s, prefira Deno Deploy ou Docker, ou ative o fallback público (`engine: auto`).

### Opção 3 — Docker / VPS

```bash
cp .env.example .env    # edite se quiser
docker compose up -d --build
# http://localhost:8000/configure
```

Para publicar com HTTPS, coloque atrás de um proxy reverso (Caddy, Nginx, Traefik) e defina `PUBLIC_URL=https://seu-dominio`.

---

## Instalando no Nuvio e no Stremio

Depois de aberto o `/configure`:

1. Escolha o **motor**, o **idioma** e, se for usar o Auto-Subs, cole sua **API key** (dashboard → *Settings / Installation*).
2. Copie a **URL do manifesto** gerada.
3. **Nuvio:** Configurações → Geral → Conteúdo e descoberta → Addons → cole em **Addon URL** → **Install Addon** → **Done**.
4. **Stremio:** Addons → **Install from URL** → cole a URL → instale (ou use o botão `stremio://`).
5. Reproduza um filme/episódio, abra as legendas e selecione a faixa **AutoSubs IA** no idioma desejado.

Ao mudar qualquer opção no configurador, um novo link é gerado. Remova a instalação antiga se não quiser duas entradas do addon.

### URL de instalação

O formato é:

```
https://SEU-HOST/<config-base64url>/manifest.json
```

O segmento `<config-base64url>` é o JSON abaixo codificado em base64url (sem criptografia):

```json
{"v":1,"engine":"auto","lang":"pt-BR","key":"","dual":false,"hearing":true,"max":3}
```

- `key` vazia usa `AUTO_SUBS_API_KEY` do servidor, se existir.
- **A chave no link é visível para quem tiver o link.** Não compartilhe sua URL de instalação. Em uma instância pública, quem opera o servidor consegue vê-la durante as requisições; para privacidade total, rode sua própria instância ou use a variável de ambiente do servidor.
- O SRT do motor público usa um token assinado (`/srt/<token>.srt`) que **não** contém sua chave. O proxy do Auto-Subs (`/<config>/autosubs/<token>.srt`) contém a configuração no caminho, como qualquer addon com configuração embutida.

---

## Variáveis de ambiente

Todas são opcionais. Veja também [`.env.example`](.env.example).

| Variável | Padrão | Descrição |
|---|---|---|
| `DEFAULT_TARGET_LANG` | `pt-BR` | Idioma das instalações sem configuração (`/manifest.json` raiz). |
| `DEFAULT_ENGINE` | `auto` | `auto`, `autosubs` ou `public`. |
| `DEFAULT_DUAL` | `false` | Legenda dupla por padrão no motor público. |
| `DEFAULT_HEARING` | `true` | Manter descrições sonoras por padrão. |
| `MAX_PUBLIC_TRACKS` | `3` | Máximo de faixas públicas por título (1–5). |
| `AUTO_SUBS_API_KEY` | — | Chave Auto-Subs do servidor. Se definida, o link não precisa contê-la. |
| `AUTO_SUBS_API_BASE` | `https://kodi.auto-subs.com` | Base do backend Auto-Subs; `/kodi/v1` é acrescentado se faltar. |
| `AUTO_SUBS_WAIT_MS` | `115000` | Espera máxima por uma tradução nova do Auto-Subs (ms). |
| `AUTO_SUBS_POLL_MS` | `1800` | Intervalo entre tentativas quando o Auto-Subs responde "translating" (ms). |
| `OPENSUBTITLES_BASE` | `https://opensubtitles-v3.strem.io` | Proxy OpenSubtitles v3 usado como fonte pública. |
| `ALLOWED_SOURCE_HOSTS` | — | Domínios extras (separados por vírgula) permitidos como origem de SRT público. |
| `TRANSLATE_CONCURRENCY` | `3` | Requisições simultâneas ao Google Translate (1–6). |
| `MAX_BATCH_CHARS` | `6500` | Tamanho máximo codificado de cada lote de tradução. |
| `MAX_BATCH_ITEMS` | `50` | Máximo de cues por lote. |
| `TRANSLATE_TIMEOUT_MS` | `20000` | Timeout de cada chamada de tradução. |
| `TOKEN_SECRET` | constante interna | Segredo HMAC dos tokens de SRT. **Defina um valor aleatório em produção.** |
| `SRT_CACHE_TTL_MS` | `21600000` | Tempo de cache em memória do SRT traduzido (6 h). |
| `PUBLIC_URL` | origem da requisição | URL pública do addon (ex.: `https://autosubs-addon.deno.dev`). |
| `PORT` | `8000` | Porta do servidor local (ignorada no Deno Deploy). |

Gere um segredo com `openssl rand -hex 32`.

---

## Rotas

| Rota | Descrição |
|---|---|
| `GET /` ou `/configure` | Página de configuração em português. |
| `GET /manifest.json` | Manifesto com a configuração padrão do servidor. |
| `GET /<config>/manifest.json` | Manifesto configurado. |
| `GET /subtitles/{type}/{id}.json` | Lista de legendas (config padrão). |
| `GET /<config>/subtitles/{type}/{id}.json` | Lista de legendas configurada. |
| `GET /<config>/subtitles/{type}/{id}/{extra}.json` | Idem, com `videoHash`, `videoSize`, `filename` etc. |
| `GET /srt/<token>.srt` | SRT traduzido pelo motor público (token assinado). |
| `GET /<config>/autosubs/<token>.srt` | Proxy de download do Auto-Subs (token assinado). |
| `POST /api/autosubs/test` | Valida uma chave (`{ "key": "..." }` ou `{ "useServerKey": true }`). |
| `GET /healthz` | Status, versão e padrões (sem expor chaves). |
| `GET /assets/logo.svg`, `/assets/logo.png` | Logo do addon. |

Os IDs de episódio seguem o padrão Stremio `tt1234567:1:2` (IMDb + temporada + episódio). O addon só anuncia `idPrefixes: ["tt"]` porque o Auto-Subs exige IMDb e o OpenSubtitles v3 trabalha com IMDb.

---

## Limitações e notas

- **Escopo:** o addon usa as APIs públicas de terceiros; não faça uso em massa. O Google Translate sem chave e o OpenSubtitles v3 podem limitar requisições ou mudar sem aviso.
- **Auto-Subs:** a API de Kodi é um contrato observado no addon oficial, não uma API estável documentada para terceiros. Se o Auto-Subs mudar o contrato, o modo `auto` continua funcionando pelo motor público; o modo `autosubs` pode parar até atualização.
- **Cache:** o cache de SRT é em memória e vale por isolate. Em serverless, cada instância tem o seu; não há banco de dados nem armazenamento persistente.
- **Tempo do Auto-Subs:** títulos já traduzidos chegam em segundos; títulos novos podem passar de 2 minutos. Se o player mostrar falha, abra o menu de legendas e tente de novo — a tradução continua no Auto-Subs.
- **Qualidade:** a tradução pública é automática e pode variar; o Auto-Subs costuma ter melhor qualidade por usar modelos próprios e contexto. Legendas duplas e descrições sonoras só são controladas pelo addon no motor público.
- **GitHub Pages:** o repositório pode ter uma página estática, mas o addon em si precisa de Deno Deploy, Workers, Docker ou similar.
- **Uso responsável:** baixe e traduza apenas conteúdo que você tem direito de acessar. Você é responsável pela sua chave Auto-Subs e pelo cumprimento dos termos dos serviços usados.

---

## Estrutura do projeto

```
.
├── main.ts                 # entrada Deno / Deno Deploy
├── worker.ts               # entrada Cloudflare Workers
├── src/
│   ├── app.ts              # rotas, manifesto e orquestração dos motores
│   ├── autosubs.ts         # cliente da API Auto-Subs (/kodi/v1)
│   ├── config.ts           # configuração, env e sanitização
│   ├── languages.ts        # 39 idiomas e mapeamentos por provedor
│   ├── opensubtitles.ts    # busca/baixa no OpenSubtitles v3
│   ├── srt.ts              # parser/gerador SRT, limpeza e anúncios
│   ├── token.ts            # tokens HMAC para URLs de SRT
│   ├── translate.ts        # Google Translate + fallbacks
│   ├── ui.ts               # página /configure
│   ├── http.ts             # utilitários Web-standard
│   └── assets.ts           # logo SVG/PNG embutido
├── tests/                  # 42 testes offline (fetch mockado)
├── scripts/smoke.ts        # teste ao vivo com OpenSubtitles + Google reais
├── public/assets/          # logo em SVG e PNG (fonte)
├── Dockerfile / docker-compose.yml
├── wrangler.toml
└── .github/workflows/ci.yml
```

---

## Licença

MIT — veja [LICENSE](LICENSE). Este projeto não inclui código proprietário do Auto-Subs; o backend deles é acessado apenas por HTTP com a chave do próprio usuário.
