import { createHash } from "node:crypto";
import { Requirements } from "@bidproposal/workbench/models";
import type {
  SourceQualification,
  SourceAdoption,
  SourceRole,
  TenderSource,
  TenderSourcesView,
} from "@bidproposal/shared/tender-sources";
import { mediaTypeOf } from "@vxture/ruyin-node-runtime";
import type { BidRuntime } from "./service";
import { readPlan, encodePlan } from "./compilations";
import { WorkbenchError, type Principal } from "./identity";
const PRODUCT = "bidproposal",
  ADOPTION = "bid_source_adoption";
const roles = new Set(["tender", "attachment", "clarification"]);
const sha = (value: string | Buffer) =>
  createHash("sha256").update(value).digest("hex");
function fail(message: string, status = 409): never {
  throw new WorkbenchError(status, "TENDER_SOURCES", message);
}
type Entry = Omit<TenderSource, "adoptedBy" | "historical">;
interface Registry {
  schemaVersion: 1;
  mainSourceId?: string;
  entries: Entry[];
  lock?: TenderSourcesView["lock"];
  history: unknown[];
  commands: { id: string; hash: string }[];
  pending?: {
    id: string;
    hash: string;
    copies: { pid: string; ids: string[] }[];
    effects: { pid: string; key: string; revision: number; markdown: string }[];
  };
}
export class TenderSources {
  constructor(private service: BidRuntime) {}
  private store() {
    return this.service.storage.openLibraryStore(
      this.service.scope().workspaceId,
      PRODUCT,
    ).store;
  }
  root(pid: string) {
    return this.service.compilations.rootId(pid);
  }
  private key(pid: string) {
    return "runtime_auth_sources_" + this.root(pid);
  }
  private row(pid: string) {
    return this.store().getProductDocument(PRODUCT, this.key(pid));
  }
  private versions(pid: string) {
    const root = this.root(pid);
    return (
      this.service.compilations
        .group(root)
        ?.items.filter((i) => i.state === "ready")
        .map((i) => i.id) || [root]
    );
  }
  private confirmed(markdown?: string, key = "bid_requirements") {
    if (!markdown) return false;
    try {
      if (key === "bid_plan") return !!readPlan(markdown).approved;
      const all = Requirements.decode(markdown);
      if (
        all.some(
          (r: { structure?: { state: string } }) =>
            r.structure?.state === "pending",
        )
      )
        return false;
      const rows = all.filter(
        (r: { structure?: { state: string } }) =>
          !r.structure || r.structure.state === "active",
      );
      return (
        rows.length > 0 &&
        rows.every((r: { confirmed: boolean }) => r.confirmed)
      );
    } catch {
      return false;
    }
  }
  private legacy(pid: string): Registry {
    const entries: Entry[] = [];
    for (const ownerId of this.versions(pid)) {
      const settings = this.service.documents.get(
        ownerId,
        PRODUCT,
        "runtime_auth_version_configuration",
      );
      const fileRoles = settings
        ? JSON.parse(settings.markdown).fileRoles || {}
        : {};
      const ref = this.service.documents.get(
          ownerId,
          PRODUCT,
          "runtime_auth_reference_files",
        ),
        references = ref ? JSON.parse(ref.markdown) : {};
      const selected = new Set(
        this.service.library
          .selections(ownerId, PRODUCT)
          .items.map((f) => f.fileId),
      );
      for (const file of this.service.storage
        .openHostStore(ownerId)
        ?.listFiles() || []) {
        if (
          fileRoles[file.id] === "template" ||
          fileRoles[file.id] === "reference" ||
          references[file.id] === file.hash ||
          selected.has(file.id) ||
          !/^.+\.(pdf|docx|md|markdown)$/i.test(file.name)
        )
          continue;
        const role: SourceRole = roles.has(fileRoles[file.id])
          ? fileRoles[file.id]
          : "unknown";
        const id =
          "src_" +
          sha(this.root(pid) + ":" + role + ":" + file.hash).slice(0, 32);
        if (!entries.some((e) => e.id === id))
          entries.push({
            ...file,
            id,
            fileId: file.id,
            ownerId,
            role,
            source: "",
            scope: "",
          });
      }
    }
    // A copied legacy file with missing local role can still resolve to the
    // already-classified exact original hash elsewhere in this project.
    for (let i = entries.length - 1; i >= 0; i--)
      if (
        entries[i].role === "unknown" &&
        entries.some((e) => e.role !== "unknown" && e.hash === entries[i].hash)
      )
        entries.splice(i, 1);
    const mains = entries.filter((e) => e.role === "tender");
    return {
      schemaVersion: 1,
      entries,
      mainSourceId: mains.length === 1 ? mains[0].id : undefined,
      history: [],
      commands: [],
    };
  }
  private data(pid: string): Registry {
    const row = this.row(pid);
    const data: Registry = row ? JSON.parse(row.markdown) : this.legacy(pid);
    if (!data.lock)
      for (const versionId of this.versions(pid)) {
        if (
          ["bid_requirements", "bid_plan"].some((key) =>
            this.confirmed(
              this.service.documents.get(versionId, PRODUCT, key)?.markdown,
              key,
            ),
          )
        ) {
          data.lock = {
            at: "",
            by: "",
            versionId,
            reason: "legacy-confirmation",
          };
          break;
        }
      }
    return data;
  }
  private put(pid: string, data: Registry, revision: number) {
    const markdown = JSON.stringify(data);
    if (Buffer.byteLength(markdown) > 900000)
      fail("Source history exceeds the saved record budget", 413);
    const row = this.store().putProductDocument(
      PRODUCT,
      this.key(pid),
      markdown,
      revision,
    );
    if (!row)
      fail(
        "\u8d44\u6599\u5df2\u53d8\u5316\uff0c\u8bf7\u5237\u65b0\u540e\u7ee7\u7eed",
      );
    this.service.events.publish({ kind: "project", projectId: this.root(pid) });
    return row;
  }
  async initialize(pid: string) {
    const row = this.row(pid);
    if (!row) this.put(pid, this.data(pid), 0);
    if (!this.service.documents.get(pid, PRODUCT, ADOPTION))
      this.service.documents.put(
        pid,
        PRODUCT,
        ADOPTION,
        JSON.stringify(
          (() => {
            const data = this.data(pid),
              adoption = this.adopted(pid, data);
            const ids = adoption.sourceIds.filter((id) => {
              const e = data.entries.find((e) => e.id === id)!,
                q = this.qualification(e);
              return (
                e.role !== "clarification" ||
                !!(q.source && q.scope && q.relation?.note)
              );
            });
            return {
              ...adoption,
              sourceIds: ids,
              hashes: Object.fromEntries(
                ids.map((id) => [id, adoption.hashes[id]]),
              ),
            };
          })(),
        ),
        0,
      );
  }
  onDocumentSaved(pid: string, key: string, markdown: string, prior?: string) {
    if (key === "bid_tender_execution") {
      const run = JSON.parse(markdown),
        data = this.data(pid),
        adoption = this.adopted(pid, data);
      if (
        run.state === "completed" &&
        adoption.requiresReview &&
        run.files?.length === adoption.sourceIds.length &&
        adoption.sourceIds.every((id) => {
          const e = data.entries.find((s) => s.id === id)!;
          return run.files?.some(
            (f: { hash: string; id: string }) =>
              f.hash === e.hash &&
              f.id === e.fileId &&
              JSON.stringify(
                (f as { provenance?: unknown }).provenance || {},
              ) ===
                JSON.stringify(
                  adoption.qualifications?.[id] || this.qualification(e),
                ),
          );
        })
      ) {
        const row = this.service.documents.get(pid, PRODUCT, ADOPTION);
        if (row)
          this.service.documents.put(
            pid,
            PRODUCT,
            ADOPTION,
            JSON.stringify({ ...adoption, requiresReview: false }),
            row.revision,
          );
      }
      return;
    }
    if (
      !["bid_requirements", "bid_plan"].includes(key) ||
      (!this.confirmed(markdown, key) && !this.confirmed(prior, key))
    )
      return;
    const row = this.row(pid),
      data = this.data(pid);
    if (row && JSON.parse(row.markdown).lock) return;
    data.lock = {
      at: new Date().toISOString(),
      by: "workflow",
      versionId: pid,
      reason: "requirements-confirmed",
    };
    this.put(pid, data, row?.revision || 0);
  }
  private async finish(pid: string) {
    let data = this.data(pid);
    const pending = data.pending;
    if (!pending) return;
    for (const copy of pending.copies)
      await this.ensureLocal(copy.pid, copy.ids);
    for (const effect of pending.effects) {
      const old = this.service.documents.get(effect.pid, PRODUCT, effect.key);
      if (old?.markdown === effect.markdown) continue;
      if ((old?.revision || 0) !== effect.revision)
        fail("Pending source change conflicts with a newer document");
      if (
        !this.service.documents.put(
          effect.pid,
          PRODUCT,
          effect.key,
          effect.markdown,
          effect.revision,
        )
      )
        fail("Source change needs recovery");
    }
    await this.service.observeStorage();
    data = this.data(pid);
    data.commands.push({ id: pending.id, hash: pending.hash });
    delete data.pending;
    this.put(pid, data, this.row(pid)!.revision);
  }
  private qualification(e: Entry): SourceQualification {
    return (
      e.qualifications?.at(-1) || {
        source: e.source,
        publishedAt: e.publishedAt,
        scope: e.scope,
        relation: e.relation,
      }
    );
  }
  private adopted(pid: string, data: Registry): SourceAdoption {
    const row = this.service.documents.get(pid, PRODUCT, ADOPTION);
    const local = new Set(
      (this.service.storage.openHostStore(pid)?.listFiles() || []).map(
        (f) => f.hash,
      ),
    );
    const saved: SourceAdoption = row
      ? JSON.parse(row.markdown)
      : {
          schemaVersion: 1,
          sourceIds: data.entries
            .filter((e) => e.role !== "tender" && local.has(e.hash))
            .map((e) => e.id),
          hashes: {},
          qualifications: Object.fromEntries(
            data.entries.map((e) => [e.id, this.qualification(e)]),
          ),
        };
    const ids = [
      ...new Set([
        ...(data.mainSourceId ? [data.mainSourceId] : []),
        ...saved.sourceIds.filter((id) =>
          data.entries.some((e) => e.id === id && e.role !== "tender"),
        ),
      ]),
    ];
    return {
      ...saved,
      sourceIds: ids,
      qualifications:
        saved.qualifications ||
        Object.fromEntries(
          ids.map((id) => [
            id,
            this.qualification(data.entries.find((e) => e.id === id)!),
          ]),
        ),
      hashes: Object.fromEntries(
        ids.map((id: string) => [
          id,
          data.entries.find((e) => e.id === id)!.hash,
        ]),
      ),
    };
  }
  frozen(pid: string) {
    return (
      this.service.documents.list(pid, PRODUCT, "bid_delivery_confirmation_")
        .length > 0
    );
  }
  async view(pid: string): Promise<TenderSourcesView> {
    await this.service.checkProject(pid);
    const data = this.data(pid);
    const conflicts: string[] = [];
    if (!data.mainSourceId)
      conflicts.push(
        data.entries.filter((e) => e.role === "tender").length > 1
          ? "\u5386\u53f2\u7248\u672c\u5f15\u7528\u4e86\u4e0d\u540c\u4e3b\u6587\u4ef6\uff0c\u8bf7\u5148\u786e\u8ba4\u5f52\u5c5e"
          : "\u5c1a\u672a\u786e\u5b9a\u9879\u76ee\u4e3b\u62db\u6807\u6587\u4ef6",
      );
    if (data.entries.some((e) => e.role === "unknown"))
      conflicts.push(
        "\u90e8\u5206\u5386\u53f2\u539f\u4ef6\u7528\u9014\u5f85\u786e\u8ba4\uff0c\u53ef\u6d4f\u89c8\u4e0b\u8f7d\uff1b\u786e\u5b9a\u5f52\u5c5e\u524d\u4e0d\u4f5c\u4e3a\u65b0\u7684\u62db\u6807\u4f9d\u636e",
      );
    if (data.pending)
      conflicts.push(
        "Source change is being recovered; retry the operation before continuing",
      );
    const adoption = this.adopted(pid, data);
    return {
      schemaVersion: 1,
      rootId: this.root(pid),
      revision: this.row(pid)?.revision || 0,
      adoptionRevision:
        this.service.documents.get(pid, PRODUCT, ADOPTION)?.revision || 0,
      mainSourceId: data.mainSourceId,
      locked: !!data.lock,
      lock: data.lock,
      conflicts,
      frozen: this.frozen(pid),
      adoption,
      items: data.entries.map((e) => ({
        ...e,
        ...(adoption.qualifications?.[e.id] || this.qualification(e)),
        id: e.id,
        historical:
          e.role === "tender" &&
          !!data.mainSourceId &&
          e.id !== data.mainSourceId,
        adoptedBy: this.versions(pid).filter((id) =>
          this.adopted(id, data).sourceIds.includes(e.id),
        ),
      })),
    };
  }
  async original(pid: string, id: string) {
    await this.service.checkProject(pid);
    const source = this.data(pid).entries.find((e) => e.id === id);
    if (!source) fail("Source unavailable", 404);
    if (!this.versions(pid).includes(source.ownerId))
      fail("Source ownership unavailable", 404);
    await this.service.checkProject(source.ownerId);
    const file = this.service.storage
      .openHostStore(source.ownerId)
      ?.getFile(source.fileId);
    if (!file || file.hash !== source.hash)
      fail("Original identity changed", 409);
    const bytes = await this.service.storage
      .openFileStore(source.ownerId)!
      .read(source.hash);
    if (sha(bytes) !== source.hash)
      fail("Original integrity verification failed");
    return { source, bytes };
  }
  async ensureLocal(pid: string, ids?: string[]) {
    const data = this.data(pid),
      selected = ids || this.adopted(pid, data).sourceIds;
    for (const id of selected) {
      const { source, bytes } = await this.original(pid, id),
        store = this.service.storage.openHostStore(pid)!;
      if (!store.getFile(source.fileId)) {
        const file = await this.service.storage
          .openFileStore(pid)!
          .putBytes(bytes);
        store.addFile({
          ...file,
          id: source.fileId,
          name: source.name,
          mediaType: source.mediaType,
          addedAt: source.addedAt,
        });
      }
    }
  }
  basis(pid: string) {
    const data = this.data(pid);
    if (!data.mainSourceId && data.entries.length)
      fail("Resolve project main-file ownership before interpretation");
    const adoption = this.adopted(pid, data),
      files = this.service.storage.openHostStore(pid)!.listFiles();
    // Legacy unknown-purpose files remain visible for human classification.
    if (!data.entries.length) {
      const ref = this.service.documents.get(
        pid,
        PRODUCT,
        "runtime_auth_reference_files",
      );
      const references = ref ? JSON.parse(ref.markdown) : {};
      return files
        .filter((f) => references[f.id] !== f.hash)
        .map((f) => ({
          ...f,
          role: undefined as string | undefined,
          reference: false,
        }));
    }
    return adoption.sourceIds.map((id) => {
      const e = data.entries.find((s) => s.id === id)!;
      if (e.role === "unknown")
        fail("Confirm the historical original purpose before interpretation");
      const qualification =
        adoption.qualifications?.[e.id] || this.qualification(e);
      if (
        e.role === "clarification" &&
        (!qualification.source ||
          !qualification.scope ||
          !qualification.relation?.note)
      )
        fail(
          "Confirm provenance, scope and relationship before interpreting official clarification",
        );
      const file = files.find((f) => f.id === e.fileId && f.hash === e.hash);
      if (!file) fail("Adopt the project sources before starting this version");
      return {
        ...file,
        role: e.role,
        reference: false,
        provenance: adoption.qualifications?.[e.id] || this.qualification(e),
      };
    });
  }
  assertReady(pid: string) {
    const data = this.data(pid);
    if (data.entries.length && !data.mainSourceId)
      fail("Resolve the project main-file ownership before downstream work");
    if (data.pending)
      fail("Source change must complete before downstream work");
    if (this.adopted(pid, this.data(pid)).requiresReview)
      fail(
        "New tender evidence requires interpretation and verification before downstream work",
      );
  }
  guardMatrixConfirmation(pid: string, markdown: string) {
    const data = this.data(pid);
    if (
      (data.pending || this.adopted(pid, data).requiresReview) &&
      Requirements.decode(markdown).some(
        (r: { confirmed: boolean }) => r.confirmed,
      )
    )
      fail(
        "Tender sources changed; complete interpretation and verification before confirming requirements",
      );
  }
  guardDelete(pid: string, fileId: string) {
    const file = this.service.storage.openHostStore(pid)?.getFile(fileId);
    if (!file) return;
    const settings = this.service.documents.get(
      pid,
      PRODUCT,
      "runtime_auth_version_configuration",
    );
    const role = settings
      ? JSON.parse(settings.markdown).fileRoles?.[fileId]
      : undefined;
    const references = this.service.documents.get(
      pid,
      PRODUCT,
      "runtime_auth_reference_files",
    );
    const internal =
      references && JSON.parse(references.markdown)[fileId] === file.hash;
    if (
      (!role && !internal) ||
      roles.has(role) ||
      this.data(pid).entries.some((e) => e.hash === file.hash)
    )
      fail(
        "\u5916\u90e8\u539f\u4ef6\u53ea\u8bfb\uff0c\u4e0d\u80fd\u5220\u9664\u6216\u8986\u76d6",
      );
  }
  guardInputFiles(pid: string, files: { role: string; base64: string }[]) {
    const data = this.data(pid);
    const main = data.entries.find((e) => e.id === data.mainSourceId);
    for (const f of files)
      if (
        f.role === "tender" &&
        (!main || sha(Buffer.from(f.base64, "base64")) !== main.hash)
      )
        fail(
          "\u6240\u6709\u7248\u672c\u5fc5\u987b\u5f15\u7528\u9879\u76ee\u540c\u4e00\u4e3b\u6587\u4ef6\uff1b\u66f4\u6362\u8bf7\u4ece\u9879\u76ee\u8d44\u6599\u64cd\u4f5c",
        );
    if (
      files.some((f) => f.role === "attachment" || f.role === "clarification")
    )
      fail(
        "\u8bf7\u5728\u62db\u6807\u8d44\u6599\u4e2d\u8ffd\u52a0\u5916\u90e8\u6750\u6599\u5e76\u786e\u8ba4\u672c\u7248\u91c7\u7528\u8303\u56f4",
      );
  }
  async inherit(pid: string, sourceId: string) {
    if (this.service.documents.get(pid, PRODUCT, ADOPTION)) return;
    const data = this.data(sourceId),
      adoption = this.adopted(sourceId, data);
    if (data.entries.length && !data.mainSourceId)
      fail(
        "Legacy main-file conflict must be resolved before creating another version",
      );
    if (!data.entries.length) return;
    await this.ensureLocal(pid, adoption.sourceIds);
    this.service.documents.put(
      pid,
      PRODUCT,
      ADOPTION,
      JSON.stringify({
        ...adoption,
        at: new Date().toISOString(),
        reason: "inherited",
      }),
      0,
    );
  }
  async impact(pid: string, ids: string[]) {
    await this.service.checkProject(pid);
    const data = this.data(pid),
      current = this.adopted(pid, data);
    if (
      !Array.isArray(ids) ||
      ids.length > 100 ||
      new Set(ids).size !== ids.length ||
      ids.some((id) => !data.entries.some((e) => e.id === id))
    )
      fail("Invalid adopted source set", 400);
    const changed = ids.filter(
      (id) =>
        current.sourceIds.includes(id) &&
        JSON.stringify(
          current.qualifications?.[id] ||
            this.qualification(data.entries.find((e) => e.id === id)!),
        ) !==
          JSON.stringify(
            this.qualification(data.entries.find((e) => e.id === id)!),
          ),
    );
    const added = ids.filter((id) => !current.sourceIds.includes(id)),
      removed = current.sourceIds.filter((id) => !ids.includes(id));
    const rows = Requirements.decode(
      this.service.documents.get(pid, PRODUCT, "bid_requirements")?.markdown ||
        "",
    );
    const plan = readPlan(
      this.service.documents.get(pid, PRODUCT, "bid_plan")?.markdown,
    );
    const hashes = new Set(
      [...removed, ...changed].map(
        (id) => data.entries.find((e) => e.id === id)?.hash,
      ),
    );
    const affected = rows.filter((r: any) =>
      hashes.has(r.evidence?.sourceHash),
    );
    return {
      added,
      removed,
      changed,
      requirementIds: affected.map((r: any) => r.id),
      chapters: (
        plan.outline as {
          id: string;
          title: string;
          requirementIds: string[];
        }[]
      )
        .filter((c: any) =>
          c.requirementIds.some((id: string) =>
            affected.some((r: any) => r.id === id),
          ),
        )
        .map((c: any) => ({ id: c.id, title: c.title })),
      newEvidenceReview: added.length > 0,
      requiresConfirmation: added.length + removed.length + changed.length > 0,
    };
  }
  async command(pid: string, input: Record<string, any>, actor: Principal) {
    await this.service.checkProject(pid, true);
    return this.service.configurationMutation(async () => {
      await this.finish(pid);
      const data = this.data(pid),
        row = this.row(pid),
        requestHash = sha(
          JSON.stringify({
            ...input,
            revision: undefined,
            adoptionRevision: undefined,
          }),
        );
      if (
        typeof input.requestId !== "string" ||
        !/^[a-f0-9-]{36}$/.test(input.requestId)
      )
        fail("Invalid source command", 400);
      const previous = data.commands.find((c) => c.id === input.requestId);
      if (previous) {
        if (previous.hash !== requestHash) fail("Request payload changed");
        return this.view(pid);
      }
      if (input.revision !== (row?.revision || 0))
        fail("Source collection changed; reload before continuing");
      if (
        !["upload", "replace-main", "adopt", "qualify"].includes(input.action)
      )
        fail("Unknown source command", 400);
      const beforeAdoption = this.adopted(pid, data);
      const effects: NonNullable<Registry["pending"]>["effects"] = [],
        copies: NonNullable<Registry["pending"]>["copies"] = [];
      const effect = (version: string, key: string, markdown: string) => {
        const old = this.service.documents.get(version, PRODUCT, key);
        effects.push({
          pid: version,
          key,
          revision: old?.revision || 0,
          markdown,
        });
      };
      // Freeze inferred legacy adoption before any new original enters the local store.
      for (const version of this.versions(pid))
        if (!this.service.documents.get(version, PRODUCT, ADOPTION))
          effect(
            version,
            ADOPTION,
            JSON.stringify(this.adopted(version, data)),
          );
      const text = (value: unknown, max: number) => {
        if (value === undefined) return "";
        if (
          typeof value !== "string" ||
          value.length > max ||
          /[\x00-\x1f]/.test(value)
        )
          fail("Invalid source metadata", 400);
        return value.trim();
      };
      const metadata = () => {
        const source = text(input.source, 500),
          scope = text(input.scope, 500),
          publishedAt = text(input.publishedAt, 10);
        if (
          publishedAt &&
          (!/^\d{4}-\d{2}-\d{2}$/.test(publishedAt) ||
            !Number.isFinite(Date.parse(publishedAt)) ||
            new Date(publishedAt).toISOString().slice(0, 10) !== publishedAt)
        )
          fail("Invalid publication date", 400);
        let relation: Entry["relation"];
        if (input.relation) {
          const r = input.relation;
          if (
            !["supplements", "explains", "replaces"].includes(r.kind) ||
            !data.entries.some(
              (e) =>
                e.id === r.targetId &&
                !(e.role === "tender" && e.id !== data.mainSourceId),
            )
          )
            fail("Invalid source relationship", 400);
          relation = {
            kind: r.kind,
            targetId: r.targetId,
            note: text(r.note, 1600),
          };
        }
        if (input.fullReplacement === true)
          fail("A complete replacement tender requires a new bid project");
        return { source, scope, publishedAt, relation };
      };
      if (input.action === "qualify") {
        const e = data.entries.find((e) => e.id === input.sourceId);
        if (!e) fail("Source unavailable", 404);
        const fields = metadata(),
          reason = text(input.reason, 1600);
        if (
          !reason ||
          !fields.source ||
          !fields.scope ||
          (e.role === "clarification" && !fields.relation?.note)
        )
          fail(
            "Record provenance, scope, relationship and decision reason",
            400,
          );
        if (fields.relation?.targetId === e.id)
          fail("A source cannot replace itself", 400);
        if ((e.qualifications?.length || 0) >= 50)
          fail("Source decision history is full", 413);
        const decision = {
          ...fields,
          id: input.requestId,
          at: new Date().toISOString(),
          by: actor.sub,
          reason,
        };
        (e.qualifications ??= []).push(decision);
        data.history.push({ action: "qualify", sourceId: e.id, decision });
      } else if (input.action === "adopt") {
        if (this.frozen(pid))
          fail(
            "\u5df2\u786e\u8ba4\u4ea4\u4ed8\u7684\u7248\u672c\u4e0d\u80fd\u66f4\u6539\u4f9d\u636e\uff0c\u8bf7\u65b0\u5efa\u7248\u672c",
          );
        if (!data.mainSourceId)
          fail("Resolve the project main-file conflict first");
        const old = this.service.documents.get(pid, PRODUCT, ADOPTION);
        if (input.adoptionRevision !== (old?.revision || 0))
          fail("Version sources changed; reload");
        const ids = input.sourceIds;
        if (
          !Array.isArray(ids) ||
          ids.length > 100 ||
          new Set(ids).size !== ids.length ||
          !ids.includes(data.mainSourceId) ||
          ids.some(
            (id) =>
              !data.entries.some(
                (e) =>
                  e.id === id &&
                  e.role !== "unknown" &&
                  !(e.role === "tender" && e.id !== data.mainSourceId),
              ),
          )
        )
          fail("Invalid adopted source set", 400);
        for (const id of ids) {
          const e = data.entries.find((e) => e.id === id)!,
            q = this.qualification(e);
          if (
            e.role === "clarification" &&
            (!q.source || !q.relation || !q.relation.note || !q.scope)
          )
            fail(
              "\u6f84\u6e05\u9700\u8981\u786e\u5b9a\u53d1\u5e03\u6765\u6e90\u3001\u9002\u7528\u8303\u56f4\u548c\u6761\u6b3e\u5173\u7cfb",
            );
        }
        const change = await this.impact(pid, ids);
        if (change.requiresConfirmation && input.confirm !== true)
          fail("Confirm the source impact before adopting");
        await this.service.assertCompilationIdle(pid);
        copies.push({ pid, ids });
        const next: SourceAdoption = {
          schemaVersion: 1,
          sourceIds: ids,
          hashes: Object.fromEntries(
            ids.map((id) => [id, data.entries.find((e) => e.id === id)!.hash]),
          ),
          qualifications: Object.fromEntries(
            ids.map((id) => [
              id,
              this.qualification(data.entries.find((e) => e.id === id)!),
            ]),
          ),
          at: new Date().toISOString(),
          by: actor.sub,
          reason: String(input.reason || "").trim(),
          requiresReview:
            change.requiresConfirmation || beforeAdoption.requiresReview,
        };
        if (!next.reason)
          fail("Record a reason for adopting changed sources", 400);
        if (change.requiresConfirmation) {
          const plan = this.service.documents.get(pid, PRODUCT, "bid_plan");
          if (plan)
            effect(
              pid,
              "bid_plan",
              encodePlan({ ...readPlan(plan.markdown), approved: false }),
            );
          const matrix = this.service.documents.get(
            pid,
            PRODUCT,
            "bid_requirements",
          );
          if (matrix && change.requirementIds.length) {
            const m = new Requirements({});
            m.rows = Requirements.decode(matrix.markdown);
            for (const r of m.rows)
              if (change.requirementIds.includes(r.id)) r.confirmed = false;
            effect(pid, "bid_requirements", m.encode());
          }
        }
        const priorEffect = effects.findIndex(
          (e) => e.pid === pid && e.key === ADOPTION,
        );
        if (priorEffect >= 0) effects.splice(priorEffect, 1);
        effect(pid, ADOPTION, JSON.stringify(next));
        data.history.push({
          action: "adopt",
          versionId: pid,
          before: beforeAdoption,
          after: next,
          by: actor.sub,
          at: next.at,
        });
      } else {
        const f = input.file;
        if (
          !f ||
          typeof f.name !== "string" ||
          !/^.{1,250}\.(?:pdf|docx|md|markdown)$/i.test(f.name) ||
          /[\x00-\x1f\\/]/.test(f.name) ||
          typeof f.base64 !== "string"
        )
          fail("Upload a PDF, DOCX or Markdown original", 400);
        const role: SourceRole =
          input.action === "replace-main" ? "tender" : f.role;
        if (
          !roles.has(role) ||
          (input.action === "upload" && role === "tender")
        )
          fail("Use the project main-file action", 400);
        if (input.action === "replace-main") {
          if (data.lock)
            fail(
              "\u4e3b\u62db\u6807\u6587\u4ef6\u5df2\u9501\u5b9a\uff0c\u66f4\u6362\u9700\u65b0\u5efa\u6807\u4e66",
            );
          if (
            data.entries.filter((e) => e.role === "tender").length > 1 &&
            !data.mainSourceId
          )
            fail(
              "Legacy main-file conflict requires an explicit ownership resolution",
            );
          for (const id of this.versions(pid)) {
            if (this.frozen(id)) fail("Delivered sources are frozen");
            await this.service.assertCompilationIdle(id);
          }
        }
        const bytes = Buffer.from(f.base64, "base64");
        if (
          bytes.toString("base64") !== f.base64 ||
          !bytes.length ||
          bytes.length > 20 * 1024 * 1024
        )
          fail("Invalid original file size/encoding", 400);
        const { source: provenance, scope, publishedAt, relation } = metadata(),
          reason = text(input.reason, 1600);
        if (
          role === "clarification" &&
          (!provenance || !scope || !relation?.note)
        )
          fail(
            "Official clarification requires provenance, scope and a clause relationship",
            400,
          );
        if (input.action === "replace-main" && !reason)
          fail("Record the reason for correcting the main original", 400);
        if (data.entries.length >= 1000)
          fail("Project source collection is full", 413);
        const hash = sha(bytes);
        if (data.entries.some((e) => e.hash === hash && e.role !== role))
          fail(
            "This original already has a purpose; do not upload it under another tender role",
          );
        const id =
          "src_" + sha(this.root(pid) + ":" + role + ":" + hash).slice(0, 32);
        let source = data.entries.find((e) => e.id === id);
        if (!source) {
          await this.service.admitProposalFiles([bytes], actor);
          const ownerId = this.root(pid),
            fileId = "file_" + sha(id).slice(0, 32),
            stored = await this.service.storage
              .openFileStore(ownerId)!
              .putBytes(bytes);
          const existing = this.service.storage
            .openHostStore(ownerId)!
            .getFile(fileId);
          if (existing && existing.hash !== hash)
            fail("Original file identity collision");
          const file = existing || {
            ...stored,
            id: fileId,
            name: f.name,
            mediaType: mediaTypeOf(f.name),
            addedAt: new Date().toISOString(),
          };
          if (!this.service.storage.openHostStore(ownerId)!.getFile(fileId))
            this.service.storage.openHostStore(ownerId)!.addFile(file);
          source = {
            ...file,
            id,
            fileId,
            ownerId,
            role,
            source: provenance,
            scope,
            ...(publishedAt ? { publishedAt } : {}),
            ...(relation ? { relation } : {}),
          };
          data.entries.push(source);
        }
        if (input.action === "replace-main") {
          const before = data.mainSourceId;
          data.mainSourceId = id;
          if (before !== id)
            for (const version of this.versions(pid)) {
              copies.push({ pid: version, ids: [id] });
              const adopted = this.adopted(version, data);
              const priorEffect = effects.findIndex(
                (e) => e.pid === version && e.key === ADOPTION,
              );
              if (priorEffect >= 0) effects.splice(priorEffect, 1);
              effect(
                version,
                ADOPTION,
                JSON.stringify({
                  ...adopted,
                  requiresReview: true,
                  at: new Date().toISOString(),
                  by: actor.sub,
                  reason,
                }),
              );
              const plan = this.service.documents.get(
                version,
                PRODUCT,
                "bid_plan",
              );
              if (plan)
                effect(
                  version,
                  "bid_plan",
                  encodePlan({ ...readPlan(plan.markdown), approved: false }),
                );
              const matrix = this.service.documents.get(
                version,
                PRODUCT,
                "bid_requirements",
              );
              if (matrix) {
                const m = new Requirements({});
                m.rows = Requirements.decode(matrix.markdown);
                for (const r of m.rows) r.confirmed = false;
                effect(version, "bid_requirements", m.encode());
              }
            }
          data.history.push({
            action: "replace-main",
            before,
            after: id,
            by: actor.sub,
            at: new Date().toISOString(),
            reason: String(input.reason || ""),
          });
        } else
          data.history.push({
            action: "upload",
            sourceId: id,
            by: actor.sub,
            at: new Date().toISOString(),
          });
      }
      data.pending = {
        id: input.requestId,
        hash: requestHash,
        copies,
        effects,
      };
      this.put(pid, data, row?.revision || 0);
      await this.finish(pid);
      return this.view(pid);
    });
  }
}
