import {
  DEFAULT_REQUIREMENTS,
  type WritingRequirements,
  type CompilationStage,
} from "./compilations";
import type { ResourcePerson } from "./resources";
import type { CompilationList } from "./compilations";
import type { projectRecord } from "./project-records";
import {
  defaultPageFurniture,
  pageFurnitureIssue,
  type PageFurniture,
} from "./page-furniture";
export interface ProposalInformation {
  number: string;
  name: string;
  shortName: string;
  tenderNumber: string;
  customer: string;
  agency?: string;
  /** Legacy project data only. New bid identity belongs to VersionSettings. */
  bidder?: string;
  ownerId: string;
  deadline: string;
  description: string;
}
export interface VersionSettings {
  label: string;
  ownerId: string;
  bidder?: string;
  authorizedRepresentative?: string;
  lot: string;
  scopeMode?: "all" | "lots" | "custom";
  title: string;
  documentName: string;
  templateFileId?: string;
  pageFurniture?: PageFurniture;
  requirements: WritingRequirements;
}
export interface ProposalFile {
  name: string;
  base64: string;
  role: "tender" | "attachment" | "clarification" | "template";
}
export interface VersionInputs {
  files: ProposalFile[];
  selections: {
    id: string;
    version: number;
  }[];
}
export interface ProposalCreation {
  requestId: string;
  project: ProposalInformation;
  version: VersionSettings;
  inputs: VersionInputs;
}
export const PROPOSAL_SCHEMA_VERSION = 1;
export interface ProposalDraftValue extends ProposalCreation {
  schemaVersion?: typeof PROPOSAL_SCHEMA_VERSION;
  step?: number;
  sourceId: string;
  startStage: CompilationStage;
  reuseLibrary: boolean;
}
export interface ProposalSnapshot {
  rootId: string;
  revision: number;
  value: ProposalInformation;
  owner?: ResourcePerson;
  archived: boolean;
}
export interface VersionSnapshot {
  owner?: ResourcePerson;
  revision: number;
  planRevision: number;
  deliveryRevision: number;
  value: VersionSettings;
  projectSnapshot: ProposalInformation;
  selectionRevision: number;
  files: {
    id: string;
    name: string;
    role?: string;
  }[];
  selections: {
    id: string;
    name: string;
    version: number;
  }[];
}
export interface ProposalVersionOverview {
  id: string;
  owner?: ResourcePerson;
  bidder: string;
  scope: string;
  pages: number;
  volume: WritingRequirements["volume"];
  quality?: WritingRequirements["quality"];
  materialCount: number;
  knowledgeCount: number;
  templateCount: number;
  resultCount: number;
  results: {
    id: string;
    title: string;
    formats: string[];
    updatedAt: string;
  }[];
  updatedAt?: string;
  activity: "idle" | "running" | "waiting" | "paused";
  record?: ReturnType<typeof projectRecord>;
}
export interface ProposalOverview {
  project: ProposalSnapshot;
  versions: CompilationList;
  summaries: ProposalVersionOverview[];
}
export const EMPTY_PROPOSAL: ProposalInformation = {
  number: "",
  name: "",
  shortName: "",
  tenderNumber: "",
  customer: "",
  agency: "",
  ownerId: "",
  deadline: "",
  description: "",
};
export const firstVersion = (ownerId = ""): VersionSettings => ({
  label: "V01",
  ownerId,
  bidder: "",
  authorizedRepresentative: "",
  lot: "",
  title: "",
  documentName: "",
  pageFurniture: defaultPageFurniture(),
  requirements: { ...DEFAULT_REQUIREMENTS },
});

/** Undefined legacy fields may inherit a frozen snapshot; empty strings never do. */
export const versionBidIdentity = (
  version: Pick<VersionSettings, "bidder" | "authorizedRepresentative">,
  legacy?: { bidder?: string; authorizedRepresentative?: string },
) => ({
  bidder: version.bidder ?? legacy?.bidder ?? "",
  authorizedRepresentative:
    version.authorizedRepresentative ?? legacy?.authorizedRepresentative ?? "",
});

export interface ProposalConfigurationIssue {
  step: 1 | 2 | 3 | 4 | 5;
  field: string;
  message: string;
}

/** Creation is validated as a whole; navigation and drafts accept incomplete values. */
export function proposalCreationIssues(
  value: ProposalCreation,
): ProposalConfigurationIssue[] {
  const issues: ProposalConfigurationIssue[] = [];
  const add = (
    step: ProposalConfigurationIssue["step"],
    field: string,
    message: string,
  ) => issues.push({ step, field, message });
  const text = (
    step: ProposalConfigurationIssue["step"],
    field: string,
    label: string,
    input: string | undefined,
    max: number,
    required = false,
    multiline = false,
  ) => {
    if (required && !input?.trim())
      add(step, field, "\u8bf7\u586b\u5199" + label + "\u3002");
    else if (
      (input?.length || 0) > max ||
      /[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(input || "") ||
      (!multiline && /[\r\n]/.test(input || ""))
    )
      add(
        step,
        field,
        label +
          "\u683c\u5f0f\u65e0\u6548\u6216\u8d85\u8fc7 " +
          max +
          " \u5b57\u3002",
      );
  };
  const p = value.project,
    v = value.version,
    r = v.requirements;
  text(1, "project.name", "\u9879\u76ee\u540d\u79f0", p.name, 120, true);
  text(1, "project.ownerId", "\u603b\u8d1f\u8d23\u4eba", p.ownerId, 200, true);
  for (const [key, label, max] of [
    ["number", "\u9879\u76ee\u7f16\u53f7", 60],
    ["shortName", "\u9879\u76ee\u7b80\u79f0", 60],
    ["tenderNumber", "\u62db\u6807\u7f16\u53f7", 80],
    ["customer", "\u62db\u6807\u5355\u4f4d", 160],
    ["agency", "\u4ee3\u7406\u673a\u6784", 160],
  ] as const)
    text(1, "project." + key, label, p[key], max);
  text(
    1,
    "project.description",
    "\u9879\u76ee\u8bf4\u660e",
    p.description,
    2000,
    false,
    true,
  );
  text(2, "version.bidder", "\u6295\u6807\u4e3b\u4f53", v.bidder, 160);
  text(
    2,
    "version.authorizedRepresentative",
    "\u6388\u6743\u4ee3\u8868",
    v.authorizedRepresentative,
    80,
  );
  const number = p.number.trim();
  if (
    number &&
    (!/^[A-Za-z0-9][A-Za-z0-9._/-]{0,59}$/.test(number) ||
      /^(?:[a-f0-9]{32}|[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/i.test(
        number,
      ))
  )
    add(
      1,
      "project.number",
      "\u9879\u76ee\u7f16\u53f7\u8bf7\u4f7f\u7528\u5b57\u6bcd\u3001\u6570\u5b57\u548c\u5206\u9694\u7b26\uff0c\u4e0d\u4f7f\u7528\u5185\u90e8\u6807\u8bc6\u3002",
    );
  if (
    p.deadline &&
    (p.deadline.length > 40 || !Number.isFinite(Date.parse(p.deadline)))
  )
    add(
      1,
      "project.deadline",
      "\u8bf7\u9009\u62e9\u6709\u6548\u7684\u6295\u6807\u65f6\u95f4\u3002",
    );
  if (!value.inputs.files.some((file) => file.role === "tender"))
    add(1, "inputs.tender", "\u8bf7\u4e0a\u4f20\u62db\u6807\u6587\u4ef6\u3002");
  text(2, "version.label", "\u7248\u672c\u540d\u79f0", v.label, 60, true);
  text(
    2,
    "version.ownerId",
    "\u7248\u672c\u8d1f\u8d23\u4eba",
    v.ownerId,
    200,
    true,
  );
  const scope = v.scopeMode || (v.lot ? "custom" : "all");
  if (!["all", "lots", "custom"].includes(scope))
    add(
      2,
      "version.scopeMode",
      "\u8bf7\u9009\u62e9\u6709\u6548\u7684\u54cd\u5e94\u8303\u56f4\u3002",
    );
  text(
    2,
    "version.lot",
    "\u54cd\u5e94\u6807\u5305\u6216\u8303\u56f4",
    v.lot,
    500,
    scope !== "all",
  );
  if (!Number.isInteger(r.pages) || r.pages < 1 || r.pages > 3000)
    add(
      2,
      "version.requirements.pages",
      "\u76ee\u6807\u9875\u6570\u8bf7\u586b\u5199 1\u20133000 \u7684\u6574\u6570\u3002",
    );
  for (const [key, label, options] of [
    [
      "volume",
      "\u6807\u4e66\u7c7b\u578b",
      ["technical", "commercial", "combined"],
    ],
    ["figures", "\u56fe\u8868\u5bc6\u5ea6", ["none", "selective", "rich"]],
    [
      "quality",
      "\u8d28\u91cf\u76ee\u6807",
      ["low", "normal", "high", "very-high"],
    ],
    [
      "mode",
      "\u4f9b\u5e94\u5546\u5448\u73b0",
      ["metrics", "providers", "on-demand", "named", "anonymous"],
    ],
  ] as const) {
    if (!(options as readonly string[]).includes(r[key]))
      add(
        2,
        "version.requirements." + key,
        "\u8bf7\u9009\u62e9\u6709\u6548\u7684" + label + "\u3002",
      );
  }
  text(
    2,
    "version.requirements.providers",
    "\u4f9b\u5e94\u5546\u8bf4\u660e",
    r.providers,
    4000,
    false,
    true,
  );
  text(
    2,
    "version.requirements.brief",
    "\u7f16\u5236\u8981\u6c42",
    r.brief,
    4000,
    false,
    true,
  );
  text(4, "version.title", "\u6210\u679c\u540d\u79f0", v.title, 120);
  if (v.pageFurniture) {
    const issue = pageFurnitureIssue(v.pageFurniture);
    if (issue) add(4, "version.pageFurniture", issue);
  }
  text(
    4,
    "version.documentName",
    "\u9875\u7709\u6587\u4ef6\u540d\u79f0",
    v.documentName,
    80,
  );
  if (value.inputs.files.length > 15)
    add(
      3,
      "inputs.files",
      "\u672c\u7248\u539f\u4ef6\u6700\u591a 15 \u4efd\u3002",
    );
  let bytes = 0;
  for (const file of value.inputs.files) {
    if (
      !file.name.trim() ||
      file.name.length > 200 ||
      /[\\/\r\n\x00-\x1f]/.test(file.name) ||
      !/\.(pdf|docx|md)$/i.test(file.name) ||
      !["tender", "attachment", "clarification", "template"].includes(
        file.role,
      ) ||
      (file.role === "template" && !/\.docx$/i.test(file.name)) ||
      !file.base64 ||
      file.base64.length % 4 !== 0 ||
      !/^[A-Za-z0-9+/]*={0,2}$/.test(file.base64)
    )
      add(
        3,
        "inputs.files",
        "\u8bf7\u91cd\u65b0\u9009\u62e9\u683c\u5f0f\u6709\u6548\u7684\u539f\u4ef6\uff1a" +
          file.name,
      );
    bytes +=
      file.base64.length * 0.75 - (file.base64.match(/=+$/)?.[0].length || 0);
  }
  if (bytes > 20 * 1024 * 1024)
    add(
      3,
      "inputs.files",
      "\u672c\u7248\u539f\u4ef6\u603b\u91cf\u4e0d\u80fd\u8d85\u8fc7 20 MiB\u3002",
    );
  if (value.inputs.files.filter((file) => file.role === "template").length > 1)
    add(
      3,
      "inputs.files",
      "\u6392\u7248\u6a21\u677f\u53ea\u80fd\u9009\u62e9\u4e00\u4efd\u3002",
    );
  if (
    value.inputs.selections.length > 100 ||
    new Set(value.inputs.selections.map((pin) => pin.id)).size !==
      value.inputs.selections.length ||
    value.inputs.selections.some(
      (pin) => !pin.id || !Number.isInteger(pin.version) || pin.version < 1,
    )
  )
    add(
      3,
      "inputs.selections",
      "\u8bf7\u68c0\u67e5\u6240\u9009\u8d44\u6599\uff1a\u6700\u591a 100 \u4efd\uff0c\u6bcf\u4efd\u8d44\u6599\u9009\u62e9\u4e00\u4e2a\u6709\u6548\u7248\u672c\u3002",
    );
  return issues;
}
