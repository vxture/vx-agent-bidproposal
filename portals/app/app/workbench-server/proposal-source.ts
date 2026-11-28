import { createHash } from "node:crypto";
import type { SourceReader } from "@vxture/ruyin-node-runtime";
import type { ProposalFile } from "@bidproposal/shared/proposal-configuration";
import { WorkbenchError } from "./identity";
const keywords = [
  /\u9879\u76ee\u540d\u79f0|project\s*(?:name|title)/i,
  /\u9879\u76ee\u7f16\u53f7|\u62db\u6807\u7f16\u53f7|\u91c7\u8d2d\u7f16\u53f7|tender\s*(?:no|number)/i,
  /\u91c7\u8d2d\u4eba|\u62db\u6807\u4eba|\u62db\u6807\u5355\u4f4d|purchas(?:er|ing)/i,
  /\u4ee3\u7406\u673a\u6784|\u91c7\u8d2d\u4ee3\u7406|\u62db\u6807\u4ee3\u7406|procurement\s*agency/i,
  /\u6295\u6807.*(?:\u622a\u6b62|\u65f6\u95f4)|\u63d0\u4ea4.*(?:\u622a\u6b62|\u65f6\u95f4)|\u9012\u4ea4.*(?:\u622a\u6b62|\u65f6\u95f4)|\u622a\u6b62.*(?:\u6295\u6807|\u63d0\u4ea4|\u9012\u4ea4)|bid\s*submission|submission\s*deadline/i,
  /\u9879\u76ee\u6982\u51b5|\u91c7\u8d2d\u9879\u76ee|\u9879\u76ee\u8bf4\u660e|project\s*description/i,
];
/** Bounded, local keyword retrieval. Full tender text never becomes model context. */
export class ProposalSnippets {
  private candidates: { text: string; score: number; order: number }[] = [];
  private prefix = "";
  private order = 0;
  characters = 0;
  units = 0;
  add(text: string) {
    this.characters += text.length;
    this.units++;
    if (!this.prefix) this.prefix = text.slice(0, 1000);
    const lines = text.split(/\r?\n/);
    for (let i = 0; i < lines.length; i++) {
      const score = keywords.reduce(
        (n, re) => n + (re.test(lines[i]) ? 1 : 0),
        0,
      );
      if (!score || /^.{0,80}[.\u00b7\u2026]{3,}\s*\d+\s*$/.test(lines[i]))
        continue;
      const excerpt = lines
        .slice(Math.max(0, i - 1), i + 3)
        .join("\n")
        .slice(0, 1000);
      this.candidates.push({ text: excerpt, score, order: this.order++ });
    }
    this.candidates.sort((a, b) => b.score - a.score || a.order - b.order);
    this.candidates.length = Math.min(32, this.candidates.length);
  }
  result() {
    let source = "";
    const seen = new Set<string>();
    for (const c of this.candidates) {
      const fresh = c.text
        .split(/\r?\n/)
        .filter((line) => line.trim() && !seen.has(line.trim()));
      const text = fresh.join("\n").trim();
      if (!text || source.length + text.length + 2 > 6000) continue;
      for (const line of fresh) seen.add(line.trim());
      source += (source ? "\n\n" : "") + text;
    }
    return source || this.prefix.slice(0, 1000);
  }
}
export async function readProposalSource(
  reader: SourceReader,
  file: ProposalFile,
  signal?: AbortSignal,
) {
  const bytes = Buffer.from(file.base64, "base64"),
    snippets = new ProposalSnippets();
  await reader(
    bytes,
    file.name.split(".").at(-1)!.toLowerCase(),
    () => {},
    (unit) => snippets.add(unit.text),
    signal,
  );
  const source = snippets.result();
  if (!source.trim())
    throw new WorkbenchError(
      422,
      "NO_PROJECT_TEXT",
      "\u672a\u8bfb\u53d6\u5230\u53ef\u7528\u6587\u5b57\uff0c\u8bf7\u4e0a\u4f20\u53ef\u590d\u5236\u6587\u5b57\u7684\u6587\u4ef6\uff0c\u6216\u7c98\u8d34\u9879\u76ee\u4fe1\u606f\u3002\u626b\u63cf\u4ef6\u9700\u8981\u5148\u8bc6\u522b\u6587\u5b57\u3002",
    );
  return {
    source,
    hash: createHash("sha256").update(bytes).digest("hex"),
    document: {
      name: file.name,
      characters: snippets.characters,
      excerptCharacters: source.length,
    },
  };
}
