# opencode2-vision-relay

[![npm version](https://img.shields.io/npm/v/opencode2-vision-relay?label=npm&logo=npm)](https://www.npmjs.com/package/opencode2-vision-relay)
[![License: MIT](https://img.shields.io/badge/license-MIT-green.svg)](LICENSE)
[![Node.js >= 20](https://img.shields.io/badge/node-%3E%3D20-339933?logo=node.js&logoColor=white)](https://nodejs.org/)
[![OpenCode V2](https://img.shields.io/badge/OpenCode-V2-111111)](https://opencode.ai/)

[Español](README.md) · **English**

> 🧩 Native **OpenCode V2** plugin that gives vision to text-only models.

You attach an image and the plugin sends it to the **vision provider** of your
choice (**Gemini** by default, OpenCode Go, or any OpenAI-compatible API:
OpenAI, Groq, OpenRouter, Ollama, LM Studio…). The main model receives a
detailed text description before answering. That way **any text-only model**
can "see" the image. If the model already supports images, the plugin stays out
of the way.

```text
📎 User attaches an image
        │
        ▼
🧩 OpenCode V2 — context hook (before dispatch)
        │
        ▼
👁️ Plugin detects image/* media parts  ──►  only if the active model does NOT support images
        │
        ▼
📡 Vision provider (Gemini / OpenAI-compatible / OpenCode Go / custom)
        │
        ▼
📝 [IMAGE 1 ANALYSIS] … [/IMAGE 1 ANALYSIS]
        │
        ▼
💬 Text-only model receives text only and answers
```

## ✨ Highlights

- ✅ **Multi-provider**: Gemini (default), generic OpenAI-compatible, custom providers, and **OpenCode Go**.
- ✅ **Auto-resize**: oversized PNG/JPEG screenshots are downscaled before sending (lower latency and cost).
- ✅ **Acts only when needed**: if the active model already supports images, the request is left untouched.
- ✅ **No hacks**: does not modify OpenCode, no external proxy, does not alter the saved conversation.
- ✅ **Failure-safe**: if the provider fails, the image is replaced with a text notice instead of breaking the request.
- ✅ **Smart retries**: honors `Retry-After` on 429/503, adds jitter, and does not waste retries on timeouts.
- ✅ **Privacy**: keys are read from env/file and redacted from logs.

---

## 📋 Requirements

- OpenCode V2 (current `opencode` CLI). Tested with **2.6.7** and the current plugin API (`@opencode/plugin` 2.x). It also tolerates early V2 betas (`ctx.catalog` and flat media parts), though those versions are no longer maintained.
- Node.js >= 20 (to resolve the plugin dependencies).
- An API key for the chosen vision provider (Gemini has a free tier).

---

## 📦 Installation

### From npm (recommended)

```sh
npm install -g opencode2-vision-relay
```

Add the package to your `opencode.json` (global at `~/.config/opencode/opencode.json` or per project):

```jsonc
{
  "$schema": "https://opencode.ai/config.json",
  "plugins": ["opencode2-vision-relay"]
}
```

### From GitHub

```jsonc
{
  "$schema": "https://opencode.ai/config.json",
  "plugins": ["github:killershadow336/opencode-vision-relay"]
}
```

### From a local copy (fork / development)

```sh
git clone https://github.com/killershadow336/opencode-vision-relay.git
cd opencode-vision-relay
npm install
npm run build      # generates dist/
```

```jsonc
{
  "$schema": "https://opencode.ai/config.json",
  "plugins": [
    { "package": "./opencode-vision-relay", "options": {} }
  ]
}
```

> 💡 The local path points to the **package directory** (not `dist/index.js`):
> OpenCode V2 reads its `package.json` and loads the published `exports`. `dist/index.js`
> is the compiled artifact that entrypoint uses.

**Verify it loaded** (restart OpenCode first):

```sh
opencode api get /api/plugin
```

`opencode.vision-relay` should appear in the list.

---

## 🚀 Quick start with Gemini (5 minutes)

### 1 · Get an API key (free)

1. Go to **https://aistudio.google.com/apikey** and sign in with your Google account.
2. Click **Create API key** → pick a project (or create one).
3. Copy the key starting with **`AIza...`** and store it somewhere safe. **Do not commit it to any repo.**

### 2 · Configure the key

The plugin looks it up in this order: **environment variable → fallback file**. The file is the stable method: even if the OpenCode service restarts from another process, the plugin still finds the key.

**Recommended method — file:**

```sh
mkdir -p ~/.config/opencode
printf '%s' 'AIza...your-real-key' > ~/.config/opencode/vision-relay.key
```

**Alternative — environment variable:**

```sh
export GOOGLE_AI_STUDIO_API_KEY="AIza...your-real-key"
```

> 💡 On **native Windows** (PowerShell): `setx GOOGLE_AI_STUDIO_API_KEY "AIza..."`, then close and reopen the terminal.

**Test that the key works:**

```sh
curl -s "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer YOUR_API_KEY" \
  -d '{"model":"gemini-3.6-flash","messages":[{"role":"user","content":"say hi"}]}'
```

If you see a response with `"choices"`, the key works. ✅

> Optional: another Gemini model → `export VISION_MODEL="gemini-3.6-flash"` (already the default).

### 3 · Use it!

1. Open `opencode` and pick a **text-only** model (no vision).
2. **Attach an image** (drag the file or paste a screenshot).
3. Ask, for example: *"What error is shown in this screenshot?"*, *"Transcribe the text in this image"*, or *"Explain this diagram"*.
4. The model receives the provider's description and answers.

> With models that **already** support images (e.g. `opencode/mimo-v2.5-free`), the plugin stays silent and does nothing.

---

## 🔌 Choosing a provider (`provider`)

The plugin has two built-in families and also supports custom providers:

| `provider` | What it is | Default key |
| --- | --- | --- |
| `"gemini"` (default) | Google AI Studio, OpenAI-compatible endpoint | `GOOGLE_AI_STUDIO_API_KEY` |
| `"openai"` | Any OpenAI-compatible API (OpenAI, Groq, OpenRouter, Ollama…) | `OPENAI_API_KEY` |
| `"opencode-go"` (custom) | OpenCode Go (requires session headers; the plugin adds them automatically) | whatever you define, e.g. `OPENCODE_GO_API_KEY` |
| `<any name>` | Custom entry under `providers` | whatever you define |

### Example 1 — Gemini (default, no extra config)

```jsonc
{
  "plugins": [
    { "package": "opencode2-vision-relay", "options": {} }
  ]
}
```

### Example 2 — OpenAI

```jsonc
{
  "plugins": [
    {
      "package": "opencode2-vision-relay",
      "options": {
        "provider": "openai",
        "model": "gpt-4o"   // optional; defaults to gpt-4o
      }
    }
  ]
}
```

Key: `OPENAI_API_KEY` (env) or `~/.config/opencode/openai.key`.

### Example 3 — OpenCode Go (`/inference/go` or `/zen/go`)

OpenCode Go requires a custom `User-Agent` and a stable per-conversation
`x-opencode-session` header. **The plugin adds both automatically** for Go
endpoints on `opencode.ai`:

- `https://opencode.ai/zen/go/v1`
- `https://opencode.ai/inference/go/v1`
- `https://opencode.ai/inference/go/openai/v1`

```jsonc
{
  "plugins": [
    {
      "package": "opencode2-vision-relay",
      "options": {
        "provider": "opencode-go",
        "providers": {
          "opencode-go": {
            "type": "openai",
            "baseUrl": "https://opencode.ai/inference/go/openai/v1",
            "model": "glm-5.3-flash",
            "apiKeyEnv": "OPENCODE_GO_API_KEY"
          }
        }
      }
    }
  ]
}
```

> 🔐 Put the key in `OPENCODE_GO_API_KEY` or in a file and point `apiKeyFile`
> to it (for example `~/.config/opencode/opencode-go.key`).

### Example 4 — Ollama (local, no API key)

```jsonc
{
  "plugins": [
    {
      "package": "opencode2-vision-relay",
      "options": {
        "provider": "ollama",
        "providers": {
          "ollama": {
            "type": "openai",
            "baseUrl": "http://localhost:11434/v1",
            "model": "llava"
          }
        }
      }
    }
  ]
}
```

### Example 5 — Groq (custom baseUrl + key)

```jsonc
{
  "plugins": [
    {
      "package": "opencode2-vision-relay",
      "options": {
        "provider": "groq",
        "providers": {
          "groq": {
            "type": "openai",
            "baseUrl": "https://api.groq.com/openai",
            "model": "llama-3.2-90b-vision-preview",
            "apiKeyEnv": "GROQ_API_KEY"
          }
        }
      }
    }
  ]
}
```

### Example 6 — Custom headers (own gateway)

You can send extra headers globally (`headers`) or per provider
(`providers.<name>.headers`). Provider headers take precedence over global ones.
`Authorization`, `Content-Type`, `Content-Length`, and `Host` are reserved and
ignored if you set them manually.

```jsonc
{
  "plugins": [
    {
      "package": "opencode2-vision-relay",
      "options": {
        "provider": "my-gateway",
        "headers": { "X-Team": "platform" },
        "providers": {
          "my-gateway": {
            "type": "openai",
            "baseUrl": "https://vision.my-company.internal/v1",
            "model": "gemini-3.6-flash",
            "apiKeyEnv": "VISION_GATEWAY_KEY",
            "headers": { "X-Route": "vision" }
          }
        }
      }
    }
  ]
}
```

> 💡 A custom provider is just **"openai" with its own defaults**: set
> `type: "openai"`, a `baseUrl` (`/chat/completions` is appended) or a full
> `endpoint`, the `model` you want, and optionally where to read the key.
> You can also override a built-in: `providers: { gemini: { model: "…" } }`.

---

## 🔑 Environment variables and key file

The plugin resolves the API key **on every request**: env var → fallback file.
The file makes things stable across service restarts.

| Provider | Default variable | Default file |
| --- | --- | --- |
| Gemini (default) | `GOOGLE_AI_STUDIO_API_KEY` | `~/.config/opencode/vision-relay.key` |
| Generic OpenAI | `OPENAI_API_KEY` | `~/.config/opencode/openai.key` |
| Custom / OpenCode Go | the `apiKeyEnv` you define | the `apiKeyFile` you define |

The plugin never prints keys to logs.

---

## ⚙️ Configuration (options)

| Option | Default | Description |
| --- | --- | --- |
| `enabled` | `true` | Turns the plugin off completely. |
| `provider` | `"gemini"` | Active provider: `"gemini"`, `"openai"`, or a name from `providers`. |
| `providers` | `{}` | Map name → config (`type`, `model`, `endpoint`/`baseUrl`, `apiKeyEnv`, `apiKeyFile`, `maxTokens`, `visionPrompt`, `headers`). |
| `headers` | `{}` | Extra HTTP headers for the active provider (merged with `providers.<name>.headers`). |
| `model` | per provider | Overrides the active provider's model (`gemini-3.6-flash` / `gpt-4o`). |
| `endpoint` | per provider | Overrides the full OpenAI-compatible endpoint. |
| `apiKeyEnv` | per provider | Overrides the key's env variable name. |
| `apiKeyFile` | per provider | Overrides the key's fallback file. |
| `timeoutMs` | `190000` | Per-image timeout (min 1000). Only bounds each image analysis; the main model stream is not cut by this value. |
| `maxTokens` | `2048` | `max_tokens` for the response (min 64). |
| `maxImagesPerMessage` | `10` | Max images analyzed per message; the rest are marked as skipped (min 1). |
| `maxImageBytes` | `15728640` (15 MiB) | Max decoded bytes per image; larger ones are skipped with a notice (min 1024). |
| `maxResizeWidth` | `2000` | Max width (px) sent to the provider; wider PNG/JPEG screenshots are **downscaled first** (huge latency/cost drop). `0` disables resizing. |
| `skipModels` | `[]` | Model IDs that are never processed (they already support images). |
| `alwaysProcessModels` | `[]` | Model IDs that are always processed, even if the catalog says they support images. |
| `processUnknownModels` | `true` | If the model is not in the catalog, process it anyway. |
| `visionPrompt` | built-in prompt | Exact prompt sent to the vision provider. |
| `cacheMaxEntries` | `256` | Per-session analysis cache entries. |
| `maxRetries` | `3` | Retries on 429/5xx (exponential backoff + jitter). Timeouts/aborts are not retried. |
| `retryDelayMs` | `1200` | Base backoff delay (doubles each attempt and adds jitter). If the provider sends `Retry-After`, it is honored (capped at 60s). |
| `debug` | `false` | Debug logs and file trace. Never prints keys (they are redacted). |
| `debugLogFile` | `~/.config/opencode/vision-relay.log` | Trace file when `debug: true`. |

---

## 🧠 How it behaves

1. **Only acts on images**: without `image/*` `media` parts, the provider is never called.
2. **Does not touch vision models**: detection uses your OpenCode **full model catalog** (`ctx.model.list()`) — any connected provider that declares `image`/`media` in `capabilities.input` is respected automatically. Models with no declared capabilities (or unknown) are processed anyway (`processUnknownModels`, default `true`), with `skipModels` as a manual override.
3. **Text-only models**: each image is analyzed (one call per image) and replaced *in place* with a text block:

   ```text
   [IMAGE 1 ANALYSIS]
   <structured analysis>
   [/IMAGE 1 ANALYSIS]
   ```

4. **Auto-resize**: PNG/JPEG images wider than `maxResizeWidth` are downscaled before sending — a full-screen screenshot is analyzed in seconds with enough quality to read text/UI. Other formats pass through untouched.
5. **The user's original text is preserved**: only `media` parts are replaced, never text parts.
6. **Multiple images**: numbered in order of appearance; each gets its own block.
7. **The saved conversation is not modified**: transformation happens only on the outgoing request to the model.
8. **Per-session cache**: the same image in later turns is not sent to the provider again.
9. **Clean errors**: if the provider fails, the image is replaced with an `ERROR: …` notice visible to the model; the plugin never throws into the dispatcher.
10. **Security**: the API key is only read from `process.env`/file; logs redact secrets and error bodies.

### How images are analyzed (including AI SDK models)

Analysis happens in a **context hook, before** model dispatch: images are sent
to the provider and, when done, the model request goes out with the
`[IMAGE N ANALYSIS]` blocks — **the model never receives image bytes**. There
is no reasoning panel while analyzing: the wait is silent and depends on the
provider (usually seconds per image). `timeoutMs` bounds each image analysis;
the final model stream is not interrupted even if an image takes longer (that
image is marked `ERROR: …` and the rest continues).

---

## 🛠️ Troubleshooting

| Problem | Solution |
| --- | --- |
| `GOOGLE_AI_STUDIO_API_KEY is not set` | Neither the env var nor `~/.config/opencode/vision-relay.key` has the key. Use the file method (fast and stable). |
| Plugin asks for the key again after restart | The key file is re-read on every request; check that it exists and contains only the key. |
| `opencode.vision-relay` does not appear in `/api/plugin` | `opencode service restart`; if it still does not appear, enable `debug: true` and check `debugLogFile`. When developing, run `npm run build` before loading the plugin. |
| `HTTP 429` from the provider | Rate limit. The plugin honors `Retry-After`; if it persists, wait or lower `maxImagesPerMessage`. |
| `HTTP 401` | Invalid API key. Regenerate your provider key (e.g. in Google AI Studio). |
| `MissingSessionID` with OpenCode Go | Make sure you use a Go endpoint on `opencode.ai` (`/zen/go/...` or `/inference/go/...`). The plugin adds `x-opencode-session` and `User-Agent` automatically. |
| Image is not analyzed | Check the format (PNG/JPEG/GIF/WebP) and that it does not exceed `maxImageBytes` (15 MiB by default). |
| Analysis takes too long | Lower `maxResizeWidth` (default 2000) to send fewer pixels; you can also lower `timeoutMs` if you prefer to fail fast. |

For detailed logs: `{ "options": { "debug": true } }` prints `[vision-relay]`
lines and writes the trace to `debugLogFile` (default
`~/.config/opencode/vision-relay.log`), redacting keys and headers.

---

## 🗑️ Uninstall

1. Remove the plugin entry from `opencode.json` (or the `plugins` key).
2. Optional: `npm uninstall -g opencode2-vision-relay` or delete the folder.
3. Restart OpenCode. The `/api/plugin` list no longer includes it.

---

## ⚠️ Limitations

- **Plugin API**: compatible with the current OpenCode V2 API (`@opencode/plugin` 2.x; tested with OpenCode **2.6.7**). The contract this plugin uses is typed locally in `opencode.ts`, with no runtime dependency on `@opencode/plugin`; the only production dependencies are `jpeg-js` and `pngjs`. Early V2 betas that used `ctx.catalog` and flat media parts still work for compatibility, but are no longer maintained. **OpenCode V1 (`@opencode-ai/plugin` 1.x) is not supported.**
- **Images**: OpenCode V2 turns attached `image/png`, `image/jpeg`, `image/gif`, and `image/webp` files into `media` parts (`Media.Asset`). Other formats follow OpenCode's standard flow. Remote (`url`) or reference (`ref`) image sources that cannot be read are replaced with an error notice so no raw image bytes reach the text-only model.
- **Cost**: each new image consumes one provider call (the per-session cache avoids re-analysis on later turns).
- **AI SDK defensive path**: if OpenCode ever routes images through the `aisdk.language` hook, that hook does not receive a `sessionID`; it falls back to a process-stable session ID. The main (`context`) path forwards the real `sessionID`.
- The plugin processes images present in **any** dispatch with the active model (including previous conversation if the model is text-only), always within the configured limits.

---

## 📄 License

MIT — see [LICENSE](LICENSE).

## 🧑‍💻 Development and contributing

Want to test more deeply, report a bug, or publish a new version?
Tests (`npm test`), typecheck, build, architecture, and release process are in
[`CONTRIBUTING.md`](https://github.com/killershadow336/opencode-vision-relay/blob/main/CONTRIBUTING.md).

---

[🇪🇸 Leer este README en español](README.md)
