import type { VersionSnapshot } from "@bidproposal/shared/proposal-configuration";
import type { TenderSourcesView } from "@bidproposal/shared/tender-sources";

export interface VersionReference {
  id: string;
  name: string;
  description: string;
  url: string;
  version: number;
  libraryId?: string;
}

/** External evidence and pinned library copies each appear in their own section. */
export function versionReferences(
  pid: string,
  sources: TenderSourcesView,
  config: VersionSnapshot,
  files: { items: { id: string; name: string; hash: string }[] },
  pins: { items: { fileId: string }[] },
): VersionReference[] {
  const external = new Set(sources.items.map((source) => source.hash));
  const selected = new Set(pins.items.map((pin) => pin.fileId));
  return [
    ...files.items
      .filter((file) => !external.has(file.hash) && !selected.has(file.id))
      .map((file) => ({
        id: file.id,
        name: file.name,
        description:
          config.files.find((input) => input.id === file.id)?.role ===
          "template"
            ? "\u6392\u7248\u6a21\u677f"
            : "\u5185\u90e8\u53c2\u8003\u8d44\u6599",
        url:
          "/api/workbench/projects/" +
          encodeURIComponent(pid) +
          "/files/" +
          encodeURIComponent(file.id),
        version: 1,
      })),
    ...config.selections.map((pin) => ({
      id: "library:" + pin.id,
      name: pin.name,
      description: "\u8d44\u6599\u5e93 \u00b7 \u56fa\u5b9a v" + pin.version,
      libraryId: pin.id,
      url:
        "/api/workbench/library/" +
        encodeURIComponent(pin.id) +
        "/versions/" +
        pin.version +
        "/file",
      version: pin.version,
    })),
  ];
}
