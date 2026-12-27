# Contributing / Development

[Español](CONTRIBUTING.md) · **English**

Documentation for anyone cloning the repo, working on the plugin, or publishing
a new version. To **use** the plugin, see [`README.en.md`](README.en.md).

---

## Setup

```sh
git clone https://github.com/killershadow336/opencode-vision-relay.git
cd opencode-vision-relay
npm install
```

> `dist/` is in `.gitignore` — it is never committed. It is generated when publishing (see below).

## Commands

| Command | What it does |
| --- | --- |
| `npm run typecheck` | `tsc --noEmit` — type-check only |
| `npm test` | Vitest — full suite (relay, providers, resize, live, plugin) |
| `npm run build` | `tsc -p tsconfig.build.json` → `dist/` (JS + `.d.ts`) |
| `npm pack --dry-run` | Previews the publish tarball |
| `npm publish` | Publishes to the registry (runs `prepack` first) |

After any `.ts` change: **run `npm run build` before testing the plugin** in
OpenCode. To load it locally, point `plugins` at the repo **directory**
(OpenCode reads its `package.json` and resolves `exports` → `dist/index.js`):

```jsonc
{ "plugins": [{ "package": "C:/path/to/opencode-vision-relay", "options": {} }] }
```

## Architecture

```
index.ts      → entrypoint: plugin `{ id, setup }` + context hooks + aisdk.language
                (current API: ctx.model / ctx.provider / ctx.session / ctx.aisdk;
                 fallback to ctx.catalog for early V2 betas)
opencode.ts   → structural types for the OpenCode V2 plugin contract
                (no runtime dependency on @opencode/plugin)
live.ts       → defensive streaming wrapper for text-only AI SDK models
                (in current OpenCode it never receives images; the context
                 hook always does the relay)
relay.ts      → replaces image media parts with text analyses (context hook)
options.ts    → options parsing/validation (resolveOptions)
providers.ts  → resolves the active provider (gemini/openai/custom) + transportOptions
openai.ts     → generic OpenAI-compatible transport (analyze/stream, retries, timeouts)
resize.ts     → PNG/JPEG downscale (area-average) before sending
images.ts     → structural message/part types + media part extraction
                (current Media.Asset and legacy flat shape) / data URIs / bytes
image-libs.d.ts → types for pngjs and jpeg-js
test/         → Vitest suites per module
```

Flow of an image: `index.ts` (context hook) → `relay.ts` → `resize.ts`
(optional) → `providers.ts` → `openai.ts` → `[IMAGE N ANALYSIS]` block that
replaces the original media part. On AI SDK models it goes through `live.ts`.

## Adding a provider

Providers are just **"openai" with their own defaults** (`type`, `baseUrl`/
`endpoint`, `model`, `apiKeyEnv`, `apiKeyFile`). Adding a new one is
configuration, not code:

1. In the user's `opencode.json`: `options.providers.<name> = { type:
   "openai", baseUrl/endpoint, model, ... }`.
2. `providers.ts` resolves the name from `options` with a fallback and warning;
   there is no specific transport to write because `openai.ts` is generic.

Only touch `openai.ts`/`providers.ts` if you want **another transport type**
(non OpenAI-compatible).

## Adding an option

1. `options.ts`: add the new field (with its default) + parse it in
   `resolveOptions` (num/str/bool/optStr depending on the type).
2. Pass it along where relevant (`providers.ts`, `relay.ts`, `live.ts`, `openai.ts`).
3. Document it in the options table of `README.md` and `README.en.md`.

## Tests

Suites live in `test/`. Add cases for your change and run `npm test`.
Vitest 5 requires Node **22.12+** for development (the plugin runtime still
supports Node ≥ 20). `npm audit` must stay at **0 vulnerabilities**; the only
production dependencies are `jpeg-js` and `pngjs`. Make sure `prepack`
(clean → build → test) passes on every publish: if it fails, the package is
not packed.

## Publishing a version

npm requires a **new version** for the registry to reflect changes (README, etc.).

```sh
npm version patch    # or minor/major → bump, commit, and tag vX.Y.Z
git push origin main --tags
npm publish          # interactive: asks for your npm security key (WebAuthn 2FA)
```

- `prepack` runs `clean && build && test` before packing (75+ cases).
- Publishing is **interactive**: run it from your terminal, and npm will prompt
  you to confirm with your security key/passkey (Bitwarden, Windows Hello,
  YubiKey…).
- Verify at the end: `npm view opencode2-vision-relay version`.

## Debugging

- `"options": { "debug": true }` → `[vision-relay]` logs in OpenCode's output
  (provider, model, number of images, cache hits). It never prints keys.
- For plugin loading issues, restart the service
  (`opencode service restart`), check the server log, and verify with
  `opencode api get /api/plugin` that `opencode.vision-relay` appears.

## Maintenance notes

- The `pluginId` is `opencode.vision-relay`. The plugin implements the current
  OpenCode V2 contract (tested with OpenCode **2.6.7**; `@opencode/plugin` 2.x)
  through local structural types in `opencode.ts`. There is no runtime
  dependency on `@opencode/plugin`: the host only needs the exported
  `{ id, setup }` object. If OpenCode changes the contract, update
  `opencode.ts` + tests and re-run the real check before publishing.
- The code tolerates early V2 betas (`ctx.catalog` and flat media parts
  `{ type: "media", mediaType, data }`) through runtime detection. This is not
  an officially supported API; if a future beta breaks something, a fix is not
  guaranteed.
- OpenCode V1 (`@opencode-ai/plugin` 1.x) is not supported: its hooks and
  message shape are different. Supporting it would require a separate V1
  adapter.
- Keys are only read from `process.env` or the fallback file
  (`~/.config/opencode/*.key`); never hardcode a key in code or tests.
