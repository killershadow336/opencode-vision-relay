/**
 * Structural message/part types accepted from OpenCode hook events.
 *
 * OpenCode V2's current plugin API (`@opencode/plugin` 2.x) hands hooks
 * `@opencode/ai` messages whose media parts look like:
 *
 *   { type: "media", media: Media.Asset }
 *
 * where `Media.Asset` carries a `mediaType` and a `source` union
 * (`bytes` | `base64` | `url` | `ref`) plus an `inline()` helper. Older
 * OpenCode 2 betas used a flatter shape:
 *
 *   { type: "media", mediaType: "image/png", data: "<base64>" }
 *
 * The plugin keeps its own minimal structural types and understands both
 * shapes, so it does not depend on the exact `@opencode/ai`/`@opencode/schema`
 * versions installed by the host.
 */

export interface ContentPart {
  readonly type: string
  readonly text?: string
  readonly mediaType?: string
  readonly data?: unknown
  readonly media?: unknown
  readonly metadata?: unknown
  readonly [key: string]: unknown
}

export interface RelayMessage {
  content: ContentPart[]
}

export interface CollectedImage {
  /** Index of the message inside the messages array. */
  readonly messageIndex: number
  /** Index of the media part inside that message's content array. */
  readonly partIndex: number
  /** Reference to the original media part (used to locate the replacement slot). */
  readonly part: ContentPart
  /** Normalized `data:<mime>;base64,<payload>` data URI ready for the vision provider. */
  readonly dataUri: string
  /** Approximate decoded size in bytes. */
  readonly byteSize: number
}

export const isImageMime = (mime: string): boolean => mime.toLowerCase().startsWith("image/")

export function uint8ToBase64(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString("base64")
}

export function byteSizeOf(data: string | Uint8Array): number {
  if (typeof data === "string") {
    const comma = data.indexOf(",")
    const payload = data.startsWith("data:") && comma !== -1 ? data.slice(comma + 1) : data
    return Math.ceil((payload.length * 3) / 4)
  }
  return data.byteLength
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return typeof value === "object" && value !== null ? (value as Record<string, unknown>) : undefined
}

function dataToUri(mediaType: string, data: string | Uint8Array): string {
  if (typeof data === "string") {
    if (data.startsWith("data:")) return data
    return `data:${mediaType};base64,${data}`
  }
  return `data:${mediaType};base64,${uint8ToBase64(data)}`
}

function imageFromInline(media: Record<string, unknown>): ImageData | undefined {
  if (typeof media.inline !== "function") return undefined
  let inline: Record<string, unknown> | undefined
  try {
    inline = asRecord((media.inline as () => unknown)())
  } catch {
    return undefined
  }
  if (inline === undefined) return undefined
  const mediaType = typeof inline.mediaType === "string" ? inline.mediaType : undefined
  if (mediaType === undefined || !isImageMime(mediaType)) return undefined
  const dataUrl = typeof inline.dataUrl === "string" ? inline.dataUrl : undefined
  if (dataUrl !== undefined && dataUrl.startsWith("data:")) {
    return { mediaType, dataUri: dataUrl, byteSize: byteSizeOf(dataUrl) }
  }
  const base64 = typeof inline.base64 === "string" ? inline.base64 : undefined
  if (base64 !== undefined && base64 !== "") {
    return { mediaType, dataUri: `data:${mediaType};base64,${base64}`, byteSize: byteSizeOf(base64) }
  }
  return undefined
}

function imageFromSource(source: Record<string, unknown>, fallbackType?: string): ImageData | undefined {
  const declared = typeof source.mediaType === "string" ? source.mediaType : fallbackType
  const type = typeof source.type === "string" ? source.type : undefined

  if (type === "bytes" && source.data instanceof Uint8Array) {
    const mediaType = declared ?? "application/octet-stream"
    if (!isImageMime(mediaType)) return undefined
    return { mediaType, dataUri: dataToUri(mediaType, source.data), byteSize: source.data.byteLength }
  }

  if (type === "base64" && typeof source.data === "string" && source.data !== "") {
    const mediaType = declared ?? mimeFromDataUrl(source.data) ?? "application/octet-stream"
    if (!isImageMime(mediaType)) return undefined
    return { mediaType, dataUri: dataToUri(mediaType, source.data), byteSize: byteSizeOf(source.data) }
  }

  if (type === "url" && typeof source.url === "string" && source.url.startsWith("data:")) {
    const mediaType = declared ?? mimeFromDataUrl(source.url) ?? "application/octet-stream"
    if (!isImageMime(mediaType)) return undefined
    return { mediaType, dataUri: source.url, byteSize: byteSizeOf(source.url) }
  }

  // Legacy `media.data` / plain encoded asset fallback.
  if (typeof source.data === "string" && declared !== undefined && declared !== "") {
    if (!isImageMime(declared)) return undefined
    return { mediaType: declared, dataUri: dataToUri(declared, source.data), byteSize: byteSizeOf(source.data) }
  }
  if (source.data instanceof Uint8Array && declared !== undefined && declared !== "") {
    if (!isImageMime(declared)) return undefined
    return { mediaType: declared, dataUri: dataToUri(declared, source.data), byteSize: source.data.byteLength }
  }
  return undefined
}

interface ImageData {
  readonly mediaType: string
  readonly dataUri: string
  readonly byteSize: number
}

function mimeFromDataUrl(value: string): string | undefined {
  if (!value.startsWith("data:")) return undefined
  const comma = value.indexOf(",")
  if (comma === -1) return undefined
  const header = value.slice(5, comma)
  const semicolon = header.indexOf(";")
  const mime = (semicolon === -1 ? header : header.slice(0, semicolon)).trim()
  return mime === "" ? undefined : mime
}

/**
 * Returns the image MIME of a media part, if it is an image. Understands both
 * the current `@opencode/ai` media part and the legacy flat shape.
 */
export function imageMimeOf(part: ContentPart): string | undefined {
  if (part.type !== "media") return undefined

  const media = asRecord(part.media)
  if (media !== undefined) {
    if (typeof media.mediaType === "string" && isImageMime(media.mediaType)) return media.mediaType
    const source = asRecord(media.source)
    if (source !== undefined && typeof source.mediaType === "string" && isImageMime(source.mediaType)) {
      return source.mediaType
    }
    if (typeof media.inline === "function") {
      try {
        const inline = asRecord((media.inline as () => unknown)())
        if (inline !== undefined && typeof inline.mediaType === "string" && isImageMime(inline.mediaType)) {
          return inline.mediaType
        }
      } catch {
        /* ignore malformed asset */
      }
    }
  }

  if (typeof part.mediaType === "string" && isImageMime(part.mediaType)) return part.mediaType
  return undefined
}

export function isImageMedia(part: ContentPart): boolean {
  return imageMimeOf(part) !== undefined
}

/** Extracts normalized image data from a media part, in either V2 shape. */
export function imageDataOf(part: ContentPart): ImageData | undefined {
  if (part.type !== "media") return undefined

  const media = asRecord(part.media)
  if (media !== undefined) {
    // Prefer Asset.inline() because it returns the exact bytes the host holds.
    const inline = imageFromInline(media)
    if (inline !== undefined) return inline

    const source = asRecord(media.source)
    if (source !== undefined) {
      const fromSource = imageFromSource(source, typeof media.mediaType === "string" ? media.mediaType : undefined)
      if (fromSource !== undefined) return fromSource
    }

    // Asset-shaped object whose source lives directly on it (plain JSON form).
    const fromMedia = imageFromSource(media, typeof part.mediaType === "string" ? part.mediaType : undefined)
    if (fromMedia !== undefined) return fromMedia
  }

  // Legacy beta shape: { type: "media", mediaType, data }
  if (typeof part.mediaType !== "string" || !isImageMime(part.mediaType)) return undefined
  if (typeof part.data === "string" && part.data !== "") {
    return { mediaType: part.mediaType, dataUri: dataToUri(part.mediaType, part.data), byteSize: byteSizeOf(part.data) }
  }
  if (part.data instanceof Uint8Array) {
    return {
      mediaType: part.mediaType,
      dataUri: dataToUri(part.mediaType, part.data),
      byteSize: part.data.byteLength,
    }
  }
  return undefined
}

/** Normalizes a legacy `{ mediaType, data }` media part into a data URI. */
export function toDataUri(part: { mediaType: string; data: string | Uint8Array; [key: string]: unknown }): string {
  return dataToUri(part.mediaType, part.data)
}

function contentOf(message: { content?: unknown }): readonly ContentPart[] {
  return Array.isArray(message.content) ? (message.content as ContentPart[]) : []
}

/** Returns true when any message contains a top-level image media part. */
export function hasImageParts(messages: readonly { content?: unknown }[]): boolean {
  return messages.some((message) => contentOf(message).some((part) => isImageMedia(part)))
}

/**
 * Scans all messages and collects every image media part in order of appearance.
 * Only `media` parts whose mime starts with `image/` are collected; tool-result
 * file content and non-image modalities are left untouched.
 */
export function collectImageParts(messages: readonly { content?: unknown }[]): CollectedImage[] {
  const collected: CollectedImage[] = []
  messages.forEach((message, messageIndex) => {
    contentOf(message).forEach((part, partIndex) => {
      if (!isImageMedia(part)) return
      const image = imageDataOf(part)
      collected.push({
        messageIndex,
        partIndex,
        part,
        // Empty dataUri marks an image part we could not read (remote URL/ref).
        dataUri: image?.dataUri ?? "",
        byteSize: image?.byteSize ?? 0,
      })
    })
  })
  return collected
}
