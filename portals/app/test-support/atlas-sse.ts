/** Test fixture for the published Atlas854e3fd9 SSE wire, not a provider emulator. */
export function atlasFixtureSse(body: Record<string, unknown>): string {
  const message = body.message as Record<string, unknown> | null;
  const events: unknown[] = [];
  if (!message) events.push({ type: "text", delta: null });
  else {
    if (message.content) events.push({ type: "text", delta: message.content });
    if (Array.isArray(message.toolCalls)) for (const toolCall of message.toolCalls) events.push({ type: "tool_call", toolCall });
  }
  events.push({ type: "done", modelCode: body.modelCode, usage: body.usage, finishReason: body.finishReason, ...(message?.reasoning ? { reasoning: message.reasoning } : {}) });
  return events.map(event => "data: " + JSON.stringify(event) + "\n\n").join("") + "data: [DONE]\n\n";
}
