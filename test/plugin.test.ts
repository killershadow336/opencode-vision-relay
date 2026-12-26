import { afterEach, describe, expect, it, vi } from "vitest"
import { mkdtempSync, readFileSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import plugin from "../index.js"
import type { ContentPart } from "../images.js"
import type { FetchLike } from "../openai.js"
import { USER_AGENT } from "../providers.js"

const PNG_BASE64 = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=="

type ContextHook = (event: {
  sessionID: string
  model: { providerID: string; id: string }
  messages: { content: ContentPart[] }[]
}) => Promise<void> | void

const dispose = async (): Promise<void> => {}

/** Current OpenCode V2 plugin context (ctx.model / ctx.provider). */
const modernCtx = (options: Record<string, unknown>) => ({
  options,
  model: {
    list: async () => ({
      data: [{ providerID: "p", id: "m", capabilities: { input: ["text"] } }],
    }),
  },
  provider: { list: async () => ({ data: [] }) },
  session: { hook: async () => ({ dispose }) },
  aisdk: { hook: async () => ({ dispose }) },
})

/** Early OpenCode V2 beta plugin context (ctx.catalog.*). */
const legacyCtx = (options: Record<string, unknown>) => ({
  options,
  catalog: {
    model: {
      list: async () => ({
        data: [{ providerID: "p", modelID: "m", capabilities: { input: ["text"] } }],
      }),
    },
    provider: { list: async () => ({ data: [] }) },
  },
  session: { hook: async () => ({ dispose }) },
  aisdk: { hook: async () => ({ dispose }) },
})

/** Current @opencode/ai media part shape: { type: "media", media: Media.Asset }. */
const assetImagePart = (): ContentPart => {
  const bytes = Uint8Array.from(Buffer.from(PNG_BASE64, "base64"))
  return {
    type: "media",
    media: {
      mediaType: "image/png",
      source: { type: "bytes", data: bytes, mediaType: "image/png" },
      inline: () => ({
        mediaType: "image/png",
        base64: PNG_BASE64,
        dataUrl: `data:image/png;base64,${PNG_BASE64}`,
      }),
    },
  }
}

const captureFetch = () => {
  const fetchMock = vi.fn<FetchLike>(
    async () =>
      new Response(JSON.stringify({ choices: [{ message: { content: "una captura" } }] }), { status: 200 }),
  )
  vi.stubGlobal("fetch", fetchMock)
  return fetchMock
}

afterEach(() => {
  vi.unstubAllGlobals()
  delete process.env.GO_KEY
})

describe("debug trace", () => {
  it("solo escribe en debugLogFile con debug=true y redacta secretos", async () => {
    const dir = mkdtempSync(join(tmpdir(), "vision-relay-"))
    const traceFile = join(dir, "trace.log")
    try {
      const ctx = modernCtx({
        debug: true,
        debugLogFile: traceFile,
        provider: "p",
        providers: {
          p: {
            type: "openai",
            baseUrl: "https://api.example.test/v1",
            apiKey: "sk-secret-value",
            headers: { Authorization: "Bearer secret-header" },
          },
        },
      })
      const cleanup = await plugin.setup(ctx as never)
      await cleanup?.()
      const content = readFileSync(traceFile, "utf8")
      expect(content).toContain("[boot]")
      expect(content).toContain("[redacted]")
      expect(content).not.toContain("sk-secret-value")
      expect(content).not.toContain("secret-header")
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it("no escribe trace cuando debug=false", async () => {
    const dir = mkdtempSync(join(tmpdir(), "vision-relay-"))
    const traceFile = join(dir, "trace.log")
    try {
      const ctx = modernCtx({ debug: false, debugLogFile: traceFile })
      const cleanup = await plugin.setup(ctx as never)
      await cleanup?.()
      expect(() => readFileSync(traceFile, "utf8")).toThrow()
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})

describe("plugin context hook — OpenCode Go", () => {
  const goOptions = {
    provider: "opencode-go",
    providers: {
      "opencode-go": {
        type: "openai",
        baseUrl: "https://opencode.ai/inference/go/openai/v1",
        model: "glm-5.3-flash",
        apiKeyEnv: "GO_KEY",
      },
    },
    maxRetries: 0,
  }

  const expectGoHeaders = (fetchMock: ReturnType<typeof captureFetch>) => {
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [url, init] = fetchMock.mock.calls[0]!
    expect(url).toBe("https://opencode.ai/inference/go/openai/v1/chat/completions")
    expect(init!.headers).toMatchObject({
      "x-opencode-session": "ses_ctx_123",
      "User-Agent": USER_AGENT,
      "Content-Type": "application/json",
      Authorization: "Bearer sk-go",
    })
  }

  it("pasa event.sessionID a x-opencode-session con la API actual (media part con Asset)", async () => {
    process.env.GO_KEY = "sk-go"
    const fetchMock = captureFetch()
    let contextHook: ContextHook | undefined
    const ctx = {
      ...modernCtx(goOptions),
      session: {
        hook: async (name: string, handler: ContextHook) => {
          if (name === "context") contextHook = handler
          return { dispose }
        },
      },
    }

    const cleanup = await plugin.setup(ctx as never)
    try {
      expect(contextHook).toBeDefined()
      const messages = [{ content: [{ type: "text", text: "Mira esta captura:" }, assetImagePart()] }]

      await contextHook!({ sessionID: "ses_ctx_123", model: { providerID: "p", id: "m" }, messages })

      expectGoHeaders(fetchMock)
      const replacement = messages[0]!.content[1] as { type: string; text?: string }
      expect(replacement).toMatchObject({ type: "text" })
      expect(replacement.text).toContain("una captura")
    } finally {
      await cleanup?.()
    }
  })

  it("sigue funcionando con el contexto beta anterior (ctx.catalog) y media part plano", async () => {
    process.env.GO_KEY = "sk-go"
    const fetchMock = captureFetch()
    let contextHook: ContextHook | undefined
    const ctx = {
      ...legacyCtx(goOptions),
      session: {
        hook: async (name: string, handler: ContextHook) => {
          if (name === "context") contextHook = handler
          return { dispose }
        },
      },
    }

    const cleanup = await plugin.setup(ctx as never)
    try {
      expect(contextHook).toBeDefined()
      const messages = [
        {
          content: [
            { type: "text", text: "Mira esta captura:" },
            { type: "media", mediaType: "image/png", data: PNG_BASE64 },
          ],
        },
      ]

      await contextHook!({ sessionID: "ses_ctx_123", model: { providerID: "p", id: "m" }, messages })

      expectGoHeaders(fetchMock)
      const replacement = messages[0]!.content[1] as { type: string; text?: string }
      expect(replacement).toMatchObject({ type: "text" })
      expect(replacement.text).toContain("una captura")
    } finally {
      await cleanup?.()
    }
  })

  it("no interviene si el modelo ya declara soporte de imagen en el catálogo actual", async () => {
    process.env.GO_KEY = "sk-go"
    const fetchMock = captureFetch()
    let contextHook: ContextHook | undefined
    const ctx = {
      ...modernCtx(goOptions),
      model: {
        list: async () => ({
          data: [{ providerID: "p", id: "m", capabilities: { input: ["text", "image"] } }],
        }),
      },
      session: {
        hook: async (name: string, handler: ContextHook) => {
          if (name === "context") contextHook = handler
          return { dispose }
        },
      },
    }

    const cleanup = await plugin.setup(ctx as never)
    try {
      const image = assetImagePart()
      const messages = [{ content: [image] }]
      await contextHook!({ sessionID: "ses_ctx_123", model: { providerID: "p", id: "m" }, messages })
      expect(fetchMock).not.toHaveBeenCalled()
      expect(messages[0]!.content[0]).toBe(image)
    } finally {
      await cleanup?.()
    }
  })
})
