import { isRecord, type AtlasReasoning, type AtlasToolCall } from "./atlas-types";

// Atlas854e3fd9 runtime.types.ts: data JSON frames, then data:[DONE].
export const ATLAS_STREAM_IDLE_MS = 120_000;
const MAX_FRAME = 8 * 1024 * 1024, MAX_TEXT = 8 * 1024 * 1024;
export type StreamProgress = {
  chunks: number; textChars: number; reasoningChars: number;
  lastDataAt: string; kind: "text" | "reasoning" | "tool_call";
};
export class AtlasStreamError extends Error {
  constructor(readonly code: string, readonly retryable = false) { super("Atlas stream did not deliver a valid complete result"); }
}
export function streamInactivity() {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout>;
  const touch = () => {
    clearTimeout(timer);
    timer = setTimeout(() => controller.abort(new DOMException("No model data arrived within the inactivity window", "TimeoutError")), ATLAS_STREAM_IDLE_MS);
    timer.unref?.();
  };
  touch();
  return { signal: controller.signal, touch, dispose: () => clearTimeout(timer) };
}
export interface StreamResult {
  modelCode: string;
  message: { role: "assistant"; content: string; toolCalls?: AtlasToolCall[]; reasoning?: AtlasReasoning };
  usage: { promptTokens: number; completionTokens: number; totalTokens: number };
  finishReason?: string;
}

/** Partial model text is private and never adopted before both terminal frames. */
export async function readAtlasStream(res: Response, activity: (progress: StreamProgress) => void, signal?: AbortSignal): Promise<StreamResult> {
  if (!res.body || !res.headers.get("content-type")?.toLowerCase().startsWith("text/event-stream"))
    throw new AtlasStreamError("INVALID_STREAM");
  const reader = res.body.getReader(), decoder = new TextDecoder("utf-8", { fatal: true });
  // Transport cancellation can have an unbounded cleanup promise. The caller
  // must settle locally without claiming that the provider stopped remotely.
  const cancel = () => { void reader.cancel(signal?.reason).catch(() => {}); };
  signal?.addEventListener("abort", cancel, { once: true });
  let buffer = "", content = "", textBytes = 0, toolBytes = 0, chunks = 0, textChars = 0, reasoningChars = 0;
  let complete: Record<string, unknown> | undefined, ended = false;
  const tools: AtlasToolCall[] = [];
  const progress = (kind: StreamProgress["kind"], delta = "") => {
    if (kind === "text") textChars += Array.from(delta).length;
    if (kind === "reasoning") reasoningChars += Array.from(delta).length;
    activity({ chunks: ++chunks, textChars, reasoningChars, kind, lastDataAt: new Date().toISOString() });
  };
  const frame = (raw: string) => {
    const data = raw.split(/\r?\n/).filter(line => line.startsWith("data:")).map(line => line.slice(5).replace(/^ /, "")).join("\n");
    if (!data) return; // SSE comments/heartbeats cannot keep a model alive.
    if (data === "[DONE]") {
      if (!complete) throw new AtlasStreamError("INCOMPLETE_COMPLETION");
      ended = true; return;
    }
    let event: unknown;
    try { event = JSON.parse(data); } catch { throw new AtlasStreamError("INVALID_STREAM"); }
    if (!isRecord(event) || typeof event.type !== "string" || complete) throw new AtlasStreamError("INVALID_STREAM");
    if (event.type === "text" || event.type === "reasoning") {
      if (typeof event.delta !== "string") throw new AtlasStreamError("INVALID_STREAM");
      if (!event.delta) return;
      if (event.type === "text") {
        textBytes += Buffer.byteLength(event.delta, "utf8");
        if (textBytes + toolBytes > MAX_TEXT) throw new AtlasStreamError("STREAM_RESULT_TOO_LARGE");
        content += event.delta;
      }
      progress(event.type, event.delta);
    } else if (event.type === "tool_call") {
      const call = event.toolCall;
      if (!isRecord(call) || typeof call.id !== "string" || !call.id || typeof call.name !== "string" || !call.name || !isRecord(call.arguments) || tools.length >= 100)
        throw new AtlasStreamError("INVALID_COMPLETION");
      toolBytes += Buffer.byteLength(JSON.stringify(call), "utf8");
      if (textBytes + toolBytes > MAX_TEXT) throw new AtlasStreamError("STREAM_RESULT_TOO_LARGE");
      tools.push(call as unknown as AtlasToolCall); progress("tool_call");
    } else if (event.type === "done") {
      if (typeof event.modelCode !== "string" || !event.modelCode ||
        (event.reasoning !== undefined && !isRecord(event.reasoning)) ||
        (event.finishReason !== undefined && typeof event.finishReason !== "string")) throw new AtlasStreamError("INVALID_COMPLETION");
      if (event.reasoning && textBytes + toolBytes + Buffer.byteLength(JSON.stringify(event.reasoning), "utf8") > MAX_TEXT) throw new AtlasStreamError("STREAM_RESULT_TOO_LARGE");
      complete = event;
    } else if (event.type === "error") {
      const code = typeof event.code === "string" && /^[A-Z][A-Z0-9_]{0,79}$/.test(event.code) ? event.code : "INVALID_STREAM";
      throw new AtlasStreamError(code, event.retryable === true);
    } else throw new AtlasStreamError("INVALID_STREAM");
  };
  try {
    while (!ended) {
      signal?.throwIfAborted();
      const next = await reader.read();
      signal?.throwIfAborted();
      buffer += decoder.decode(next.value, { stream: !next.done });
      let boundary: RegExpExecArray | null;
      while ((boundary = /\r?\n\r?\n/.exec(buffer))) {
        const raw = buffer.slice(0, boundary.index);
        if (Buffer.byteLength(raw, "utf8") > MAX_FRAME) throw new AtlasStreamError("STREAM_RESULT_TOO_LARGE");
        buffer = buffer.slice(boundary.index + boundary[0].length);
        frame(raw); if (ended) break;
      }
      if (Buffer.byteLength(buffer, "utf8") > MAX_FRAME) throw new AtlasStreamError("STREAM_RESULT_TOO_LARGE");
      if (next.done && !ended) throw new AtlasStreamError("INCOMPLETE_COMPLETION");
    }
    signal?.throwIfAborted();
    const done = complete!;
    const usage = isRecord(done.usage) && ["promptTokens", "completionTokens", "totalTokens"].every(k => Number.isSafeInteger(done.usage && (done.usage as Record<string, unknown>)[k]) && Number((done.usage as Record<string, unknown>)[k]) >= 0)
      ? done.usage as unknown as StreamResult["usage"] : { promptTokens: 0, completionTokens: 0, totalTokens: 0 };
    return { modelCode: done.modelCode as string, message: { role: "assistant", content,
      ...(tools.length ? { toolCalls: tools } : {}), ...(done.reasoning ? { reasoning: done.reasoning as AtlasReasoning } : {}) },
      usage, ...(done.finishReason ? { finishReason: done.finishReason as string } : {}) };
  } catch (error) {
    // TextDecoder rejects malformed UTF-8 with a TypeError. Keep it distinct
    // from an actual reader/socket failure and never leak the decoder payload.
    if (error instanceof TypeError && (error as NodeJS.ErrnoException).code === "ERR_ENCODING_INVALID_ENCODED_DATA")
      throw new AtlasStreamError("INVALID_STREAM");
    throw error;
  } finally {
    signal?.removeEventListener("abort", cancel);
    cancel();
    reader.releaseLock();
  }
}
