import type { LanguageModelV3 } from "@ai-sdk/provider"

/**
 * Minimal structural types for the OpenCode V2 plugin API (`@opencode/plugin` 2.x).
 *
 * They mirror the subset this plugin uses so the published package has no
 * runtime dependency on `@opencode/plugin` (the host provides the plugin
 * contract, and `Plugin.define` is an identity function). Keeping the contract
 * local avoids pulling the plugin authoring package's npm tooling dependency
 * tree into production installs.
 */

export type PluginOptions = Readonly<Record<string, unknown>>

export interface ModelInfoLike {
  readonly providerID: string
  readonly id?: string
  readonly modelID?: string
  readonly capabilities?: { readonly input?: readonly string[] }
}

export interface ProviderInfoLike {
  readonly id: string
  readonly package?: string
}

export interface Registration {
  dispose(): Promise<void>
}

export interface ContextHookEvent {
  readonly sessionID: string
  readonly model: { readonly providerID: string; readonly id: string }
  readonly messages: readonly unknown[]
}

export interface AISDKLanguageInput {
  readonly model: ModelInfoLike
  readonly sdk?: unknown
  readonly options?: Record<string, unknown>
  language?: LanguageModelV3
}

export interface VisionRelayPluginContext {
  readonly options: PluginOptions
  /** Current OpenCode V2 model domain. */
  readonly model?: {
    list(): Promise<{ readonly data?: readonly ModelInfoLike[] }>
  }
  /** Current OpenCode V2 provider domain. */
  readonly provider?: {
    list(): Promise<{ readonly data?: readonly ProviderInfoLike[] }>
  }
  /** Early OpenCode V2 beta catalog domain (compatibility fallback). */
  readonly catalog?: {
    readonly model?: { list(): Promise<{ readonly data?: readonly ModelInfoLike[] }> }
    readonly provider?: { list(): Promise<{ readonly data?: readonly ProviderInfoLike[] }> }
  }
  readonly session: {
    hook(name: "context", callback: (event: ContextHookEvent) => Promise<void> | void): Promise<Registration>
  }
  readonly aisdk: {
    hook(name: "language", callback: (input: AISDKLanguageInput) => Promise<void> | void): Promise<Registration>
  }
}

export interface VisionRelayPlugin {
  readonly id: string
  readonly setup: (
    context: VisionRelayPluginContext,
  ) => Promise<(() => Promise<void>) | void> | (() => Promise<void>) | void
}
