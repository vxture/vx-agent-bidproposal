export const WRITING_STAGES = [
  "analysis",
  "requirements",
  "planning",
  "chapters",
  "review",
  "export",
] as const;
export type WritingStage = (typeof WRITING_STAGES)[number];
export function writingPath(rootId: string, versionId: string, stage = "analysis") {
  if (!WRITING_STAGES.includes(stage as WritingStage)) throw Error("Invalid writing stage");
  return (
    "/projects/" +
    encodeURIComponent(rootId) +
    "/versions/" +
    encodeURIComponent(versionId) +
    "/" +
    stage
  );
}
export function readWritingPath(path: string) {
  const match =
    /^\/projects\/([A-Za-z0-9_-]+)\/versions\/([A-Za-z0-9_-]+)\/(analysis|requirements|planning|chapters|review|export)\/?$/.exec(
      path,
    );
  return match
    ? { rootId: match[1]!, versionId: match[2]!, stage: match[3] as WritingStage }
    : undefined;
}
