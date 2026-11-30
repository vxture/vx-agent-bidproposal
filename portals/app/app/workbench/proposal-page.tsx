"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@vxture/design-system";
import {
  ProposalSetupPage,
  ProposalDetailsPage,
  usePageRefresh,
  type SetupSubmission,
  type SetupDraft,
} from "@bidproposal/shared/presentation";
import type {
  ProposalSnapshot,
  VersionSnapshot,
  ProposalOverview,
} from "@bidproposal/shared/proposal-configuration";
import type { CompilationList } from "@bidproposal/shared/compilations";
import type {
  ResourceData,
  ResourcePerson,
} from "@bidproposal/shared/resources";
import { VersionMaterials } from "./version-materials";
import { SourceLibrary } from "./sources/source-library";
import { compilationRequest } from "./compilation-client";
import { productFetch } from "./product-fetch";
async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await productFetch("/api/workbench/" + path, {
    ...init,
    credentials: "same-origin",
    cache: "no-store",
    redirect: "error",
    headers: { "content-type": "application/json" },
  });
  const value = await response.json();
  if (!response.ok)
    throw Error(
      value.message ||
        "\u9875\u9762\u672a\u80fd\u8bfb\u53d6\uff0c\u8bf7\u91cd\u8bd5",
    );
  return value;
}
export function ProposalPage({
  route,
  currentPerson,
  onNavigate,
  onChanged,
  onOpen,
  assistantOpen,
  onAssistantClose,
}: {
  route: string;
  currentPerson: ResourcePerson;
  onNavigate(hash: string, options?: { replace?: boolean }): void;
  onChanged(): Promise<void>;
  onOpen(id: string): void;
  assistantOpen?: boolean;
  onAssistantClose?(): void;
}) {
  const parts = route.replace(/^#/, "").split("/"),
    creating = parts[1] === "new",
    rootId = creating ? undefined : parts[1],
    newVersion = parts[2] === "versions" && parts[3] === "new",
    selectedId = newVersion
      ? parts[4] || rootId
      : parts[2] === "versions"
        ? parts[3]
        : rootId,
    editProject = parts[2] === "edit",
    editVersion = parts[4] === "edit",
    editing = editProject || editVersion,
    detailOpen = parts[2] === "versions" && !newVersion && !editVersion;
  const loadKey = creating ? "creation" : route;
  const [data, setData] = useState<{
      project?: ProposalSnapshot;
      version?: VersionSnapshot;
      versions?: CompilationList;
      overview?: ProposalOverview;
      versionId?: string;
      resources: ResourceData[];
      members: ResourcePerson[];
      draft?: SetupDraft;
    }>(),
    [error, setError] = useState("");
  const sequence = useRef(0),
    draftRevision = useRef(0),
    numberRequest = useRef<
      | Promise<{
          number: string;
        }>
      | undefined
    >(undefined);
  const load = useCallback(async () => {
    const n = ++sequence.current;
    setError("");
    try {
      const [resources, members] =
        creating || editing || newVersion
          ? await Promise.all([
              request<{
                items: ResourceData[];
              }>("library"),
              request<{
                items: ResourcePerson[];
              }>("library/members"),
            ])
          : [{ items: [] }, { items: [] }];
      const overview = creating
        ? undefined
        : await compilationRequest<ProposalOverview>(
            rootId!,
            "proposal-overview",
          );
      if (
        overview &&
        selectedId &&
        !overview.versions.items.some((item) => item.id === selectedId)
      )
        throw Error(
          "\u6240\u9009\u7248\u672c\u4e0d\u5728\u5f53\u524d\u9879\u76ee\u4e2d\uff0c\u8bf7\u8fd4\u56de\u91cd\u65b0\u9009\u62e9\u3002",
        );
      const snapshot =
        !creating && (newVersion || editVersion || detailOpen)
          ? await compilationRequest<VersionSnapshot>(
              selectedId!,
              "version-configuration",
            )
          : undefined;
      const result = {
        resources: resources.items,
        members: members.items,
        overview,
        project: overview?.project,
        versions: overview?.versions,
        version: snapshot,
        versionId: snapshot ? selectedId : undefined,
        draft: creating
          ? await request<SetupDraft>("host/proposal-draft")
          : undefined,
      };
      if (
        creating &&
        "draft" in result &&
        !result.draft?.value?.project.number
      ) {
        numberRequest.current ??= request<{
          number: string;
        }>("host/proposal-number", { method: "POST", body: "{}" }).catch(
          (error) => {
            numberRequest.current = undefined;
            throw error;
          },
        );
        const { number } = await numberRequest.current;
        result.draft = {
          revision: result.draft?.revision || 0,
          value: result.draft?.value || null,
          automaticNumber: number,
        };
      }
      if (n !== sequence.current) return;
      setData(result);
      draftRevision.current =
        ("draft" in result ? result.draft?.revision : 0) || 0;
    } catch (err) {
      if (n === sequence.current)
        setError(
          err instanceof Error
            ? err.message
            : "\u9875\u9762\u672a\u80fd\u8bfb\u53d6",
        );
    }
  }, [loadKey]);
  useEffect(() => {
    void load();
    return () => {
      sequence.current++;
    };
  }, [load]);
  usePageRefresh(load);
  const base = "#projects/" + rootId,
    details = (id?: string) => base + (id ? "/versions/" + id : "");
  if (error && !data)
    return (
      <main className="jadera-proposal-page">
        <p role="alert">{error}</p>
        <Button onClick={() => void load()}>
          {"\u91cd\u65b0\u8bfb\u53d6"}
        </Button>
        <Button variant="ghost" onClick={() => onNavigate("#projects")}>
          {"\u8fd4\u56de"}
        </Button>
      </main>
    );
  if (!data)
    return (
      <main className="jadera-proposal-page" role="status">
        {"\u6b63\u5728\u8bfb\u53d6\u914d\u7f6e\u2026"}
      </main>
    );
  if ((newVersion || editVersion) && data.versionId !== selectedId)
    return (
      <main className="jadera-proposal-page">
        {error ? (
          <>
            <p role="alert">{error}</p>
            <Button size="xl" onClick={() => void load()}>
              {"\u91cd\u65b0\u8bfb\u53d6"}
            </Button>
            <Button size="xl" variant="ghost" onClick={() => onNavigate(base)}>
              {"\u8fd4\u56de"}
            </Button>
          </>
        ) : (
          <p role="status">
            {"\u6b63\u5728\u8bfb\u53d6\u7248\u672c\u914d\u7f6e\u2026"}
          </p>
        )}
      </main>
    );
  const submit = async (value: SetupSubmission, complete: () => void) => {
    const finish = async (destination: string) => {
      // A durable mutation is successful even if refreshing a collection fails.
      complete();
      try {
        await onChanged();
      } catch {
        // The destination reloads its authoritative project/version snapshot.
      }
      onNavigate(destination);
    };
    if (creating) {
      const saved = await request<SetupDraft>("host/proposal-draft", {
        method: "PUT",
        body: JSON.stringify({ revision: draftRevision.current, value }),
      });
      draftRevision.current = saved.revision;
      const result = await request<{
        id: string;
      }>("host/projects", { method: "POST", body: JSON.stringify(value) });
      try {
        await request("host/proposal-draft", {
          method: "PUT",
          body: JSON.stringify({
            revision: draftRevision.current,
            value: null,
          }),
        });
      } catch {
        /* Creation must remain reachable if draft cleanup conflicts. */
      }
      await finish("#projects/" + result.id);
      return;
    }
    if (newVersion) {
      const result = await compilationRequest<{
        selectedId: string;
      }>(rootId!, "compilations", {
        method: "POST",
        body: JSON.stringify({
          ...value,
          label: value.version.label,
          requirements: value.version.requirements,
          revision: data.versions!.revision,
        }),
      });
      await finish(details(result.selectedId));
      return;
    }
    if (editProject)
      await compilationRequest(rootId!, "project-configuration", {
        method: "PUT",
        body: JSON.stringify({
          revision: data.project!.revision,
          value: value.project,
        }),
      });
    else
      await compilationRequest(selectedId!, "version-configuration", {
        method: "PUT",
        body: JSON.stringify({
          revision: data.version!.revision,
          planRevision: data.version!.planRevision,
          deliveryRevision: data.version!.deliveryRevision,
          selectionRevision: data.version!.selectionRevision,
          inputs: value.inputs,
          value: value.version,
        }),
      });
    await finish(editProject ? base : details(selectedId));
  };
  if (creating || newVersion || editing)
    return (
      <ProposalSetupPage
        assistantOpen={assistantOpen}
        onAssistantClose={onAssistantClose}
        onExtract={(source) =>
          request("host/proposal-extract", {
            method: "POST",
            body: JSON.stringify({ source }),
          })
        }
        onExtractFile={(file) =>
          request("host/proposal-extract-file", {
            method: "POST",
            body: JSON.stringify({ file }),
          })
        }
        key={[
          creating ? "creation" : route,
          data.project?.revision,
          data.version?.revision,
          data.version?.planRevision,
          data.version?.deliveryRevision,
          data.version?.selectionRevision,
          data.draft?.revision,
        ].join(":")}
        mode={
          creating
            ? "project"
            : newVersion
              ? "version"
              : editProject
                ? "edit-project"
                : "edit-version"
        }
        creationPage={
          creating
            ? parts[2] === "version"
              ? "version"
              : parts[2] === "project"
                ? "project"
                : undefined
            : undefined
        }
        onCreationPageChange={
          creating
            ? (page, replace) =>
                onNavigate("#projects/new/" + page, { replace })
            : undefined
        }
        currentPerson={currentPerson}
        information={data.project?.value}
        version={
          newVersion
            ? {
                ...data.version!.value,
                label:
                  "V" +
                  String(data.versions!.items.length + 1).padStart(2, "0"),
                ownerId: currentPerson.id,
              }
            : data.version?.value
        }
        versions={data.versions}
        sourceVersionId={newVersion ? selectedId : undefined}
        resources={data.resources}
        members={data.members}
        externalSources={
          !creating ? (
            <SourceLibrary
              key={selectedId}
              pid={selectedId!}
              manage={!newVersion}
              scope={editProject ? "project" : "version"}
              configurationHref={editVersion ? base + "/edit" : undefined}
            />
          ) : undefined
        }
        existingFiles={editVersion ? data.version?.files : undefined}
        existingSelections={editVersion ? data.version?.selections : undefined}
        draft={data.draft}
        onDraft={
          creating
            ? async (value) => {
                const saved = await request<SetupDraft>("host/proposal-draft", {
                  method: "PUT",
                  body: JSON.stringify({
                    revision: draftRevision.current,
                    value,
                  }),
                });
                draftRevision.current = saved.revision;
              }
            : undefined
        }
        onSubmit={submit}
        onCancel={() =>
          onNavigate(
            creating ? "#projects" : editProject ? base : details(selectedId),
          )
        }
        onSource={async (id) =>
          (
            await compilationRequest<VersionSnapshot>(
              id,
              "version-configuration",
            )
          ).value
        }
      />
    );
  return (
    <>
      <ProposalDetailsPage
        materialsView={
          detailOpen ? (
            <VersionMaterials
              key={selectedId}
              pid={selectedId!}
              archived={data.project?.archived}
              onConfigure={() => onNavigate(details(selectedId) + "/edit")}
            />
          ) : undefined
        }
        sourcesView={
          <SourceLibrary
            pid={rootId!}
            scope="project"
            configurationHref={base + "/edit"}
          />
        }
        project={data.project!}
        versions={data.versions!}
        version={data.versionId === selectedId ? data.version : undefined}
        summaries={data.overview?.summaries}
        detailOpen={detailOpen}
        detailTab={
          parts[4] === "materials"
            ? "materials"
            : parts[4] === "results"
              ? "results"
              : "configuration"
        }
        loadError={error || undefined}
        onReloadVersion={() => void load()}
        onCloseVersion={() => onNavigate(base)}
        onRetry={async (id) => {
          await compilationRequest(rootId!, "compilations", {
            method: "POST",
            body: JSON.stringify({ retryId: id }),
          });
          await onChanged();
          await load();
        }}
        selectedId={selectedId!}
        onCancel={() => onNavigate("#projects")}
        onEditProject={() => onNavigate(base + "/edit")}
        onEditVersion={(id = selectedId) => onNavigate(details(id) + "/edit")}
        onCreateVersion={(sourceId) =>
          onNavigate(base + "/versions/new" + (sourceId ? "/" + sourceId : ""))
        }
        onSelect={(id, tab) =>
          onNavigate(
            details(id) + (tab && tab !== "configuration" ? "/" + tab : ""),
          )
        }
        onOpenResults={(id) => onNavigate("#ws/" + id + "/product/export")}
        onArchive={async (restore) => {
          await compilationRequest(rootId!, restore ? "restore" : "archive", {
            method: "POST",
          });
          await onChanged();
          await load();
        }}
        onOpen={(id) => onOpen(id)}
      />
    </>
  );
}
