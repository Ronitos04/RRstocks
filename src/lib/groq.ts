import OpenAI from "openai";

/**
 * Groq is OpenAI-compatible: standard OpenAI SDK pointed at Groq's base URL.
 *
 * Model IDs rotate over time. Defaults below are current production models;
 * override with GROQ_VISION_MODEL / GROQ_TEXT_MODEL env vars without a code
 * change if Groq retires one. Run `npm run check:models` to list what your
 * key can access.
 */
export const VISION_MODEL =
  process.env.GROQ_VISION_MODEL ?? "meta-llama/llama-4-scout-17b-16e-instruct";
export const TEXT_MODEL =
  process.env.GROQ_TEXT_MODEL ?? "llama-3.3-70b-versatile";

export function createGroq() {
  const apiKey = process.env.GROQ_API_KEY;
  if (!apiKey) {
    throw new Error("GROQ_API_KEY is not set");
  }
  return new OpenAI({ apiKey, baseURL: "https://api.groq.com/openai/v1" });
}

/**
 * Groq free-tier rate limits are easy to hit. One retry with backoff on 429
 * so a burst degrades to "slow" instead of "broken".
 */
export async function withRetry<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    if (err instanceof OpenAI.APIError && err.status === 429) {
      await new Promise((r) => setTimeout(r, 12_000));
      return fn();
    }
    throw err;
  }
}

/** Strip code fences and grab the outermost JSON object from a model reply. */
export function extractJson(text: string): unknown {
  const cleaned = text.replace(/```(?:json)?/g, "").trim();
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start === -1 || end === -1) {
    throw new Error("Model response contained no JSON object");
  }
  return JSON.parse(cleaned.slice(start, end + 1));
}
