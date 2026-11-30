import type { BidRuntime } from "./service";
import {
  projectConfiguration,
  versionConfiguration,
} from "./proposal-configuration";
import { currentWorkflowRecord } from "./workflow-status";
import { isTemplate } from "@bidproposal/shared/resources";
import type {
  ProposalOverview,
  ProposalVersionOverview,
} from "@bidproposal/shared/proposal-configuration";

/** Read-only bounded aggregate: no container initialization or workflow execution. */
export async function proposalOverview(
  service: BidRuntime,
  id: string,
): Promise<ProposalOverview> {
  await service.checkProject(id);
  const project = await projectConfiguration(service, id);
  const versions = await service.compilations.list(project.rootId);
  const namingHistory =
    service.compilations.group(project.rootId)?.namingHistory || [];
  const summaries = await Promise.all(
    versions.items.map(async (item): Promise<ProposalVersionOverview> => {
      if (item.state !== "ready")
        return {
          id: item.id,
          bidder: "",
          scope: "",
          pages: 0,
          volume: "combined",
          materialCount: 0,
          knowledgeCount: 0,
          templateCount: 0,
          resultCount: 0,
          results: [],
          activity: "idle",
        };
      const snapshot = await versionConfiguration(service, item.id);
      const pins = service.library.selections(item.id, "bidproposal").items;
      const templatePins = pins.filter((pin) =>
        isTemplate(pin.category),
      ).length;
      const templateFiles = snapshot.files.filter(
        (file) =>
          file.role === "template" || file.id === snapshot.value.templateFileId,
      ).length;
      const tasks = await service.runtime.listTaskInstances(item.id);
      const jobs = service.jobs.list(item.id, "bidproposal");
      const readings = service.readings.list(item.id, "bidproposal");
      const renders = service.renders.list(item.id, "bidproposal");
      const record = await currentWorkflowRecord(service, item.id);
      const saved = service.documents.get(
        item.id,
        "bidproposal",
        "runtime_auth_version_configuration",
      );
      const settings = saved ? JSON.parse(saved.markdown) : {};
      const activity =
        tasks.some((task) =>
          ["selecting", "executing", "verifying", "finalizing"].includes(
            task.state,
          ),
        ) ||
        [...jobs, ...readings, ...renders].some(
          (job) => job.state === "running",
        )
          ? "running"
          : tasks.some((task) => task.state === "waiting_human") ||
              jobs.some((job) => job.state === "waiting")
            ? "waiting"
            : tasks.some((task) => task.state === "suspended") ||
                jobs.some((job) => job.state === "paused")
              ? "paused"
              : "idle";
      const sourceSnapshot = service.documents.get(
        item.id,
        "bidproposal",
        "bid_source_adoption",
      );
      const inherited =
        sourceSnapshot &&
        JSON.parse(sourceSnapshot.markdown).reason === "inherited"
          ? new Set(Object.values(JSON.parse(sourceSnapshot.markdown).hashes))
          : new Set();
      const times = [
        record?.recordedAt,
        settings.updatedAt,
        ...namingHistory
          .filter(
            (change) =>
              change.versionId === item.id &&
              change.before.label !== change.after.label,
          )
          .map((change) => change.at),
        ...service.library
          .selections(item.id, "bidproposal")
          .items.map((pin) => pin.selectedAt),
        ...tasks.map((task) => task.updatedAt),
        ...jobs.map((job) => job.updatedAt),
        ...readings.map((job) => job.updatedAt),
        ...renders.map((job) => job.updatedAt),
        ...service.storage
          .openHostStore(item.id)!
          .listFiles()
          .filter((file) => !inherited.has(file.hash))
          .map((file) => file.addedAt),
      ].filter(
        (time): time is string =>
          typeof time === "string" && Number.isFinite(Date.parse(time)),
      );
      const results = renders
        .filter((job) => job.state === "completed")
        .map((job) => ({
          id: job.id,
          title: job.title,
          formats: job.formats,
          updatedAt: job.updatedAt,
        }));
      return {
        id: item.id,
        owner: snapshot.owner,
        bidder: snapshot.value.bidder || "",
        scope: snapshot.value.lot,
        pages: snapshot.value.requirements.pages,
        volume: snapshot.value.requirements.volume,
        quality: snapshot.value.requirements.quality,
        materialCount: snapshot.files.length + snapshot.selections.length,
        knowledgeCount: pins.length - templatePins,
        templateCount: templatePins + templateFiles,
        resultCount: results.length,
        results,
        ...(times.length
          ? {
              updatedAt: new Date(
                Math.max(...times.map(Date.parse)),
              ).toISOString(),
            }
          : {}),
        activity,
        record,
      };
    }),
  );
  return { project, versions, summaries };
}
