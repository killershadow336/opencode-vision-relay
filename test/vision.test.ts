import { describe, expect, it, vi } from "vitest"
import type { ContentPart } from "../images.js"
import { analyzeImage, parseRetryAfterMs, streamImage, type FetchLike } from "../openai.js"
import { USER_AGENT } from "../providers.js"
import { byteSizeOf, collectImageParts, imageDataOf, imageMimeOf, toDataUri } from "../images.js"
import { resolveOptions } from "../options.js"
import { buildAnalysisPart, relayImages, replaceMediaWithNotice } from "../relay.js"

type TestMessage = { content: ContentPart[] }

const text = (value: string): ContentPart => ({ type: "text", text: value })
const media = (mediaType: string, data: string): ContentPart => ({ type: "media", mediaType, data })

const PNG_BASE64 = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=="

const options = resolveOptions({}, {})
const noopLog = (): void => {}

const messageWithImages = (count: number): TestMessage[] => [
  { content: [text("Analiza esto:"), ...Array.from({ length: count }, () => media("image/png", PNG_BASE64))] },
]

describe("A) mensaje sin imagen → Gemini NO es llamado", () => {
  it("no llama a analyze y devuelve stats vacías", async () => {
    const analyze = vi.fn(async () => "should not be called")
    const messages = [{ content: [text("hola"), text("sin imágenes")] }]

    const stats = await relayImages(messages, { options, analyze, log: noopLog })

    expect(stats).toEqual({ total: 0, analyzed: 0, tooLarge: 0, overLimit: 0, failed: 0 })
    expect(analyze).not.toHaveBeenCalled()
    expect(messages[0]!.content).toHaveLength(2)
  })
})

describe("B) mensaje con una imagen → Gemini recibe la imagen y DeepSeek recibe la descripción", () => {
  it("llama a analyze con la data URI, reemplaza la imagen y conserva el texto", async () => {
    const analyze = vi.fn(async (dataUri: string) => {
      expect(dataUri).toMatch(/^data:image\/png;base64,/)
      return "Tipo de imagen: captura de pantalla\nTexto visible: console.log('hola')\n"
    })
    const messages = messageWithImages(1)

    const stats = await relayImages(messages, { options, analyze, log: noopLog })

    expect(analyze).toHaveBeenCalledTimes(1)
    expect(stats).toMatchObject({ total: 1, analyzed: 1, failed: 0 })
    const parts = messages[0]!.content
    expect(parts).toHaveLength(2)
    expect(parts[0]).toEqual(text("Analiza esto:"))
    expect(parts[1]).toMatchObject({ type: "text" })
    const body = (parts[1] as { text: string }).text
    expect(body).toContain("[IMAGE 1 ANALYSIS]")
    expect(body).toContain("[/IMAGE 1 ANALYSIS]")
    expect(body).toContain("console.log('hola')")
    expect(body).not.toContain(PNG_BASE64)
  })
})

describe("C) mensaje con 2+ imágenes → todas procesadas y separadas", () => {
  it("llama a analyze por cada imagen y genera bloques numerados e independientes", async () => {
    const uris: string[] = []
    const analyze = vi.fn(async (dataUri: string) => {
      uris.push(dataUri)
      return `Análisis de imagen ${uris.length}`
    })
    const distinct = (suffix: string) => `data:image/png;base64,${Buffer.from(suffix).toString("base64")}`
    const messages: TestMessage[] = [
      { content: [text("Analiza esto:"), media("image/png", PNG_BASE64)] },
      { content: [media("image/png", distinct("a"))] },
      { content: [media("image/jpeg", distinct("b"))] },
    ]

    const stats = await relayImages(messages, { options, analyze, log: noopLog })

    expect(analyze).toHaveBeenCalledTimes(3)
    expect(new Set(uris).size).toBe(3)
    expect(stats.analyzed).toBe(3)
    const first = messages[0]!.content
    expect(first).toHaveLength(2)
    expect((first[1] as { text: string }).text).toContain("[IMAGE 1 ANALYSIS]")
    expect((first[1] as { text: string }).text).toContain("Análisis de imagen 1")
    expect((messages[1]!.content[0] as { text: string }).text).toContain("[IMAGE 2 ANALYSIS]")
    expect((messages[1]!.content[0] as { text: string }).text).toContain("Análisis de imagen 2")
    expect((messages[2]!.content[0] as { text: string }).text).toContain("[IMAGE 3 ANALYSIS]")
    expect((messages[2]!.content[0] as { text: string }).text).toContain("Análisis de imagen 3")
  })
})

describe("D) Gemini devuelve error → OpenCode no se rompe", () => {
  it("no lanza y sustituye la imagen por un aviso de error", async () => {
    const analyze = vi.fn(async () => {
      throw new Error("Gemini HTTP 429")
    })
    const messages = messageWithImages(1)

    const stats = await relayImages(messages, { options, analyze, log: noopLog })

    expect(stats).toMatchObject({ total: 1, analyzed: 1, failed: 1 })
    const replacement = messages[0]!.content[1] as { text: string }
    expect(replacement.text).toContain("ERROR")
    expect(replacement.text).toContain("Gemini HTTP 429")
    expect(replacement.text).toContain("[IMAGE 1 ANALYSIS]")
  })

  it("no propaga errores inesperados del analizador", async () => {
    const analyze = vi.fn(async () => {
      throw new TypeError("boom")
    })
    await expect(relayImages(messageWithImages(1), { options, analyze, log: noopLog })).resolves.toMatchObject({
      failed: 1,
    })
  })
})

describe("limites", () => {
  it("omite imágenes que superan maxImageBytes", async () => {
    const analyze = vi.fn(async () => "ok")
    const small = resolveOptions({ maxImageBytes: 1024 }, {})
    const big = PNG_BASE64.repeat(30)
    const messages: TestMessage[] = [{ content: [media("image/png", big)] }]

    const stats = await relayImages(messages, { options: small, analyze, log: noopLog })

    expect(analyze).not.toHaveBeenCalled()
    expect(stats).toMatchObject({ tooLarge: 1, analyzed: 0 })
    const replacement = messages[0]!.content[0] as { text: string }
    expect(replacement.text).toContain("se omitió porque supera el tamaño máximo")
  })

  it("respeta maxImagesPerMessage y avisa de las omitidas", async () => {
    const analyze = vi.fn(async () => "ok")
    const limited = resolveOptions({ maxImagesPerMessage: 2 }, {})
    const messages = messageWithImages(3)

    const stats = await relayImages(messages, { options: limited, analyze, log: noopLog })

    expect(analyze).toHaveBeenCalledTimes(2)
    expect(stats).toMatchObject({ analyzed: 2, overLimit: 1 })
    const parts = messages[0]!.content
    expect((parts[1] as { text: string }).text).toContain("[IMAGE 1 ANALYSIS]")
    expect((parts[2] as { text: string }).text).toContain("[IMAGE 2 ANALYSIS]")
    expect((parts[3] as { text: string }).text).toContain("se superó el número máximo")
  })
})

describe("helpers", () => {
  it("buildAnalysisPart formatea el bloque solicitado", () => {
    const part = buildAnalysisPart(1, "Tipo de imagen: captura") as { text: string }
    expect(part.text).toBe("[IMAGE 1 ANALYSIS]\nTipo de imagen: captura\n[/IMAGE 1 ANALYSIS]")
  })

  it("toDataUri normaliza base64 y mantiene data URIs ya formadas", () => {
    expect(toDataUri({ type: "media", mediaType: "image/png", data: PNG_BASE64 })).toBe(
      `data:image/png;base64,${PNG_BASE64}`,
    )
    const raw = "abc123"
    expect(toDataUri({ type: "media", mediaType: "image/png", data: Buffer.from(raw) })).toBe(
      `data:image/png;base64,${Buffer.from(raw).toString("base64")}`,
    )
  })

  it("byteSizeOf estima el tamaño decodificado", () => {
    expect(byteSizeOf(PNG_BASE64)).toBe(Math.ceil((PNG_BASE64.length * 3) / 4))
    expect(byteSizeOf(new Uint8Array([1, 2, 3]))).toBe(3)
  })

  it("replaceMediaWithNotice sustituye imágenes pero no toca texto", () => {
    const messages: TestMessage[] = [{ content: [text("hola"), media("image/webp", PNG_BASE64)] }]
    const replaced = replaceMediaWithNotice(messages, "aviso")
    expect(replaced).toBe(1)
    expect(messages[0]!.content[1]).toEqual(text("aviso"))
  })

  it("extrae imágenes del media part actual (Media.Asset con source bytes/base64/inline)", () => {
    const bytes = Uint8Array.from(Buffer.from(PNG_BASE64, "base64"))
    const withBytes: ContentPart = {
      type: "media",
      media: { mediaType: "image/png", source: { type: "bytes", data: bytes, mediaType: "image/png" } },
    }
    const withBase64: ContentPart = {
      type: "media",
      media: { mediaType: "image/png", source: { type: "base64", data: PNG_BASE64, mediaType: "image/png" } },
    }
    const withInline: ContentPart = {
      type: "media",
      media: {
        mediaType: "image/png",
        source: { type: "url", url: "https://example.invalid/x.png", mediaType: "image/png" },
        inline: () => ({
          mediaType: "image/png",
          base64: PNG_BASE64,
          dataUrl: `data:image/png;base64,${PNG_BASE64}`,
        }),
      },
    }
    const remoteOnly: ContentPart = {
      type: "media",
      media: { mediaType: "image/png", source: { type: "url", url: "https://example.invalid/x.png", mediaType: "image/png" } },
    }

    expect(imageMimeOf(withBytes)).toBe("image/png")
    expect(imageDataOf(withBytes)).toEqual({
      mediaType: "image/png",
      dataUri: `data:image/png;base64,${PNG_BASE64}`,
      byteSize: byteSizeOf(bytes),
    })
    expect(imageDataOf(withBase64)?.dataUri).toBe(`data:image/png;base64,${PNG_BASE64}`)
    expect(imageDataOf(withInline)?.dataUri).toBe(`data:image/png;base64,${PNG_BASE64}`)
    expect(imageDataOf(remoteOnly)).toBeUndefined()

    const collected = collectImageParts([{ content: [withBytes, withBase64, withInline, remoteOnly] }])
    expect(collected.map((image) => image.byteSize > 0)).toEqual([true, true, true, false])
    expect(collected[3]!.dataUri).toBe("")
  })

  it("no deja una imagen ilegible (URL remota/ref) como media part crudo", async () => {
    const analyze = vi.fn(async () => "no debería llamarse")
    const remote: ContentPart = {
      type: "media",
      media: { mediaType: "image/png", source: { type: "url", url: "https://example.invalid/x.png" } },
    }
    const messages: TestMessage[] = [{ content: [remote] }]

    const stats = await relayImages(messages, { options, analyze, log: noopLog })

    expect(analyze).not.toHaveBeenCalled()
    expect(stats).toMatchObject({ total: 1, failed: 1, analyzed: 0 })
    expect(messages[0]!.content[0]).toMatchObject({ type: "text" })
    expect((messages[0]!.content[0] as { text: string }).text).toContain("no se pudo leer la imagen")
  })
})

describe("openai.ts — cliente OpenAI-compatible", () => {
  it("parsea respuestas con content en string", async () => {
    const fetchImpl = vi.fn<FetchLike>(async () =>
      new Response(JSON.stringify({ choices: [{ message: { content: "Texto visible: X" } }] }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    )
    const result = await analyzeImage(
      { model: "gemini-3.6-flash", endpoint: "https://example.com/chat/completions", apiKey: "sk-test", timeoutMs: 1000, maxTokens: 2048, visionPrompt: "p" },
      "data:image/png;base64,abc",
      fetchImpl,
    )
    expect(result).toBe("Texto visible: X")
    const init = fetchImpl.mock.calls[0]![1]
    expect(init).toBeDefined()
    const body = JSON.parse(init!.body as string)
    expect(body.model).toBe("gemini-3.6-flash")
    expect(body.messages[0].content[1]).toEqual({ type: "image_url", image_url: { url: "data:image/png;base64,abc" } })
    expect(init!.headers).toMatchObject({ Authorization: "Bearer sk-test" })
  })

  it("parsea respuestas con content en array de partes", async () => {
    const fetchImpl = vi.fn<FetchLike>(async () =>
      new Response(JSON.stringify({ choices: [{ message: { content: [{ type: "text", text: "a" }, { type: "text", text: "b" }] } }] }), {
        status: 200,
      }),
    )
    await expect(
      analyzeImage(
        { model: "gemini-3.6-flash", endpoint: "https://example.com", apiKey: "k", timeoutMs: 1000, maxTokens: 2048, visionPrompt: "p" },
        "data:image/png;base64,abc",
        fetchImpl,
      ),
    ).resolves.toBe("ab")
  })

  it("lanza ante un HTTP de error (no reintenta 401)", async () => {
    const fetchImpl = vi.fn<FetchLike>(async () => new Response("bad key", { status: 401 }))
    await expect(
      analyzeImage(
        { model: "gemini-3.6-flash", endpoint: "https://example.com", apiKey: "k", timeoutMs: 1000, maxTokens: 2048, visionPrompt: "p", maxRetries: 2, retryDelayMs: 5 },
        "data:image/png;base64,abc",
        fetchImpl,
      ),
    ).rejects.toThrow(/Vision provider HTTP 401/)
    expect(fetchImpl).toHaveBeenCalledTimes(1)
  })

  it("lanza ante un HTTP 429 agotando reintentos rápidos", async () => {
    const fetchImpl = vi.fn<FetchLike>(async () => new Response("rate limit", { status: 429 }))
    await expect(
      analyzeImage(
        { model: "gemini-3.6-flash", endpoint: "https://example.com", apiKey: "k", timeoutMs: 1000, maxTokens: 2048, visionPrompt: "p", maxRetries: 0, retryDelayMs: 5 },
        "data:image/png;base64,abc",
        fetchImpl,
      ),
    ).rejects.toThrow(/Vision provider HTTP 429 after 1 attempt/)
    expect(fetchImpl).toHaveBeenCalledTimes(1)
  })

  it("reintenta un 503 transitorio y tiene éxito en el segundo intento", async () => {
    const fetchImpl = vi
      .fn<FetchLike>()
      .mockResolvedValueOnce(new Response("high demand", { status: 503 }))
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ choices: [{ message: { content: "ok tras retry" } }] }), { status: 200 }),
      )
    const result = await analyzeImage(
      { model: "gemini-3.6-flash", endpoint: "https://example.com", apiKey: "k", timeoutMs: 1000, maxTokens: 2048, visionPrompt: "p", maxRetries: 2, retryDelayMs: 5 },
      "data:image/png;base64,abc",
      fetchImpl,
    )
    expect(result).toBe("ok tras retry")
    expect(fetchImpl).toHaveBeenCalledTimes(2)
  })

  it("agota los reintentos de un 503 y lanza 'after 3 attempts'", async () => {
    const fetchImpl = vi.fn<FetchLike>(async () => new Response("high demand", { status: 503 }))
    await expect(
      analyzeImage(
        { model: "gemini-3.6-flash", endpoint: "https://example.com", apiKey: "k", timeoutMs: 1000, maxTokens: 2048, visionPrompt: "p", maxRetries: 2, retryDelayMs: 5 },
        "data:image/png;base64,abc",
        fetchImpl,
      ),
    ).rejects.toThrow(/Vision provider HTTP 503 after 3 attempts/)
    expect(fetchImpl).toHaveBeenCalledTimes(3)
  })

  it("reenvía cabeceras extra del proveedor en analyzeImage y streamImage", async () => {
    const transport = {
      model: "glm-5.3-flash",
      endpoint: "https://opencode.ai/inference/go/openai/v1/chat/completions",
      apiKey: "sk-go",
      timeoutMs: 1000,
      maxTokens: 2048,
      visionPrompt: "p",
      headers: { "x-opencode-session": "ses_123", "User-Agent": USER_AGENT },
    }
    const expectedHeaders = {
      "x-opencode-session": "ses_123",
      "User-Agent": USER_AGENT,
      "Content-Type": "application/json",
      Authorization: "Bearer sk-go",
    }

    const analyzeFetch = vi.fn<FetchLike>(
      async () => new Response(JSON.stringify({ choices: [{ message: { content: "ok" } }] }), { status: 200 }),
    )
    await expect(analyzeImage(transport, "data:image/png;base64,abc", analyzeFetch)).resolves.toBe("ok")
    expect(analyzeFetch.mock.calls[0]![1]!.headers).toEqual(expectedHeaders)

    const streamFetch = vi.fn<FetchLike>(async () => {
      const encoder = new TextEncoder()
      const body = new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(encoder.encode('data: {"choices":[{"delta":{"content":"ok"}}]}\n\ndata: [DONE]\n\n'))
          controller.close()
        },
      })
      return new Response(body, { status: 200 })
    })
    const chunks: string[] = []
    for await (const chunk of streamImage(transport, "data:image/png;base64,abc", streamFetch)) chunks.push(chunk)
    expect(chunks).toEqual(["ok"])
    expect(streamFetch.mock.calls[0]![1]!.headers).toEqual(expectedHeaders)
  })

  it("parsea Retry-After en segundos y fechas HTTP con tope de 60s", () => {
    expect(parseRetryAfterMs("2")).toBe(2000)
    expect(parseRetryAfterMs("0")).toBe(0)
    expect(parseRetryAfterMs("999")).toBe(60_000)
    expect(parseRetryAfterMs("Wed, 21 Oct 2015 07:28:00 GMT", Date.parse("Wed, 21 Oct 2015 07:27:58 GMT"))).toBe(2000)
    expect(parseRetryAfterMs("basura")).toBeUndefined()
    expect(parseRetryAfterMs(null)).toBeUndefined()
  })

  it("respeta Retry-After antes del backoff exponencial", async () => {
    const fetchImpl = vi
      .fn<FetchLike>()
      .mockResolvedValueOnce(new Response("rate limit", { status: 429, headers: { "Retry-After": "0" } }))
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ choices: [{ message: { content: "ok tras 429" } }] }), { status: 200 }),
      )
    const result = await analyzeImage(
      { model: "m", endpoint: "https://example.com", apiKey: "k", timeoutMs: 1000, maxTokens: 2048, visionPrompt: "p", maxRetries: 1, retryDelayMs: 5000 },
      "data:image/png;base64,abc",
      fetchImpl,
    )
    expect(result).toBe("ok tras 429")
    expect(fetchImpl).toHaveBeenCalledTimes(2)
  })

  it("no reintenta timeouts ni abortos", async () => {
    for (const name of ["TimeoutError", "AbortError"]) {
      const fetchImpl = vi.fn<FetchLike>(async () => {
        throw Object.assign(new Error(`fallo ${name}`), { name })
      })
      await expect(
        analyzeImage(
          { model: "m", endpoint: "https://example.com", apiKey: "k", timeoutMs: 1000, maxTokens: 2048, visionPrompt: "p", maxRetries: 3, retryDelayMs: 1 },
          "data:image/png;base64,abc",
          fetchImpl,
        ),
      ).rejects.toThrow(/fallo/)
      expect(fetchImpl).toHaveBeenCalledTimes(1)
    }
  })
})
