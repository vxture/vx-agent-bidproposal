import {
  normalizePageFurniture,
  pageFurnitureIssue,
} from "@bidproposal/shared/page-furniture";
import { createHash } from "node:crypto";
import type { BidRuntime } from "./service";
import {
  WorkbenchError,
  type Principal,
  type WorkbenchAccess,
} from "./identity";
import { getBidPlanPolicy } from "../entitlement/bid-plan-policy";
import {
  resourceMembers,
  rememberResourceMember,
} from "./resource-configuration";
import {
  readPlan,
  encodePlan,
  writingRequirements,
  type VersionInitialization,
} from "./compilations";
import { mediaTypeOf } from "@vxture/ruyin-node-runtime";
import {
  COMPILATION_STAGES,
  DEFAULT_REQUIREMENTS,
} from "@bidproposal/shared/compilations";
import {
  PROPOSAL_SCHEMA_VERSION,
  type ProposalDraftValue,
} from "@bidproposal/shared/proposal-configuration";
import {
  EMPTY_PROPOSAL,
  firstVersion,
  proposalCreationIssues,
  versionBidIdentity,
  type ProposalInformation,
  type VersionSettings,
  type ProposalCreation,
  type VersionInputs,
} from "@bidproposal/shared/proposal-configuration";
const projectPrefix = "runtime_auth_proposal_",
  creationPrefix = "runtime_auth_creation_",
  versionKey = "runtime_auth_version_configuration";
const planInformation = (
  project: ProposalInformation,
  version: VersionSettings,
) => ({
  responseScope: version.lot,
  versionInformation: versionBidIdentity(version, project),
  projectInformation: {
    number: project.number,
    name: project.name,
    tenderNumber: project.tenderNumber,
    customer: project.customer,
    agency: project.agency || "",
    description: project.description,
  },
});
const store = (service: BidRuntime) =>
  service.storage.openLibraryStore(service.scope().workspaceId, "bidproposal")
    .store;
const fail = (message: string, status = 400): never => {
  throw new WorkbenchError(status, "PROPOSAL_CONFIGURATION", message);
};
const readPageFurniture = (raw: unknown) => {
  try {
    return normalizePageFurniture(raw);
  } catch {
    return fail("\u9875\u7709\u9875\u811a\u914d\u7f6e\u65e0\u6548\u3002");
  }
};
const record = (input: unknown): Record<string, unknown> => {
  if (!input || typeof input !== "object" || Array.isArray(input))
    return fail("\u914d\u7f6e\u5185\u5bb9\u4e0d\u5b8c\u6574");
  return input as Record<string, unknown>;
};
function string(
  input: Record<string, unknown>,
  key: string,
  max: number,
  required = false,
) {
  const value = input[key] ?? "";
  if (
    typeof value !== "string" ||
    value.length > max ||
    /[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(value) ||
    (key !== "description" && /[\r\n]/.test(value))
  )
    return fail("\u5b57\u6bb5\u5185\u5bb9\u65e0\u6548\uff1a" + key);
  if (required && !value.trim())
    return fail("\u8bf7\u586b\u5199\u5fc5\u586b\u4fe1\u606f");
  return value.trim();
}
function person(service: BidRuntime, id: string, principal: Principal) {
  if (id === principal.sub)
    return {
      id,
      name: principal.displayName || "\u5f53\u524d\u6210\u5458",
      ...(principal.avatarSrc ? { avatarSrc: principal.avatarSrc } : {}),
    };
  const member = resourceMembers(service).items.find((item) => item.id === id);
  if (!member)
    return fail(
      "\u8bf7\u9009\u62e9\u5f53\u524d\u5de5\u4f5c\u533a\u5df2\u8bb0\u5f55\u7684\u6210\u5458",
    );
  return member;
}
export function validateInformation(raw: unknown): ProposalInformation {
  const v = record(raw),
    value: ProposalInformation = {
      number: string(v, "number", 60),
      name: string(v, "name", 120, true),
      shortName: string(v, "shortName", 60),
      tenderNumber: string(v, "tenderNumber", 80),
      customer: string(v, "customer", 160),
      agency: string(v, "agency", 160),
      ownerId: string(v, "ownerId", 200, true),
      deadline: string(v, "deadline", 40),
      description: string(v, "description", 2000),
    };
  if (value.number && !/^[A-Za-z0-9][A-Za-z0-9._/-]{0,59}$/.test(value.number))
    fail(
      "\u9879\u76ee\u7f16\u53f7\u4ec5\u4f7f\u7528\u5b57\u6bcd\u3001\u6570\u5b57\u548c\u5206\u9694\u7b26",
    );
  if (
    /^(?:[a-f0-9]{32}|[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/i.test(
      value.number,
    )
  )
    fail("\u8bf7\u4f7f\u7528\u4e1a\u52a1\u7f16\u53f7");
  if (value.deadline && !Number.isFinite(Date.parse(value.deadline)))
    fail("\u622a\u6b62\u65f6\u95f4\u65e0\u6548");
  return value;
}
export function validateVersion(raw: unknown): VersionSettings {
  const v = record(raw);
  const lot = string(v, "lot", 500);
  const scopeMode = v.scopeMode ?? (lot ? "custom" : "all");
  if (!["all", "lots", "custom"].includes(scopeMode as string))
    fail("Invalid response scope option");
  if (scopeMode !== "all" && !lot)
    fail("\u8bf7\u586b\u5199\u54cd\u5e94\u6807\u5305\u6216\u8303\u56f4");
  const pageFurniture =
    v.pageFurniture === undefined
      ? undefined
      : readPageFurniture(v.pageFurniture);
  if (pageFurniture) {
    const issue = pageFurnitureIssue(pageFurniture);
    if (issue) fail(issue);
  }
  return {
    ...(pageFurniture ? { pageFurniture } : {}),
    label: string(v, "label", 60, true),
    ownerId: string(v, "ownerId", 200, true),
    bidder: string(v, "bidder", 160),
    authorizedRepresentative: string(v, "authorizedRepresentative", 80),
    lot: scopeMode === "all" ? "" : lot,
    scopeMode: scopeMode as VersionSettings["scopeMode"],
    title: string(v, "title", 120),
    documentName: string(v, "documentName", 80),
    templateFileId: string(v, "templateFileId", 100),
    requirements: writingRequirements(v.requirements),
  };
}
function uniqueNumber(service: BidRuntime, number: string, except?: string) {
  for (const row of store(service).listProductDocuments(
    "bidproposal",
    creationPrefix,
  )) {
    const reserved = JSON.parse(row.markdown);
    if (
      reserved.id !== except &&
      reserved.state !== "ready" &&
      reserved.information.number.toLowerCase() === number.toLowerCase()
    )
      fail(
        "\u9879\u76ee\u7f16\u53f7\u5df2\u88ab\u5360\u7528\uff0c\u8bf7\u91cd\u8bd5\u539f\u521b\u5efa\u8bf7\u6c42",
        409,
      );
  }
  for (const row of store(service).listProductDocuments(
    "bidproposal",
    projectPrefix,
  )) {
    const value = JSON.parse(row.markdown);
    if (
      row.id !== projectPrefix + except &&
      value.value.number.toLowerCase() === number.toLowerCase()
    )
      fail("\u9879\u76ee\u7f16\u53f7\u5df2\u88ab\u4f7f\u7528", 409);
  }
}
function allocate(service: BidRuntime) {
  const date = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  })
    .format()
    .replace(/\D/g, "");
  const s = store(service),
    key = "proposal_sequence_" + date,
    row = s.getProductDocument("bidproposal", key),
    n = Number(row?.markdown || 0) + 1;
  if (!s.putProductDocument("bidproposal", key, String(n), row?.revision || 0))
    fail("\u7f16\u53f7\u5df2\u53d8\u5316\uff0c\u8bf7\u91cd\u8bd5", 409);
  return "BID-" + date + "-" + String(n).padStart(4, "0");
}
export const reserveProposalNumber = (service: BidRuntime) => ({
  number: allocate(service),
});
export function hiddenProposals(service: BidRuntime) {
  return new Set(
    store(service)
      .listProductDocuments("bidproposal", creationPrefix)
      .map((row) => JSON.parse(row.markdown))
      .filter((row) => row.state !== "ready")
      .map((row) => row.id as string),
  );
}
export function storedInformation(service: BidRuntime, id: string) {
  const rootId = service.compilations.rootId(id),
    row = store(service).getProductDocument(
      "bidproposal",
      projectPrefix + rootId,
    );
  return row
    ? { revision: row.revision, ...JSON.parse(row.markdown) }
    : undefined;
}
export async function projectConfiguration(service: BidRuntime, id: string) {
  const view = await service.checkProject(id),
    rootId = service.compilations.rootId(id),
    saved = storedInformation(service, rootId);
  const responsibility = service.documents.get(
    rootId,
    "bidproposal",
    "runtime_project_responsibility",
  );
  const owner =
    saved?.owner ||
    (responsibility ? JSON.parse(responsibility.markdown).owner : undefined);
  return {
    rootId,
    revision: saved?.revision || 0,
    value: saved?.value || {
      ...EMPTY_PROPOSAL,
      name: view.meta.name,
      ownerId: owner?.id || "",
    },
    owner,
    archived: !!view.meta.archivedAt,
  };
}
function put(service: BidRuntime, id: string, key: string, value: unknown) {
  const saved = service.documents.get(id, "bidproposal", key);
  if (
    !service.documents.put(
      id,
      "bidproposal",
      key,
      typeof value === "string" ? value : JSON.stringify(value),
      saved?.revision || 0,
    )
  )
    fail(
      "\u914d\u7f6e\u5df2\u53d8\u5316\uff0c\u8bf7\u91cd\u65b0\u8bfb\u53d6",
      409,
    );
}
export async function saveProjectConfiguration(
  service: BidRuntime,
  id: string,
  raw: unknown,
  revision: number,
  principal: Principal,
) {
  await service.checkProject(id, true);
  const current = await projectConfiguration(service, id);
  if (current.revision !== revision)
    fail(
      "\u9879\u76ee\u4fe1\u606f\u5df2\u53d8\u5316\uff0c\u8bf7\u91cd\u65b0\u8bfb\u53d6\u540e\u4fee\u6539",
      409,
    );
  const value = {
    ...validateInformation(raw),
    ...(current.value.bidder !== undefined
      ? { bidder: current.value.bidder }
      : {}),
  };
  const owner =
    current.owner?.id === value.ownerId
      ? current.owner
      : person(service, value.ownerId, principal);
  value.number = value.number || current.value.number || allocate(service);
  uniqueNumber(service, value.number, current.rootId);
  const versions = await service.compilations.list(current.rootId);
  if (versions.projectName !== value.name)
    await service.compilations.rename(
      current.rootId,
      { revision: versions.revision, projectName: value.name },
      principal.sub,
    );
  const old = storedInformation(service, id);
  const history = [
    ...(old?.history || []),
    {
      at: new Date().toISOString(),
      actorId: principal.sub,
      before: current.value,
      after: value,
    },
  ];
  if (
    !store(service).putProductDocument(
      "bidproposal",
      projectPrefix + current.rootId,
      JSON.stringify({
        schemaVersion: PROPOSAL_SCHEMA_VERSION,
        value,
        owner,
        history,
      }),
      revision,
    )
  )
    fail("\u9879\u76ee\u4fe1\u606f\u5df2\u53d8\u5316", 409);
  const responsibility = service.documents.get(
    current.rootId,
    "bidproposal",
    "runtime_project_responsibility",
  );
  put(service, current.rootId, "runtime_project_responsibility", {
    ...(responsibility ? JSON.parse(responsibility.markdown) : {}),
    owner,
  });
  return projectConfiguration(service, id);
}
export async function versionConfiguration(service: BidRuntime, id: string) {
  await service.checkProject(id);
  const row = service.documents.get(id, "bidproposal", versionKey),
    plan = service.documents.get(id, "bidproposal", "bid_plan"),
    delivery = service.documents.get(
      id,
      "bidproposal",
      "bid_delivery_settings",
    ),
    group = await service.compilations.list(id),
    info = await projectConfiguration(service, id);
  const saved = row ? JSON.parse(row.markdown) : {},
    settings = delivery ? JSON.parse(delivery.markdown) : {};
  const planState = readPlan(plan?.markdown),
    planIdentity = planState.versionInformation as
      | Pick<VersionSettings, "bidder" | "authorizedRepresentative">
      | undefined,
    legacyPlan = planState.projectInformation as
      | { bidder?: string }
      | undefined;
  const value: VersionSettings = {
    ...firstVersion(info.value.ownerId),
    ...saved.value,
    ...versionBidIdentity(
      {
        bidder: saved.value?.bidder ?? planIdentity?.bidder,
        authorizedRepresentative:
          saved.value?.authorizedRepresentative ??
          planIdentity?.authorizedRepresentative,
      },
      {
        bidder:
          saved.projectSnapshot?.bidder ??
          legacyPlan?.bidder ??
          info.value.bidder,
      },
    ),
    pageFurniture: settings.pageFurniture ?? saved.value?.pageFurniture,
    label: group.items.find((item) => item.id === id)!.label,
    requirements: writingRequirements({
      ...readPlan(plan?.markdown),
      brief: readPlan(plan?.markdown).brief ?? "",
    }),
    templateFileId: settings.template?.id || "",
    title: settings.title || saved.value?.title || "",
    documentName:
      settings.fields?.documentName || saved.value?.documentName || "",
  };
  return {
    revision: row?.revision || 0,
    planRevision: plan?.revision || 0,
    deliveryRevision: delivery?.revision || 0,
    value,
    projectSnapshot: saved.projectSnapshot || info.value,
    selectionRevision: service.library.selections(id, "bidproposal").revision,
    owner:
      resourceMembers(service).items.find(
        (person) => person.id === value.ownerId,
      ) || (info.owner?.id === value.ownerId ? info.owner : undefined),
    files: service.storage
      .openHostStore(id)!
      .listFiles()
      .filter(
        (file) =>
          !service.library
            .selections(id, "bidproposal")
            .items.some((pin) => pin.fileId === file.id),
      )
      .map((file) => ({
        id: file.id,
        name: file.name,
        role: saved.fileRoles?.[file.id],
      })),
    selections: service.library
      .selections(id, "bidproposal")
      .items.map((item) => ({
        id: item.id,
        name: item.name,
        version: item.version,
      })),
  };
}
export async function saveVersionConfiguration(
  service: BidRuntime,
  id: string,
  body: Record<string, unknown>,
  principal: Principal,
) {
  await service.checkProject(id, true);
  const current = await versionConfiguration(service, id);
  if (
    body.revision !== current.revision ||
    body.planRevision !== current.planRevision ||
    body.deliveryRevision !== current.deliveryRevision ||
    (body.selectionRevision !== undefined &&
      body.selectionRevision !== current.selectionRevision)
  )
    fail(
      "\u7248\u672c\u914d\u7f6e\u5df2\u53d8\u5316\uff0c\u8bf7\u91cd\u65b0\u8bfb\u53d6",
      409,
    );
  const rawValue = record(body.value);
  const value = validateVersion({
    ...rawValue,
    bidder: rawValue.bidder ?? current.value.bidder,
    authorizedRepresentative:
      rawValue.authorizedRepresentative ??
      current.value.authorizedRepresentative,
  });
  if (current.owner?.id !== value.ownerId)
    person(service, value.ownerId, principal);
  const inputs =
    body.inputs === undefined
      ? undefined
      : validateInputs(service, body.inputs);
  const template = value.templateFileId
    ? service.storage.openHostStore(id)!.getFile(value.templateFileId)
    : undefined;
  if (value.templateFileId && (!template || !/\.docx$/i.test(template.name)))
    fail("\u6240\u9009\u6392\u7248\u6a21\u677f\u4e0d\u53ef\u7528");
  await service.assertCompilationIdle(id);
  if (inputs)
    await service.admitProposalFiles(
      inputs.files.map((f) => Buffer.from(f.base64, "base64")),
      principal,
    );
  service.sources.guardInputFiles(id, inputs?.files || []);
  const initialized = inputs
    ? await initializeInputs(service, id, inputs)
    : undefined;
  if (inputs) {
    for (const pin of service.library.selections(id, "bidproposal").items) {
      if (!inputs.selections.some((p) => p.id === pin.id))
        service.library.unpin(
          service.scope(),
          id,
          pin.id,
          service.library.selections(id, "bidproposal").revision,
        );
    }
  }
  const group = await service.compilations.list(id);
  await service.compilations.rename(
    id,
    { revision: group.revision, label: value.label },
    principal.sub,
  );
  const plan = readPlan(
    service.documents.get(id, "bidproposal", "bid_plan")?.markdown,
  );
  const changed =
    JSON.stringify(current.value.requirements) !==
    JSON.stringify(value.requirements);
  put(
    service,
    id,
    "bid_plan",
    encodePlan({
      ...plan,
      ...value.requirements,
      ...planInformation(current.projectSnapshot, value),
      template:
        initialized?.template ||
        (template
          ? { id: template.id, name: template.name, hash: template.hash }
          : null),
      ...(changed ||
      value.bidder !== current.value.bidder ||
      value.authorizedRepresentative !==
        current.value.authorizedRepresentative ||
      value.lot !== current.value.lot ||
      value.templateFileId !== (current.value.templateFileId || "") ||
      inputs?.files.length ||
      (inputs &&
        JSON.stringify(inputs.selections) !==
          JSON.stringify(
            current.selections.map(({ id, version }) => ({ id, version })),
          ))
        ? { approved: false }
        : {}),
    }),
  );
  const row = service.documents.get(id, "bidproposal", versionKey),
    old = row ? JSON.parse(row.markdown) : {};
  put(service, id, versionKey, {
    ...old,
    schemaVersion: PROPOSAL_SCHEMA_VERSION,
    value,
    fileRoles: { ...old.fileRoles, ...initialized?.roles },
    projectSnapshot: current.projectSnapshot,
    updatedBy: principal.sub,
    updatedAt: new Date().toISOString(),
  });
  const delivery = service.documents.get(
      id,
      "bidproposal",
      "bid_delivery_settings",
    ),
    settings = delivery ? JSON.parse(delivery.markdown) : {};
  put(service, id, "bid_delivery_settings", {
    ...settings,
    ...(value.pageFurniture ? { pageFurniture: value.pageFurniture } : {}),
    title: value.title || current.projectSnapshot.name,
    template:
      initialized?.template ||
      (template
        ? { id: template.id, name: template.name, hash: template.hash }
        : null),
    fields: {
      projectName: current.projectSnapshot.name,
      documentNumber: current.projectSnapshot.tenderNumber,
      ...settings.fields,
      documentName: value.documentName || "\u6295\u6807\u6587\u4ef6",
    },
  });
  return versionConfiguration(service, id);
}
export function validateInputs(
  service: BidRuntime,
  raw: unknown,
): VersionInputs {
  const v = record(raw);
  if (
    !Array.isArray(v.files) ||
    v.files.length > 15 ||
    !Array.isArray(v.selections) ||
    v.selections.length > 100
  )
    fail("\u8d44\u6599\u6570\u91cf\u8d85\u51fa\u9650\u5236");
  let total = 0;
  const files = (v.files as unknown[]).map((raw) => {
    const f = record(raw),
      name = string(f, "name", 200, true),
      role = string(f, "role", 30);
    if (
      !["tender", "attachment", "clarification", "template"].includes(role) ||
      /[\\/]/.test(name) ||
      !/\.(pdf|docx|md)$/i.test(name) ||
      (role === "template" && !/\.docx$/i.test(name)) ||
      typeof f.base64 !== "string" ||
      f.base64.length % 4 !== 0 ||
      !/^[A-Za-z0-9+/]*={0,2}$/.test(f.base64)
    )
      fail(
        "\u8bf7\u9009\u62e9\u6709\u6548\u7684 PDF\u3001DOCX \u6216 Markdown \u539f\u4ef6",
      );
    const bytes = Buffer.from(f.base64 as string, "base64");
    if (bytes.toString("base64") !== f.base64)
      fail("\u6587\u4ef6\u5185\u5bb9\u7f16\u7801\u65e0\u6548");
    total += bytes.length;
    if (
      !bytes.length ||
      bytes.length > 20 * 1024 * 1024 ||
      total > 20 * 1024 * 1024
    )
      fail(
        "\u672c\u6b21\u6587\u4ef6\u603b\u91cf\u4e0d\u80fd\u8d85\u8fc7 20 MiB",
      );
    return {
      name,
      role: role as VersionInputs["files"][number]["role"],
      base64: f.base64 as string,
    };
  });
  const selections = (v.selections as unknown[]).map((raw) => {
    const r = record(raw),
      id = string(r, "id", 100, true),
      version = r.version;
    if (!Number.isSafeInteger(version) || Number(version) < 1)
      fail("\u8d44\u6599\u7248\u672c\u65e0\u6548");
    const item = service.library.get(service.scope(), id);
    if (!item?.versions.some((v) => v.version === version))
      fail(
        "\u6240\u9009\u8d44\u6599\u6216\u7248\u672c\u5df2\u4e0d\u53ef\u7528",
        409,
      );
    if (
      item?.versions.find((v) => v.version === version)?.reading?.state !==
      "completed"
    )
      fail(
        "\u6240\u9009\u8d44\u6599\u5c1a\u672a\u5b8c\u6210\u8bfb\u53d6\uff0c\u8bf7\u7a0d\u540e\u91cd\u65b0\u9009\u62e9",
        409,
      );
    return { id, version: Number(version) };
  });
  if (new Set(selections.map((item) => item.id)).size !== selections.length)
    fail(
      "\u540c\u4e00\u8d44\u6599\u53ea\u80fd\u9009\u62e9\u4e00\u4e2a\u7248\u672c",
    );
  if (files.filter((f) => f.role === "template").length > 1)
    fail("\u53ea\u9009\u62e9\u4e00\u4e2a\u6392\u7248\u6a21\u677f");
  return { files, selections };
}
export async function initializeInputs(
  service: BidRuntime,
  id: string,
  inputs: VersionInputs,
) {
  const host = service.storage.openHostStore(id)!,
    area = service.storage.openFileStore(id)!,
    roles: Record<string, string> = {};
  let template: {
    id: string;
    name: string;
    hash: string;
  } | null = null;
  for (const [index, f] of inputs.files.entries()) {
    const bytes = Buffer.from(f.base64, "base64"),
      hash = createHash("sha256").update(bytes).digest("hex"),
      fileId =
        "file_" +
        createHash("sha256")
          .update(id + ":" + index + ":" + hash)
          .digest("hex")
          .slice(0, 32);
    const file = {
      ...(await area.putBytes(bytes)),
      id: fileId,
      name: f.name,
      mediaType: mediaTypeOf(f.name),
      addedAt: new Date().toISOString(),
    };
    if (!host.getFile(fileId)) host.addFile(file);
    roles[fileId] = f.role;
    if (f.role === "template") template = { id: fileId, name: f.name, hash };
  }
  for (const selection of inputs.selections) {
    const existing = service.library.selections(id, "bidproposal");
    if (
      !existing.items.some(
        (item) =>
          item.id === selection.id && item.version === selection.version,
      )
    )
      await service.library.pin(service.runtime, service.scope(), id, {
        ...selection,
        revision: existing.revision,
      });
  }
  return { roles, template };
}
export async function initializeVersionSettings(
  service: BidRuntime,
  id: string,
  setup: VersionInitialization,
) {
  if (service.documents.get(id, "bidproposal", versionKey)) return;
  const initialized = await initializeInputs(service, id, setup.inputs),
    plan = readPlan(
      service.documents.get(id, "bidproposal", "bid_plan")?.markdown,
    );
  const identity = versionBidIdentity(setup.value, setup.projectSnapshot),
    previousIdentity = versionBidIdentity(
      (plan.versionInformation || {}) as Pick<
        VersionSettings,
        "bidder" | "authorizedRepresentative"
      >,
      plan.projectInformation as { bidder?: string } | undefined,
    );
  put(
    service,
    id,
    "bid_plan",
    encodePlan({
      ...plan,
      ...setup.value.requirements,
      ...planInformation(setup.projectSnapshot, setup.value),
      ...(JSON.stringify(identity) !== JSON.stringify(previousIdentity)
        ? { approved: false }
        : {}),
      template: initialized.template || plan.template || null,
    }),
  );
  put(service, id, "bid_delivery_settings", {
    ...(setup.value.pageFurniture
      ? { pageFurniture: setup.value.pageFurniture }
      : {}),
    title: setup.value.title || setup.projectSnapshot.name,
    template: initialized.template || plan.template || null,
    fields: {
      projectName: setup.projectSnapshot.name,
      documentName: setup.value.documentName || "\u6295\u6807\u6587\u4ef6",
      documentNumber: setup.projectSnapshot.tenderNumber,
    },
  });
  put(service, id, versionKey, {
    schemaVersion: PROPOSAL_SCHEMA_VERSION,
    value: setup.value,
    projectSnapshot: setup.projectSnapshot,
    fileRoles: initialized.roles,
  });
}
export async function createProposal(
  service: BidRuntime,
  body: Record<string, unknown>,
  access: WorkbenchAccess,
) {
  const principal = access.principal;
  rememberResourceMember(service, principal);
  const information = validateInformation(body.project),
    version = validateVersion({
      ...record(body.version),
      bidder: record(body.version).bidder ?? record(body.project).bidder,
    }),
    inputs = validateInputs(service, body.inputs),
    requestId = string(body, "requestId", 36, true);
  const issues = proposalCreationIssues({
    project: information,
    version,
    inputs,
    requestId,
  });
  if (issues.length) fail(issues.map((issue) => issue.message).join("\n"));
  if (!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(requestId))
    fail("\u521b\u5efa\u8bf7\u6c42\u65e0\u6548");
  const owner = person(service, information.ownerId, principal);
  person(service, version.ownerId, principal);
  const hash = createHash("sha256")
      .update(JSON.stringify({ information, version, inputs }))
      .digest("hex"),
    key =
      creationPrefix +
      createHash("sha256")
        .update(principal.sub + ":" + requestId)
        .digest("hex"),
    s = store(service),
    reserved = s.getProductDocument("bidproposal", key);
  let entry = reserved ? JSON.parse(reserved.markdown) : undefined;
  if (entry && entry.hash !== hash)
    fail(
      "\u672c\u6b21\u521b\u5efa\u5df2\u6709\u4fdd\u5b58\u8bb0\u5f55\uff0c\u8bf7\u4f7f\u7528\u539f\u5185\u5bb9\u91cd\u8bd5",
      409,
    );
  if (entry?.state === "ready") return { id: entry.id, selectedId: entry.id };
  if (!entry) {
    const policy = getBidPlanPolicy(access.entitlement),
      pending = hiddenProposals(service);
    if (
      !policy ||
      (policy.proposalLimit !== -1 &&
        (await service.listProjects()).length + pending.size >=
          policy.proposalLimit)
    )
      fail(
        "\u5de5\u4f5c\u533a\u6807\u4e66\u6570\u91cf\u5df2\u8fbe\u5230\u4e0a\u9650",
        403,
      );
    information.number = information.number || allocate(service);
    uniqueNumber(service, information.number);
    entry = {
      schemaVersion: PROPOSAL_SCHEMA_VERSION,
      id: "prj_" + createHash("sha256").update(key).digest("hex").slice(0, 32),
      hash,
      state: "creating",
      information,
      version,
      inputs,
      owner,
      createdBy: principal.sub,
    };
    if (!s.putProductDocument("bidproposal", key, JSON.stringify(entry), 0))
      fail("\u521b\u5efa\u8bf7\u6c42\u5df2\u53d8\u5316", 409);
  }
  await service.admitProposalFiles(
    entry.inputs.files.map((f: VersionInputs["files"][number]) =>
      Buffer.from(f.base64, "base64"),
    ),
    principal,
  );
  await service.ensureCompilationContainer(entry.id, entry.information.name);
  const id = entry.id,
    creator = {
      id: principal.sub,
      name: principal.displayName || "\u5f53\u524d\u6210\u5458",
      ...(principal.avatarSrc ? { avatarSrc: principal.avatarSrc } : {}),
    };
  if (
    !service.documents.get(id, "bidproposal", "runtime_project_responsibility")
  )
    put(service, id, "runtime_project_responsibility", {
      creator,
      owner: entry.owner,
    });
  if (!storedInformation(service, id)) {
    uniqueNumber(service, entry.information.number, id);
    s.putProductDocument(
      "bidproposal",
      projectPrefix + id,
      JSON.stringify({
        schemaVersion: PROPOSAL_SCHEMA_VERSION,
        value: entry.information,
        owner: entry.owner,
        history: [],
      }),
      0,
    );
  }
  const initialized = await initializeInputs(service, id, entry.inputs);
  if (!service.documents.get(id, "bidproposal", "bid_plan"))
    put(
      service,
      id,
      "bid_plan",
      encodePlan({
        ...readPlan(),
        ...entry.version.requirements,
        ...planInformation(entry.information, entry.version),
        template: initialized.template,
      }),
    );
  if (!service.documents.get(id, "bidproposal", versionKey))
    put(service, id, versionKey, {
      schemaVersion: PROPOSAL_SCHEMA_VERSION,
      value: entry.version,
      projectSnapshot: entry.information,
      fileRoles: initialized.roles,
    });
  if (!service.documents.get(id, "bidproposal", "bid_delivery_settings"))
    put(service, id, "bid_delivery_settings", {
      ...(entry.version.pageFurniture
        ? { pageFurniture: entry.version.pageFurniture }
        : {}),
      title: entry.version.title || entry.information.name,
      template: initialized.template,
      fields: {
        projectName: entry.information.name,
        documentName: entry.version.documentName || "\u6295\u6807\u6587\u4ef6",
        documentNumber: entry.information.tenderNumber,
      },
    });
  const group = await service.compilations.list(id);
  if (group.items[0].label !== entry.version.label)
    await service.compilations.rename(
      id,
      { revision: group.revision, label: entry.version.label },
      principal.sub,
    );
  const current = s.getProductDocument("bidproposal", key)!;
  s.putProductDocument(
    "bidproposal",
    key,
    JSON.stringify({ ...entry, state: "ready", inputs: undefined }),
    current.revision,
  );
  await service.sources.initialize(id);
  return { id, selectedId: id };
}
/** Bounded draft shape; final required/range checks intentionally run only at creation. */
export function normalizeProposalDraft(raw: unknown): ProposalDraftValue {
  const v = record(raw);
  if (
    v.schemaVersion !== undefined &&
    v.schemaVersion !== PROPOSAL_SCHEMA_VERSION
  )
    fail("Unsupported proposal draft format");
  const project = record(v.project),
    version = record(v.version),
    inputs = record(v.inputs);
  const draftText = (
    obj: Record<string, unknown>,
    key: string,
    max: number,
  ) => {
    const value = obj[key] ?? "";
    if (
      typeof value !== "string" ||
      value.length > max ||
      /[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(value)
    )
      fail("Invalid draft field: " + key);
    return value as string;
  };
  const information = { ...EMPTY_PROPOSAL };
  for (const [key, max] of Object.entries({
    number: 60,
    name: 120,
    shortName: 60,
    tenderNumber: 80,
    customer: 160,
    agency: 160,
    ownerId: 200,
    deadline: 40,
    description: 2000,
  }))
    (information as unknown as Record<string, string>)[key] = draftText(
      project,
      key,
      max,
    );
  const identity = {
    bidder: version.bidder ?? project.bidder,
    authorizedRepresentative: version.authorizedRepresentative,
  };
  const requirements =
    version.requirements === undefined ? {} : record(version.requirements);
  const writing = {
    ...DEFAULT_REQUIREMENTS,
    pages: requirements.pages ?? DEFAULT_REQUIREMENTS.pages,
  };
  if (typeof writing.pages !== "number" || !Number.isFinite(writing.pages))
    fail("Invalid draft target pages");
  const option = <T extends string>(
    key: string,
    fallback: T,
    choices: readonly T[],
  ): T => {
    const text = draftText(requirements, key, 30) || fallback;
    if (!choices.includes(text as T)) fail("Invalid draft option: " + key);
    return text as T;
  };
  writing.figures = option("figures", DEFAULT_REQUIREMENTS.figures, [
    "none",
    "selective",
    "rich",
  ]);
  writing.mode = option("mode", DEFAULT_REQUIREMENTS.mode, [
    "metrics",
    "providers",
    "on-demand",
    "named",
    "anonymous",
  ]);
  writing.quality = option("quality", DEFAULT_REQUIREMENTS.quality, [
    "low",
    "normal",
    "high",
    "very-high",
  ]);
  writing.volume = option("volume", DEFAULT_REQUIREMENTS.volume, [
    "technical",
    "commercial",
    "combined",
  ]);
  writing.providers = draftText(requirements, "providers", 4000);
  writing.brief = draftText(requirements, "brief", 4000);
  if (
    !Array.isArray(inputs.files) ||
    inputs.files.length > 15 ||
    !Array.isArray(inputs.selections) ||
    inputs.selections.length > 100
  )
    fail("Invalid draft inputs");
  let bytes = 0;
  const files = (inputs.files as unknown[]).map((raw) => {
    const f = record(raw),
      name = draftText(f, "name", 200),
      base64 = draftText(f, "base64", 28 * 1024 * 1024),
      role = draftText(f, "role", 30);
    if (
      !name ||
      /[\\/]/.test(name) ||
      !/\.(pdf|docx|md)$/i.test(name) ||
      !["tender", "attachment", "clarification", "template"].includes(role) ||
      (role === "template" && !/\.docx$/i.test(name))
    )
      fail("Invalid draft file");
    const data = Buffer.from(base64, "base64");
    bytes += data.length;
    if (
      !data.length ||
      data.toString("base64") !== base64 ||
      bytes > 20 * 1024 * 1024
    )
      fail("Invalid draft file size or content");
    return {
      name,
      base64,
      role: role as ProposalDraftValue["inputs"]["files"][number]["role"],
    };
  });
  const selections = (inputs.selections as unknown[]).map((raw) => {
    const pin = record(raw),
      id = draftText(pin, "id", 100);
    if (!id || !Number.isSafeInteger(pin.version) || Number(pin.version) < 1)
      fail("Invalid draft selection");
    return { id, version: Number(pin.version) };
  });
  if (
    v.step !== undefined &&
    (!Number.isInteger(v.step) || Number(v.step) < 1 || Number(v.step) > 5)
  )
    fail("Invalid draft step");
  const startStage = v.startStage ?? "overview";
  if (
    !COMPILATION_STAGES.some((stage) => stage.id === startStage) ||
    (v.reuseLibrary !== undefined && typeof v.reuseLibrary !== "boolean")
  )
    fail("Invalid draft version origin");
  const requestId = draftText(v, "requestId", 36);
  if (!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(requestId))
    fail("Invalid draft creation request");
  return {
    schemaVersion: PROPOSAL_SCHEMA_VERSION,
    step: Number(v.step ?? 1),
    requestId,
    project: information,
    version: {
      ...firstVersion(),
      label: draftText(version, "label", 60),
      ownerId: draftText(version, "ownerId", 200),
      ...versionBidIdentity({
        bidder: draftText(identity, "bidder", 160),
        authorizedRepresentative: draftText(
          identity,
          "authorizedRepresentative",
          80,
        ),
      }),
      lot: draftText(version, "lot", 500),
      scopeMode:
        (draftText(version, "scopeMode", 30) as VersionSettings["scopeMode"]) ||
        (version.lot ? "custom" : "all"),
      title: draftText(version, "title", 120),
      documentName: draftText(version, "documentName", 80),
      templateFileId: draftText(version, "templateFileId", 100),
      ...(version.pageFurniture === undefined
        ? { pageFurniture: undefined }
        : { pageFurniture: readPageFurniture(version.pageFurniture) }),
      requirements: {
        pages: writing.pages as number,
        figures: writing.figures,
        mode: writing.mode,
        quality: writing.quality,
        volume: writing.volume,
        providers: writing.providers,
        brief: writing.brief,
      },
    },
    inputs: { files, selections },
    sourceId: draftText(v, "sourceId", 100),
    startStage: startStage as ProposalDraftValue["startStage"],
    reuseLibrary: v.reuseLibrary === true,
  };
}
export function proposalDraft(
  service: BidRuntime,
  principal: Principal,
  method: string,
  body: Record<string, unknown>,
) {
  const s = store(service),
    key =
      "proposal_draft_" +
      createHash("sha256").update(principal.sub).digest("hex"),
    row = s.getProductDocument("bidproposal", key);
  if (method === "GET")
    return {
      revision: row?.revision || 0,
      value:
        row && JSON.parse(row.markdown) !== null
          ? normalizeProposalDraft(JSON.parse(row.markdown))
          : null,
    };
  if (body.revision !== (row?.revision || 0))
    fail(
      "\u8349\u7a3f\u5df2\u53d8\u5316\uff0c\u8bf7\u91cd\u65b0\u8bfb\u53d6",
      409,
    );
  const value = body.value === null ? null : normalizeProposalDraft(body.value);
  if (Buffer.byteLength(JSON.stringify(value)) > 30 * 1024 * 1024)
    fail("\u8349\u7a3f\u8fc7\u5927");
  if (
    !s.putProductDocument(
      "bidproposal",
      key,
      JSON.stringify(value),
      row?.revision || 0,
    )
  )
    fail("\u8349\u7a3f\u5df2\u53d8\u5316", 409);
  return { revision: (row?.revision || 0) + 1, value };
}
