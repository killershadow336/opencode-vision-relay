import { describe, expect, it, vi } from "vitest"
import { resolveOptions } from "../options.js"
import {
  DEFAULT_GEMINI_ENDPOINT,
  DEFAULT_OPENAI_ENDPOINT,
  USER_AGENT,
  baseUrlToEndpoint,
  resolveProvider,
  transportOptions,
} from "../providers.js"
import type { ProviderSpec } from "../providers.js"

const env = (): NodeJS.ProcessEnv => ({})
const noLog = (): void => {}

describe("resolveProvider — built-in gemini (default)", () => {
  const options = resolveOptions({}, env())
  const spec = resolveProvider(options, env(), { log: noLog })

  it("usa el endpoint y la key de Google AI Studio", () => {
    expect(spec.type).toBe("gemini")
    expect(spec.endpoint).toBe(DEFAULT_GEMINI_ENDPOINT)
    expect(spec.apiKeyEnv).toBe("GOOGLE_AI_STUDIO_API_KEY")
    expect(spec.apiKeyFile).toContain("vision-relay.key")
    expect(spec.model).toBe("gemini-3.6-flash")
  })

  it("respeta VISION_MODEL y los overrides top-level", () => {
    const options = resolveOptions({ model: "gemini-3.6-flash-large", endpoint: "https://custom.example/v1/chat/completions" }, env())
    const spec = resolveProvider(options, { VISION_MODEL: "ignored-when-override" }, { log: noLog })
    expect(spec.model).toBe("gemini-3.6-flash-large")
    expect(spec.endpoint).toBe("https://custom.example/v1/chat/completions")
  })

  it("respeta VISION_MODEL del entorno cuando no hay override", () => {
    const options = resolveOptions({}, env())
    const spec = resolveProvider(options, { VISION_MODEL: "gemini-x" }, { log: noLog })
    expect(spec.model).toBe("gemini-x")
  })
})

describe("resolveProvider — openai genérico", () => {
  it("usa el endpoint de OpenAI y OPENAI_API_KEY por defecto", () => {
    const options = resolveOptions({ provider: "openai" }, env())
    const spec = resolveProvider(options, env(), { log: noLog })
    expect(spec.type).toBe("openai")
    expect(spec.endpoint).toBe(DEFAULT_OPENAI_ENDPOINT)
    expect(spec.apiKeyEnv).toBe("OPENAI_API_KEY")
    expect(spec.model).toBe("gpt-4o")
  })

  it("respeta OPENAI_MODEL y percibe overrides de model/endpoint", () => {
    const options = resolveOptions({ provider: "openai", model: "gpt-4o" }, env())
    const spec = resolveProvider(options, { OPENAI_MODEL: "gpt-4.1" }, { log: noLog })
    expect(spec.model).toBe("gpt-4o")
    const noOverride = resolveProvider(resolveOptions({ provider: "openai" }, env()), { OPENAI_MODEL: "gpt-4.1" }, { log: noLog })
    expect(noOverride.model).toBe("gpt-4.1")
  })
})

describe("resolveProvider — proveedores personalizados", () => {
  it("convierte baseUrl en endpoint /chat/completions", () => {
    const options = resolveOptions(
      { provider: "ollama", providers: { ollama: { type: "openai", baseUrl: "http://localhost:11434/v1", model: "llava" } } },
      env(),
    )
    const spec = resolveProvider(options, env(), { log: noLog })
    expect(spec.endpoint).toBe("http://localhost:11434/v1/chat/completions")
    expect(spec.model).toBe("llava")
    expect(spec.apiKeyEnv).toBe("OPENAI_API_KEY")
  })

  it("permite key propia (apiKeyEnv/apiKeyFile) y visionPrompt", () => {
    const options = resolveOptions(
      {
        provider: "groq",
        providers: {
          groq: {
            type: "openai",
            baseUrl: "https://api.groq.com/openai",
            model: "llama-3.2-90b-vision-preview",
            apiKeyEnv: "GROQ_API_KEY",
            visionPrompt: "Describe the terminal screenshot.",
          },
        },
      },
      env(),
    )
    const spec = resolveProvider(options, env(), { log: noLog })
    expect(spec.endpoint).toBe("https://api.groq.com/openai/chat/completions")
    expect(spec.apiKeyEnv).toBe("GROQ_API_KEY")
    expect(spec.visionPrompt).toBe("Describe the terminal screenshot.")
  })

  it("permite sobrescribir un built-in mediante providers.<name>", () => {
    const options = resolveOptions(
      { provider: "gemini", providers: { gemini: { model: "gemini-3.6-pro" } } },
      env(),
    )
    const spec = resolveProvider(options, env(), { log: noLog })
    expect(spec.type).toBe("gemini")
    expect(spec.model).toBe("gemini-3.6-pro")
    expect(spec.endpoint).toBe(DEFAULT_GEMINI_ENDPOINT)
  })

  it("cae a gemini con warning para nombres no configurados", () => {
    const log = vi.fn()
    const options = resolveOptions({ provider: "nope" }, env())
    const spec = resolveProvider(options, env(), { log })
    expect(spec.type).toBe("gemini")
    expect(log).toHaveBeenCalledWith("error", expect.stringContaining("nope"))
  })
})

describe("helpers", () => {
  it("baseUrlToEndpoint normaliza URLs", () => {
    expect(baseUrlToEndpoint("https://api.groq.com/openai/")).toBe("https://api.groq.com/openai/chat/completions")
    expect(baseUrlToEndpoint("http://localhost:11434/v1")).toBe("http://localhost:11434/v1/chat/completions")
    expect(baseUrlToEndpoint("https://x.test/chat/completions")).toBe("https://x.test/chat/completions")
  })

  it("transportOptions ensambla todo el cliente (spec + global + apiKey)", () => {
    const spec: ProviderSpec = resolveProvider(resolveOptions({ provider: "openai", model: "gpt-4o" }, env()), env())
    const transport = transportOptions(spec, "sk-123", resolveOptions({ timeoutMs: 1234, maxRetries: 1, retryDelayMs: 7 }, env()))
    expect(transport).toEqual({
      model: "gpt-4o",
      endpoint: DEFAULT_OPENAI_ENDPOINT,
      apiKey: "sk-123",
      timeoutMs: 1234,
      maxTokens: 2048,
      visionPrompt: expect.stringContaining("You are the vision"),
      maxRetries: 1,
      retryDelayMs: 7,
    })
  })
})
describe("transportOptions — OpenCode Go", () => {
  const build = (target: { baseUrl?: string; endpoint?: string }, sessionID?: string) => {
    const options = resolveOptions({ provider: "p", providers: { p: { type: "openai", ...target } } }, env())
    return transportOptions(resolveProvider(options, env(), { log: noLog }), "sk", options, sessionID)
  }

  it.each([
    "https://opencode.ai/zen/go/v1",
    "https://opencode.ai/zen/go",
    "https://opencode.ai/inference/go/v1",
    "https://opencode.ai/inference/go",
    "https://opencode.ai/inference/go/openai/v1",
  ])("envía el session ID actual y un user agent propio a %s", (baseUrl) => {
    expect(USER_AGENT).toMatch(/^opencode2-vision-relay\/\d+\.\d+\.\d+$/)
    expect(build({ baseUrl }, "ses_123").headers).toEqual({
      "x-opencode-session": "ses_123",
      "User-Agent": USER_AGENT,
    })
  })

  it("también cubre un endpoint completo bajo /inference/go/", () => {
    const target = { endpoint: "https://opencode.ai/inference/go/openai/v1/chat/completions" }
    const headers = build(target, "ses_123").headers
    expect(headers).toEqual({
      "x-opencode-session": "ses_123",
      "User-Agent": USER_AGENT,
    })
  })

  it("usa un ID estable cuando no hay sesión", () => {
    const first = build({ baseUrl: "https://opencode.ai/zen/go/v1" }).headers?.["x-opencode-session"]
    expect(first).toBeTruthy()
    expect(build({ baseUrl: "https://opencode.ai/inference/go/v1" }).headers?.["x-opencode-session"]).toBe(first)
  })

  it.each([
    "https://api.openai.com/v1",
    "https://opencode.ai/inference/v1",
    "https://opencode.ai/zen/v1",
    "https://opencode.ai/zen/go-other/v1",
    "https://opencode.ai.evil.test/zen/go/v1",
    "https://opencode.ai.evil.test/inference/go/v1",
    "https://evil.test/opencode.ai/inference/go/v1",
  ])("no añade cabeceras a otros proveedores (%s)", (baseUrl) => {
    expect(build({ baseUrl }, "ses_123").headers).toBeUndefined()
  })
})

describe("transportOptions — cabeceras personalizadas", () => {
  const buildSpec = (raw: Record<string, unknown>) => {
    const options = resolveOptions(raw as never, env())
    return { options, spec: resolveProvider(options, env(), { log: noLog }) }
  }

  it("fusiona cabeceras globales y del proveedor (las del proveedor ganan)", () => {
    const { options, spec } = buildSpec({
      provider: "p",
      headers: { "X-Global": "g", "X-Both": "global" },
      providers: {
        p: {
          type: "openai",
          baseUrl: "https://api.example.test/v1",
          headers: { "X-Provider": "p", "X-Both": "provider" },
        },
      },
    })
    expect(transportOptions(spec, "sk", options).headers).toEqual({
      "X-Global": "g",
      "X-Both": "provider",
      "X-Provider": "p",
    })
  })

  it("ignora cabeceras reservadas y valores que no son string", () => {
    const { options, spec } = buildSpec({
      provider: "p",
      headers: {
        Authorization: "Bearer evil",
        "Content-Type": "text/plain",
        Host: "evil.test",
        "X-Ok": "1",
        "X-Num": 2,
      },
      providers: { p: { type: "openai", baseUrl: "https://api.example.test/v1" } },
    })
    expect(transportOptions(spec, "sk", options).headers).toEqual({ "X-Ok": "1" })
  })

  it("combina cabeceras de OpenCode Go con las personalizadas", () => {
    const { options, spec } = buildSpec({
      provider: "opencode-go",
      headers: { "X-Gateway": "gw" },
      providers: {
        "opencode-go": {
          type: "openai",
          baseUrl: "https://opencode.ai/inference/go/openai/v1",
          headers: { "X-Custom": "c" },
        },
      },
    })
    expect(transportOptions(spec, "sk", options, "ses_1").headers).toEqual({
      "x-opencode-session": "ses_1",
      "User-Agent": USER_AGENT,
      "X-Gateway": "gw",
      "X-Custom": "c",
    })
  })
})
