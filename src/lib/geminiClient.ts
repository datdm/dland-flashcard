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

interface ModelCandidate {
  model: "gemini-3.5-flash-lite" | "gemini-4-hydrogen";
  thinkingLevel: "minimal" | "low";
}

const FAST_CANDIDATES: ModelCandidate[] = [
  { model: "gemini-3.5-flash-lite", thinkingLevel: "minimal" },
  { model: "gemini-4-hydrogen", thinkingLevel: "low" },
];

const BALANCED_CANDIDATES: ModelCandidate[] = [
  { model: "gemini-4-hydrogen", thinkingLevel: "low" },
  { model: "gemini-3.5-flash-lite", thinkingLevel: "minimal" },
];

let cachedClient: GoogleGenAI | null = null;
let cachedApiKey: string | null = null;

export function getGeminiApiKey(): string | undefined {
  return process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || undefined;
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

function getCandidates(speed: GeminiSpeedTier): ModelCandidate[] {
  return speed === "balanced" ? BALANCED_CANDIDATES : FAST_CANDIDATES;
}

function isRetryableOverload(err: unknown): boolean {
  const anyErr = err as { status?: number; message?: string } | null;
  const msg = (anyErr?.message || "").toLowerCase();
  return (
    anyErr?.status === 503 ||
    anyErr?.status === 429 ||
    msg.includes("503") ||
    msg.includes("429") ||
    msg.includes("high demand") ||
    msg.includes("overloaded") ||
    msg.includes("quota")
  );
}

export function formatGeminiError(err: unknown, fallbackMessage: string): string {
  const anyErr = err as { status?: number; message?: string } | null;
  if (isRetryableOverload(err)) {
    return "Hệ thống AI của Google đang bị quá tải tạm thời (503 High Demand). Vui lòng thử lại sau giây lát!";
  }
  return anyErr?.message || fallbackMessage;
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
  const ai = getGeminiClient();
  if (!ai) {
    throw new Error("Tính năng AI chưa được cấu hình. Vui lòng thêm GEMINI_API_KEY.");
  }

  const candidates = getCandidates(options.speed ?? "fast");
  let lastError: unknown = null;

  for (let i = 0; i < candidates.length; i++) {
    const candidate = candidates[i];
    try {
      const interaction = await ai.interactions.create({
        model: candidate.model,
        input: options.input as Parameters<typeof ai.interactions.create>[0]["input"],
        ...(options.systemInstruction ? { system_instruction: options.systemInstruction } : {}),
        generation_config: {
          thinking_level: candidate.thinkingLevel,
          ...(options.maxOutputTokens ? { max_output_tokens: options.maxOutputTokens } : {}),
        },
        ...(options.json
          ? { response_format: { type: "text", mime_type: "application/json" } }
          : {}),
        store: false,
      });

      const text = (interaction.output_text || "").trim();
      if (text) return text;
    } catch (err: unknown) {
      lastError = err;
      const msg = err instanceof Error ? err.message : String(err);
      console.warn(
        `[Gemini${options.label ? ` ${options.label}` : ""}] Model ${candidate.model} failed:`,
        msg
      );
      if (i < candidates.length - 1 && isRetryableOverload(err)) {
        await new Promise((resolve) => setTimeout(resolve, 250));
      }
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

export async function createGeminiTextStream(
  options: StreamGeminiChatOptions
): Promise<ReadableStream<Uint8Array>> {
  const ai = getGeminiClient();
  if (!ai) {
    throw new Error("Tính năng AI chưa được cấu hình. Vui lòng thêm GEMINI_API_KEY.");
  }

  const candidates = getCandidates(options.speed ?? "balanced");
  let lastError: unknown = null;

  for (let i = 0; i < candidates.length; i++) {
    const candidate = candidates[i];
    try {
      const eventStream = await ai.interactions.create({
        model: candidate.model,
        input: options.input as Parameters<typeof ai.interactions.create>[0]["input"],
        ...(options.systemInstruction ? { system_instruction: options.systemInstruction } : {}),
        generation_config: {
          thinking_level: candidate.thinkingLevel,
          ...(options.maxOutputTokens ? { max_output_tokens: options.maxOutputTokens } : {}),
        },
        stream: true,
        store: false,
      });

      const encoder = new TextEncoder();
      return new ReadableStream<Uint8Array>({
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
    } catch (err: unknown) {
      lastError = err;
      const msg = err instanceof Error ? err.message : String(err);
      console.warn(
        `[Gemini${options.label ? ` ${options.label}` : ""}] Stream model ${candidate.model} failed:`,
        msg
      );
      if (i < candidates.length - 1 && isRetryableOverload(err)) {
        await new Promise((resolve) => setTimeout(resolve, 250));
      }
    }
  }

  throw new Error(formatGeminiError(lastError, "Không thể kết nối tới các mô hình Gemini AI."));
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
