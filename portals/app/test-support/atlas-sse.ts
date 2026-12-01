/** Test fixture for the published Atlas854e3fd9 SSE wire, not a provider emulator. */
export function atlasRequestInput(body: {messages:Array<{content:string}>;tools?:Array<{name:string}>}) {
  if (body.tools?.some(tool=>tool.name==='report_verdict')) {
    const data=JSON.parse(body.messages[1]!.content);
    return JSON.parse(data.context[0].content.text);
  }
  const line=body.messages[0]!.content.split('\n').find(line=>line.startsWith('{"kind":"text","text":'));
  if (!line) throw Error('Expected the pinned source context');
  return JSON.parse(JSON.parse(line).text);
}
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
