import { GoogleGenAI } from "@google/genai";

export type GeminiSpeedTier = "fast" | "balanced";

export interface GeminiTextBlock {
  type: "text";
  text: string;
}

export interface GeminiImageBlock {
  type: "image";
  data: string;
  mime_type: string;
}

export type GeminiContentBlock = GeminiTextBlock | GeminiImageBlock;

export interface GeminiTurnStep {
  type: "user_input" | "model_output";
  content: GeminiContentBlock[];
}

export type GeminiInputPayload = string | GeminiContentBlock[] | GeminiTurnStep[];

interface ModelSpec {
  model: string;
  api: "interactions" | "models";
  thinkingLevel?: "minimal" | "low";
  disableThinkingBudget?: boolean;
}

// Ordered strictly by real-world TTFT & total latency (zero deprecated 1.5 / 2.0 models)
const KNOWN_FAST_MODELS: ModelSpec[] = [
  { model: "gemini-3.5-flash-lite", api: "interactions", thinkingLevel: "minimal" },
  { model: "gemini-3.1-flash-lite-preview", api: "interactions", thinkingLevel: "minimal" },
  { model: "gemini-2.5-flash-lite", api: "models", disableThinkingBudget: true },
  { model: "gemini-flash-lite-latest", api: "models", disableThinkingBudget: true },
  { model: "gemini-3-flash-preview", api: "interactions", thinkingLevel: "minimal" },
  { model: "gemini-4-hydrogen", api: "interactions", thinkingLevel: "low" },
  { model: "gemini-2.5-flash", api: "models", disableThinkingBudget: true },
];

const KNOWN_BALANCED_MODELS: ModelSpec[] = [
  { model: "gemini-3.5-flash-lite", api: "interactions", thinkingLevel: "minimal" },
  { model: "gemini-4-hydrogen", api: "interactions", thinkingLevel: "low" },
  { model: "gemini-2.5-flash-lite", api: "models", disableThinkingBudget: true },
  { model: "gemini-3-flash-preview", api: "interactions", thinkingLevel: "minimal" },
  { model: "gemini-2.5-flash", api: "models", disableThinkingBudget: true },
  { model: "gemini-3.1-flash-lite-preview", api: "interactions", thinkingLevel: "minimal" },
  { model: "gemini-flash-lite-latest", api: "models", disableThinkingBudget: true },
];

const PROHIBITED_MODEL_PATTERNS = [
  /^gemini-1\./i,
  /^gemini-2\.0/i,
  /^gemini-pro$/i,
  /lyria/i,
  /imagen/i,
  /veo/i,
  /embedding/i,
  /aqa/i,
  /tts/i,
  /audio/i,
  /image/i,
  /live/i,
  /transcribe/i,
  /robotics/i,
  /computer-use/i,
  /thinking/i,
];

interface GeminiRuntimeState {
  keySignature: string;
  discoveredModels: string[] | null;
  discoveredAt: number;
  discoverPromise: Promise<string[] | null> | null;
  preferredFastModel: string | null;
  preferredBalancedModel: string | null;
  failedUntil: Map<string, number>;
  latenciesMs: Map<string, number>;
}

declare global {
  // eslint-disable-next-line no-var
  var __learndGeminiRuntimeState: GeminiRuntimeState | undefined;
}

const DISCOVERY_TTL_MS = 30 * 60 * 1000; // 30 minutes
const UNSUPPORTED_COOLDOWN_MS = 30 * 60 * 1000; // 30 minutes
const RATE_LIMIT_COOLDOWN_MS = 60 * 1000; // 60 seconds

let cachedClient: GoogleGenAI | null = null;
let cachedApiKey: string | null = null;

export function getGeminiApiKey(): string | undefined {
  const raw = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || "";
  const trimmed = raw.trim();
  return trimmed || undefined;
}

function getKeySignature(apiKey: string): string {
  // Non-reversible short fingerprint just for in-memory cache invalidation when key changes
  let hash = 2166136261;
  for (let i = 0; i < apiKey.length; i++) {
    hash ^= apiKey.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `${apiKey.length}:${(hash >>> 0).toString(36)}`;
}

function getRuntimeState(apiKey: string): GeminiRuntimeState {
  const sig = getKeySignature(apiKey);
  if (!globalThis.__learndGeminiRuntimeState || globalThis.__learndGeminiRuntimeState.keySignature !== sig) {
    globalThis.__learndGeminiRuntimeState = {
      keySignature: sig,
      discoveredModels: null,
      discoveredAt: 0,
      discoverPromise: null,
      preferredFastModel: null,
      preferredBalancedModel: null,
      failedUntil: new Map(),
      latenciesMs: new Map(),
    };
  }
  return globalThis.__learndGeminiRuntimeState;
}

export function getGeminiClient(): GoogleGenAI | null {
  const apiKey = getGeminiApiKey();
  if (!apiKey) return null;
  if (cachedClient && cachedApiKey === apiKey) {
    return cachedClient;
  }
  cachedApiKey = apiKey;
  cachedClient = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
  return cachedClient;
}

function isAllowedTextModel(modelName: string): boolean {
  if (!modelName.startsWith("gemini-")) return false;
  return !PROHIBITED_MODEL_PATTERNS.some((re) => re.test(modelName));
}

function specForModelName(modelName: string): ModelSpec {
  const known = KNOWN_FAST_MODELS.find((m) => m.model === modelName);
  if (known) return known;
  if (modelName.startsWith("gemini-4-")) {
    return { model: modelName, api: "interactions", thinkingLevel: "low" };
  }
  if (modelName.startsWith("gemini-3")) {
    return { model: modelName, api: "interactions", thinkingLevel: "minimal" };
  }
  if (modelName.includes("2.5") || modelName.includes("flash-lite")) {
    return { model: modelName, api: "models", disableThinkingBudget: true };
  }
  return { model: modelName, api: "interactions" };
}

export async function discoverAvailableGeminiModels(forceRefresh = false): Promise<string[] | null> {
  const apiKey = getGeminiApiKey();
  if (!apiKey) return null;
  const state = getRuntimeState(apiKey);
  const now = Date.now();

  if (!forceRefresh && state.discoveredModels && now - state.discoveredAt < DISCOVERY_TTL_MS) {
    return state.discoveredModels;
  }

  if (!forceRefresh && state.discoverPromise) {
    return state.discoverPromise;
  }

  state.discoverPromise = (async () => {
    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}&pageSize=100`,
        { signal: AbortSignal.timeout(2500) }
      );
      if (!res.ok) return null;
      const data = await res.json();
      if (!Array.isArray(data?.models)) return null;

      const models = (data.models as Array<{ name?: string; supportedGenerationMethods?: string[] }>)
        .filter((m) => (m.supportedGenerationMethods || []).includes("generateContent"))
        .map((m) => String(m.name || "").replace(/^models\//, ""))
        .filter(isAllowedTextModel);

      state.discoveredModels = models;
      state.discoveredAt = Date.now();
      return models;
    } catch {
      return null;
    } finally {
      state.discoverPromise = null;
    }
  })();

  return state.discoverPromise;
}

async function resolveCandidates(speed: GeminiSpeedTier): Promise<ModelSpec[]> {
  const apiKey = getGeminiApiKey();
  const baseList = speed === "balanced" ? KNOWN_BALANCED_MODELS : KNOWN_FAST_MODELS;
  if (!apiKey) return baseList;

  const state = getRuntimeState(apiKey);
  const now = Date.now();
  const ordered: ModelSpec[] = [];
  const seen = new Set<string>();

  const pushUnique = (spec: ModelSpec) => {
    if (!seen.has(spec.model)) {
      seen.add(spec.model);
      ordered.push(spec);
    }
  };

  // 1. Explicit user override via GEMINI_MODEL env var
  const envOverride = (process.env.GEMINI_MODEL || "").trim();
  if (envOverride && isAllowedTextModel(envOverride)) {
    pushUnique(specForModelName(envOverride));
  }

  // 2. Previously proven fastest working model in memory (instant 1-hop hit!)
  const cachedWinner = speed === "balanced" ? state.preferredBalancedModel : state.preferredFastModel;
  if (cachedWinner) {
    const blockedUntil = state.failedUntil.get(cachedWinner) || 0;
    if (blockedUntil <= now) {
      pushUnique(specForModelName(cachedWinner));
    }
  }

  // 3. Auto-discovered models enabled on the user's exact API key (cached 30 min)
  const discovered = await discoverAvailableGeminiModels();
  if (discovered && discovered.length > 0) {
    const availableSet = new Set(discovered);
    // Keep only models that actually exist on this user's API key (zero 404 round-trips!)
    for (const spec of baseList) {
      if (availableSet.has(spec.model)) {
        pushUnique(spec);
      }
    }
    // If none of our curated names appeared (e.g., newer versioned flash model), pick any flash-lite / flash model
    if (ordered.length === 0) {
      const flashLite = discovered.filter((m) => /flash-lite/i.test(m));
      const flash = discovered.filter((m) => /flash/i.test(m) && !/flash-lite/i.test(m));
      const rest = discovered.filter((m) => !/flash/i.test(m));
      for (const m of [...flashLite, ...flash, ...rest].slice(0, 4)) {
        pushUnique(specForModelName(m));
      }
    }
  }

  // Fallback to static list if discovery failed or returned empty
  if (ordered.length === 0) {
    for (const spec of baseList) {
      pushUnique(spec);
    }
  }

  // Filter out models currently in failure cooldown (unless all are cooled down)
  const active = ordered.filter((spec) => (state.failedUntil.get(spec.model) || 0) <= now);
  return active.length > 0 ? active : ordered;
}

function getErrorStatus(err: unknown): number | undefined {
  const anyErr = err as { statusCode?: number; status?: number } | null;
  return anyErr?.statusCode ?? anyErr?.status;
}

function getErrorDetail(err: unknown): string {
  const anyErr = err as { body?: string; message?: string } | null;
  if (typeof anyErr?.body === "string" && anyErr.body.trim()) {
    try {
      const parsed = JSON.parse(anyErr.body);
      const errObj = Array.isArray(parsed) ? parsed[0]?.error : parsed?.error;
      if (errObj?.message) return String(errObj.message);
    } catch {
      return anyErr.body.slice(0, 240);
    }
  }
  return anyErr?.message || String(err);
}

function isApiKeyInvalid(err: unknown): boolean {
  const detail = getErrorDetail(err).toLowerCase();
  return detail.includes("api_key_invalid") || detail.includes("api key not valid");
}

function isRetryableOverload(err: unknown): boolean {
  const status = getErrorStatus(err);
  const msg = getErrorDetail(err).toLowerCase();
  return (
    status === 503 ||
    status === 429 ||
    msg.includes("503") ||
    msg.includes("429") ||
    msg.includes("high demand") ||
    msg.includes("overloaded") ||
    msg.includes("quota") ||
    msg.includes("resource_exhausted")
  );
}

function isModelUnavailable(err: unknown): boolean {
  const status = getErrorStatus(err);
  const msg = getErrorDetail(err).toLowerCase();
  return (
    status === 404 ||
    (status === 400 &&
      (msg.includes("not found") ||
        msg.includes("not supported") ||
        msg.includes("unknown model") ||
        msg.includes("thinking")))
  );
}

function recordModelSuccess(apiKey: string, model: string, speed: GeminiSpeedTier, ms: number) {
  const state = getRuntimeState(apiKey);
  state.failedUntil.delete(model);
  state.latenciesMs.set(model, ms);
  if (speed === "balanced") {
    state.preferredBalancedModel = model;
  } else {
    state.preferredFastModel = model;
  }
}

function recordModelFailure(apiKey: string, model: string, err: unknown) {
  const state = getRuntimeState(apiKey);
  const now = Date.now();
  if (isModelUnavailable(err)) {
    state.failedUntil.set(model, now + UNSUPPORTED_COOLDOWN_MS);
  } else if (isRetryableOverload(err)) {
    state.failedUntil.set(model, now + RATE_LIMIT_COOLDOWN_MS);
  }
}

export function formatGeminiError(err: unknown, fallbackMessage: string): string {
  if (isApiKeyInvalid(err)) {
    return "GEMINI_API_KEY chưa hợp lệ. Vui lòng kiểm tra lại API key trong cấu hình môi trường.";
  }
  if (isRetryableOverload(err)) {
    return "Hệ thống AI của Google đang bị quá tải tạm thời (503/429). Vui lòng thử lại sau giây lát!";
  }
  return getErrorDetail(err) || fallbackMessage;
}

function toLegacyContents(input: GeminiInputPayload): unknown {
  if (typeof input === "string") return input;
  if (!Array.isArray(input) || input.length === 0) return "";

  const first = input[0];
  if ("type" in first && (first.type === "user_input" || first.type === "model_output")) {
    return (input as GeminiTurnStep[]).map((turn) => ({
      role: turn.type === "model_output" ? "model" : "user",
      parts: turn.content.map((block) =>
        block.type === "image"
          ? { inlineData: { data: block.data, mimeType: block.mime_type } }
          : { text: block.text }
      ),
    }));
  }

  return (input as GeminiContentBlock[]).map((block) =>
    block.type === "image"
      ? { inlineData: { data: block.data, mimeType: block.mime_type } }
      : { text: block.text }
  );
}

async function runSingleGenerate(
  ai: GoogleGenAI,
  spec: ModelSpec,
  options: GenerateGeminiTextOptions
): Promise<string> {
  if (spec.api === "interactions") {
    const interaction = await ai.interactions.create({
      model: spec.model,
      input: options.input as Parameters<typeof ai.interactions.create>[0]["input"],
      ...(options.systemInstruction ? { system_instruction: options.systemInstruction } : {}),
      ...(spec.thinkingLevel || options.maxOutputTokens
        ? {
            generation_config: {
              ...(spec.thinkingLevel ? { thinking_level: spec.thinkingLevel } : {}),
              ...(options.maxOutputTokens ? { max_output_tokens: options.maxOutputTokens } : {}),
            },
          }
        : {}),
      ...(options.json
        ? { response_format: { type: "text", mime_type: "application/json" } }
        : {}),
      store: false,
    });
    return (interaction.output_text || "").trim();
  }

  // Zero-thinking fast path for public 2.5 Flash / Flash Lite models
  const response = await ai.models.generateContent({
    model: spec.model,
    contents: toLegacyContents(options.input) as Parameters<typeof ai.models.generateContent>[0]["contents"],
    config: {
      ...(options.systemInstruction ? { systemInstruction: options.systemInstruction } : {}),
      ...(options.json ? { responseMimeType: "application/json" } : {}),
      ...(options.maxOutputTokens ? { maxOutputTokens: options.maxOutputTokens } : {}),
      ...(spec.disableThinkingBudget ? { thinkingConfig: { thinkingBudget: 0 } } : {}),
    },
  });
  return (response.text || "").trim();
}

export interface GenerateGeminiTextOptions {
  input: GeminiInputPayload;
  systemInstruction?: string;
  json?: boolean;
  speed?: GeminiSpeedTier;
  maxOutputTokens?: number;
  label?: string;
}

export async function generateGeminiText(options: GenerateGeminiTextOptions): Promise<string> {
  const apiKey = getGeminiApiKey();
  const ai = getGeminiClient();
  if (!ai || !apiKey) {
    throw new Error("Tính năng AI chưa được cấu hình. Vui lòng thêm GEMINI_API_KEY.");
  }

  const speed = options.speed ?? "fast";
  const candidates = await resolveCandidates(speed);
  let lastError: unknown = null;

  for (let i = 0; i < candidates.length; i++) {
    const spec = candidates[i];
    const t0 = Date.now();
    try {
      const text = await runSingleGenerate(ai, spec, options);
      if (text) {
        recordModelSuccess(apiKey, spec.model, speed, Date.now() - t0);
        return text;
      }
    } catch (err: unknown) {
      lastError = err;
      if (isApiKeyInvalid(err)) {
        throw new Error(formatGeminiError(err, "GEMINI_API_KEY không hợp lệ."));
      }
      recordModelFailure(apiKey, spec.model, err);
      console.warn(
        `[Gemini${options.label ? ` ${options.label}` : ""}] Model ${spec.model} failed (${Date.now() - t0}ms):`,
        getErrorDetail(err)
      );
    }
  }

  throw new Error(formatGeminiError(lastError, "Không thể kết nối tới mô hình Gemini AI."));
}

export interface StreamGeminiChatOptions {
  input: GeminiInputPayload;
  systemInstruction?: string;
  speed?: GeminiSpeedTier;
  maxOutputTokens?: number;
  label?: string;
}

export interface GeminiStreamResult {
  stream: ReadableStream<Uint8Array>;
  model: string;
}

export async function createGeminiTextStream(
  options: StreamGeminiChatOptions
): Promise<GeminiStreamResult> {
  const apiKey = getGeminiApiKey();
  const ai = getGeminiClient();
  if (!ai || !apiKey) {
    throw new Error("Tính năng AI chưa được cấu hình. Vui lòng thêm GEMINI_API_KEY.");
  }

  const speed = options.speed ?? "fast";
  const candidates = await resolveCandidates(speed);
  let lastError: unknown = null;

  for (let i = 0; i < candidates.length; i++) {
    const spec = candidates[i];
    const t0 = Date.now();
    try {
      const encoder = new TextEncoder();

      if (spec.api === "interactions") {
        const eventStream = await ai.interactions.create({
          model: spec.model,
          input: options.input as Parameters<typeof ai.interactions.create>[0]["input"],
          ...(options.systemInstruction ? { system_instruction: options.systemInstruction } : {}),
          ...(spec.thinkingLevel || options.maxOutputTokens
            ? {
                generation_config: {
                  ...(spec.thinkingLevel ? { thinking_level: spec.thinkingLevel } : {}),
                  ...(options.maxOutputTokens ? { max_output_tokens: options.maxOutputTokens } : {}),
                },
              }
            : {}),
          stream: true,
          store: false,
        });

        recordModelSuccess(apiKey, spec.model, speed, Date.now() - t0);
        const stream = new ReadableStream<Uint8Array>({
          async start(controller) {
            try {
              for await (const event of eventStream) {
                if (
                  event.event_type === "step.delta" &&
                  event.delta.type === "text" &&
                  event.delta.text
                ) {
                  controller.enqueue(encoder.encode(event.delta.text));
                }
              }
              controller.close();
            } catch (err) {
              console.error("[Gemini Stream] Error while reading stream:", err);
              controller.error(err);
            }
          },
        });
        return { stream, model: spec.model };
      }

      // Zero-thinking fast streaming path for public 2.5 Flash / Flash Lite models
      const chunkStream = await ai.models.generateContentStream({
        model: spec.model,
        contents: toLegacyContents(options.input) as Parameters<typeof ai.models.generateContentStream>[0]["contents"],
        config: {
          ...(options.systemInstruction ? { systemInstruction: options.systemInstruction } : {}),
          ...(options.maxOutputTokens ? { maxOutputTokens: options.maxOutputTokens } : {}),
          ...(spec.disableThinkingBudget ? { thinkingConfig: { thinkingBudget: 0 } } : {}),
        },
      });

      recordModelSuccess(apiKey, spec.model, speed, Date.now() - t0);
      const stream = new ReadableStream<Uint8Array>({
        async start(controller) {
          try {
            for await (const chunk of chunkStream) {
              if (chunk.text) {
                controller.enqueue(encoder.encode(chunk.text));
              }
            }
            controller.close();
          } catch (err) {
            console.error("[Gemini Stream] Error while reading models stream:", err);
            controller.error(err);
          }
        },
      });
      return { stream, model: spec.model };
    } catch (err: unknown) {
      lastError = err;
      if (isApiKeyInvalid(err)) {
        throw new Error(formatGeminiError(err, "GEMINI_API_KEY không hợp lệ."));
      }
      recordModelFailure(apiKey, spec.model, err);
      console.warn(
        `[Gemini${options.label ? ` ${options.label}` : ""}] Stream model ${spec.model} failed (${Date.now() - t0}ms):`,
        getErrorDetail(err)
      );
    }
  }

  throw new Error(formatGeminiError(lastError, "Không thể kết nối tới các mô hình Gemini AI."));
}

export interface ModelBenchmarkItem {
  model: string;
  api: "interactions" | "models";
  ok: boolean;
  latencyMs: number;
  error?: string;
}

export async function benchmarkUserGeminiModels(): Promise<{
  configured: boolean;
  availableModels: string[];
  recommendedModel: string | null;
  results: ModelBenchmarkItem[];
}> {
  const apiKey = getGeminiApiKey();
  const ai = getGeminiClient();
  if (!apiKey || !ai) {
    return {
      configured: false,
      availableModels: [],
      recommendedModel: null,
      results: [],
    };
  }

  const discovered = (await discoverAvailableGeminiModels(true)) || [];
  const candidates = await resolveCandidates("fast");
  const topToTest = candidates.slice(0, 5);

  const results = await Promise.all(
    topToTest.map(async (spec): Promise<ModelBenchmarkItem> => {
      const t0 = Date.now();
      try {
        const text = await runSingleGenerate(ai, spec, {
          input: "Trả lời đúng 1 từ tiếng Nhật: こんにちは",
          maxOutputTokens: 32,
          speed: "fast",
          label: "benchmark",
        });
        const latencyMs = Date.now() - t0;
        if (text) {
          return { model: spec.model, api: spec.api, ok: true, latencyMs };
        }
        return { model: spec.model, api: spec.api, ok: false, latencyMs, error: "Empty response" };
      } catch (err: unknown) {
        recordModelFailure(apiKey, spec.model, err);
        return {
          model: spec.model,
          api: spec.api,
          ok: false,
          latencyMs: Date.now() - t0,
          error: getErrorDetail(err).slice(0, 180),
        };
      }
    })
  );

  const fastest = results
    .filter((r) => r.ok)
    .sort((a, b) => a.latencyMs - b.latencyMs)[0];

  if (fastest) {
    recordModelSuccess(apiKey, fastest.model, "fast", fastest.latencyMs);
    recordModelSuccess(apiKey, fastest.model, "balanced", fastest.latencyMs);
  }

  return {
    configured: true,
    availableModels: discovered,
    recommendedModel: fastest?.model || null,
    results: results.sort((a, b) => {
      if (a.ok !== b.ok) return a.ok ? -1 : 1;
      return a.latencyMs - b.latencyMs;
    }),
  };
}

export function cleanJsonOutput(rawText: string, expected: "object" | "array" | "any" = "any"): string {
  let cleaned = rawText.trim();
  if (cleaned.startsWith("```")) {
    cleaned = cleaned.replace(/^```[a-z]*\n?/i, "").replace(/\n?```$/, "").trim();
  }
  if (expected === "object") {
    const startIdx = cleaned.indexOf("{");
    const endIdx = cleaned.lastIndexOf("}");
    if (startIdx !== -1 && endIdx !== -1 && endIdx > startIdx) {
      return cleaned.slice(startIdx, endIdx + 1);
    }
  } else if (expected === "array") {
    const startIdx = cleaned.indexOf("[");
    const endIdx = cleaned.lastIndexOf("]");
    if (startIdx !== -1 && endIdx !== -1 && endIdx > startIdx) {
      return cleaned.slice(startIdx, endIdx + 1);
    }
  }
  return cleaned;
}
