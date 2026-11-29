export const PAGE_NUMBER_MAX = 32768;
export const PAGE_SLOT_TYPES = [
  "none",
  "projectName",
  "documentName",
  "documentNumber",
  "pageNumber",
  "text",
] as const;
export type PageSlotType = (typeof PAGE_SLOT_TYPES)[number];
export interface PageSlot {
  type: PageSlotType;
  text: string;
}
export interface PageFurniture {
  source: "custom" | "template";
  header: Record<"left" | "center" | "right", PageSlot>;
  footer: Record<"left" | "center" | "right", PageSlot>;
  pageNumberFormat: "page-total" | "page" | "fraction";
  startAt: number;
  showOnCover: boolean;
  headerLine: boolean;
  footerLine: boolean;
}
export function defaultPageFurniture(template = false): PageFurniture {
  const slot = (type: PageSlotType): PageSlot => ({ type, text: "" });
  return {
    source: template ? "template" : "custom",
    header: {
      left: slot("projectName"),
      center: slot("documentName"),
      right: slot("documentNumber"),
    },
    footer: {
      left: slot("none"),
      center: slot("pageNumber"),
      right: slot("none"),
    },
    pageNumberFormat: "page-total",
    startAt: 1,
    showOnCover: false,
    headerLine: false,
    footerLine: false,
  };
}
/** Shape validation permits an unfinished page number in a private draft. */
export function normalizePageFurniture(raw: unknown): PageFurniture {
  const bad = () => {
    throw Error("Invalid page header/footer configuration");
  };
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return bad();
  const v = raw as Record<string, unknown>;
  if (
    !["custom", "template"].includes(v.source as string) ||
    !["page-total", "page", "fraction"].includes(
      v.pageNumberFormat as string,
    ) ||
    !Number.isSafeInteger(v.startAt) ||
    Math.abs(Number(v.startAt)) > 99999 ||
    ["showOnCover", "headerLine", "footerLine"].some(
      (key) => typeof v[key] !== "boolean",
    )
  )
    return bad();
  const band = (value: unknown): PageFurniture["header"] => {
    if (!value || typeof value !== "object" || Array.isArray(value))
      return bad();
    const result = {} as PageFurniture["header"];
    for (const position of ["left", "center", "right"] as const) {
      const item = (value as Record<string, unknown>)[position] as PageSlot;
      if (
        !item ||
        !PAGE_SLOT_TYPES.includes(item.type) ||
        typeof item.text !== "string" ||
        item.text.length > 120 ||
        /[\x00-\x1f\x7f]/.test(item.text)
      )
        return bad();
      result[position] = { type: item.type, text: item.text };
    }
    return result;
  };
  return {
    source: v.source as PageFurniture["source"],
    header: band(v.header),
    footer: band(v.footer),
    pageNumberFormat: v.pageNumberFormat as PageFurniture["pageNumberFormat"],
    startAt: Number(v.startAt),
    showOnCover: v.showOnCover as boolean,
    headerLine: v.headerLine as boolean,
    footerLine: v.footerLine as boolean,
  };
}
export function pageFurnitureIssue(raw: unknown): string | undefined {
  try {
    const v = normalizePageFurniture(raw);
    if (v.source === "template") return;
    if (v.startAt < 1 || v.startAt > PAGE_NUMBER_MAX)
      return "\u8d77\u59cb\u9875\u7801\u8bf7\u586b\u5199 1\u201332768 \u7684\u6574\u6570\u3002";
    if (
      [...Object.values(v.header), ...Object.values(v.footer)].some(
        (slot) => slot.type === "text" && !slot.text.trim(),
      )
    )
      return "\u8bf7\u586b\u5199\u9875\u7709\u9875\u811a\u7684\u81ea\u5b9a\u4e49\u6587\u5b57\u3002";
  } catch {
    return "\u9875\u7709\u9875\u811a\u914d\u7f6e\u65e0\u6548\u3002";
  }
}
