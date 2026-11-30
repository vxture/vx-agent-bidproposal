"use client";
/**
 * @package @bidproposal/app
 * @layer Presentation
 * @category Workbench
 * @author AI-Generated
 * @date 2026-11-25
 */
import { usePathname, useRouter } from "next/navigation";
import type { ReactNode } from "react";
import { WritingWorkspaceProvider, useWritingWorkspace } from "./workflow/provider";
import { writingPath } from "./workflow/routes";
import { WritingContext } from "./workflow/tender-page";
import { WorkflowAssistant } from "./workflow/planning-page";
import { WorkspaceLoading } from "./workspace-loading";
import { productFetch } from "./product-fetch";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Button,
  ShellViewport,
  ShellPageContainer,
  FullscreenProvider,
} from "@vxture/design-system";
import { Api, LocaleContext, PRODUCT_REVIEW_EVENT } from "@vxture/ruyin-workbench-ui";
import type { ProductInfo, ProjectMeta } from "@vxture/ruyin-workbench-ui/api";
import type { ProductNavItem } from "@vxture/ruyin-workbench-ui/product-navigation";
import type { TabId } from "@vxture/ruyin-workbench-ui/workspace-tabs";
import { readAccess } from "../access/access-reader";
import { isThrough, type AccessState } from "../access/types";
import { EntryShell } from "../access/entry-shell";
import { EntryCard } from "../access/entry-card";
import { entryKindFor, gateLoginUrl } from "../access/entry-content";
import {
  ApplicationHeader,
  usePageRefresh,
  useRefreshGuard,
  PageScrollHint,
  ProjectCollection,
  HomeCompanion,
  AssistantDock,
  useAssistantVisibility,
  WorkflowNavigation,
  CompilationSelector,
  useContainerWidth,
  type ProjectCardData,
} from "@bidproposal/shared/presentation";
import { ProjectWorkspace } from "./project-workspace";
import { ProposalPage } from "./proposal-page";
import { WorkspaceSearch } from "./workspace-search";
import { SessionRecovery } from "./session-recovery";
import { compilationRequest, useCompilations } from "./compilation-client";
import { ResourceCollection } from "./resource-collection";
import { assistantClient } from "./assistant-client";
import { ResourceProgress } from "./resources";
import { resourceDetailAction } from "@bidproposal/shared/resources";
import { Management, ManagementNavigation } from "./management";
import { displayNameFor } from "../auth/lib/display";
import { ProductMark } from "../access/product-mark";
import "@bidproposal/shared/presentation.css";
import { BRAND } from "@bidproposal/shared/brand";
import { ProductIdentity } from "../access/product-identity";
import "./workbench.css";

// --- Original presentation with explicit Web transport --------------------
const labels = [
  "\u62db\u6807\u89e3\u8bfb",
  "\u9700\u6c42\u786e\u8ba4",
  "\u7f16\u5199\u89c4\u5212",
  "\u6807\u4e66\u7f16\u5199",
  "\u5ba1\u6838\u4fee\u8ba2",
  "\u6210\u679c\u5bfc\u51fa",
];
const stages = ["analysis", "requirements", "planning", "chapters", "review", "export"];
const initialNavigation: ProductNavItem[] = stages.map((id, index) => ({
  id,
  label: labels[index]!,
  state: "pending",
}));
const product: ProductInfo = {
  id: BRAND.productCode,
  name: BRAND.fullName,
  version: "1.17.4",
  installed: true,
  state: "active",
  entitled: true,
  availability: "available",
  subscription: null,
  commercialIntent: null,
  versions: ["1.17.4"],
  managed: true,
  supply: "package",
};
const transport: typeof fetch = (input, init) => {
  if (typeof input !== "string" || !input.startsWith("/") || input.startsWith("//"))
    return Promise.reject(Error("Invalid project request"));
  const headers = new Headers(init?.headers);
  headers.delete("authorization");
  return productFetch("/api/workbench/host" + input, {
    ...init,
    headers,
    credentials: "same-origin",
    cache: "no-store",
    redirect: "error",
  });
};
const loadCompilations = (id: string) =>
  compilationRequest<import("@bidproposal/shared/compilations").CompilationList>(
    id,
    "compilations",
  );

import {SourceReader} from "./sources/source-reader";
export function WorkbenchApplication({
  writing,
  reader,
  children,
}: {
  reader?:{pid:string;id:string};
  writing?: { rootId: string; versionId: string };
  children?: ReactNode;
}) {
  const router = useRouter();
  const [access, setAccess] = useState<AccessState | null>(null),
    [failed, setFailed] = useState(false);
  const refresh = useCallback(() => {
    setFailed(false);
    void readAccess()
      .then(setAccess)
      .catch(() => setFailed(true));
  }, []);
  useEffect(refresh, [refresh]);
  if (!access && !failed) return <WorkspaceLoading />;
  if (!access || !isThrough(access)) {
    const kind = failed ? "access-unavailable" : !access ? "checking" : entryKindFor(access);
    return (
      <EntryShell>
        <EntryCard
          user={access && "user" in access ? access.user : undefined}
          kind={kind}
          actionHref={kind === "signin" ? gateLoginUrl("/") : undefined}
          onAction={kind === "signin" ? undefined : refresh}
        />
      </EntryShell>
    );
  }
  return (
    <LocaleContext.Provider value="zh-CN">
      <FullscreenProvider>
        {writing ? (
          <WritingWorkspaceProvider
            rootId={writing.rootId}
            versionId={writing.versionId}
            onNavigate={(target: string) => router.push("/" + target)}
          >
            <Workspace access={access} writing={writing}>
              {children}
            </Workspace>
          </WritingWorkspaceProvider>
        ) : (
          <Workspace access={access} reader={reader} />
        )}
      </FullscreenProvider>
    </LocaleContext.Provider>
  );
}
function Workspace({
  access,
  writing,
  reader,
  children,
}: {
  access: AccessState;
  reader?:{pid:string;id:string};
  writing?: { rootId: string; versionId: string };
  children?: ReactNode;
}) {
  const router = useRouter(),
    pathname = usePathname(),
    workflow = useWritingWorkspace();
  const api = useMemo(() => {
    const client = new Api("", transport);
    client.selectedResourceUnit = async (pid, readingId, index) => {
      const [job, unit] = await Promise.all([
        transport("/projects/" + pid + "/readings/" + readingId),
        transport("/projects/" + pid + "/readings/" + readingId + "/units/" + index),
      ]);
      if (!job.ok || !unit.ok) throw Error("Selected source unavailable");
      const meta = await job.json(),
        value = await unit.json();
      return { text: value.text as string, total: meta.units as number };
    };
    return client;
  }, []);
  const [hash, setHash] = useState("");
  const [navigationFailure, setNavigationFailure] = useState<string>();
  const navigationSequence = useRef(0);
  const [projects, setProjects] = useState<(ProjectMeta & ProjectCardData)[]>([]),
    [state, setState] = useState<"loading" | "failed" | "ready">("loading");
  const items = workflow?.snapshot.status?.items || initialNavigation;
  const [collapsed, setCollapsed] = useState(false),
    [pending, setPending] = useState(0);
  const [assistantOpen, setAssistantOpen] = useAssistantVisibility();
  useEffect(() => {
    const show = () => setAssistantOpen(true);
    window.addEventListener("jadera:open-assistant", show);
    return () => window.removeEventListener("jadera:open-assistant", show);
  }, [setAssistantOpen]);
  const [searchOpen, setSearchOpen] = useState(false);
  const workRegion = useContainerWidth();
  const shellRegion = useContainerWidth();
  const compactWorkflow = shellRegion.width === undefined ? undefined : shellRegion.width <= 990;
  useEffect(() => {
    if (compactWorkflow !== undefined) setCollapsed(compactWorkflow);
  }, [compactWorkflow]);
  const effectiveHash = writing
    ? "#ws/" + writing.versionId + "/product/" + pathname.split("/").at(-1)
    : hash;
  const parts = effectiveHash.split("/"),
    projectId = parts[0] === "#ws" ? parts[1] : undefined;
  const compilation = useCompilations(projectId);
  const currentVersion = compilation.data?.items.find((item) => item.id === projectId);
  const versionLabel = currentVersion?.label;
  const logicalProjectId = compilation.data?.rootId ?? projectId;
  const projectArchived = !!projects.find((project) => project.id === logicalProjectId)?.archivedAt;
  const projectName =
    compilation.data?.projectName ||
    projects.find((project) => project.id === logicalProjectId)?.name;
  const projectShortName = projects.find((project) => project.id === logicalProjectId)?.shortName;
  const tab: TabId =
    parts[2] === "context" ||
    parts[2] === "tasks" ||
    parts[2] === "audit" ||
    parts[2] === "overview"
      ? parts[2]
      : "product";
  const section = parts[3] && stages.includes(parts[3]) ? parts[3] : "analysis";
  const library = parts[0] === "#library" || parts[0] === "#knowledge",
    proposalPage = parts[0] === "#projects" && !!parts[1],
    catalog = effectiveHash === "#projects",
    management = parts[0] === "#admin",
    adminPage = ["account", "members", "resource-types", "template-types"].includes(parts[1] || "")
      ? parts[1]!
      : "overview";
  const proposalAssistant =
    proposalPage && ((parts[1] === "new" && parts[2] !== "version") || parts[2] === "edit");
  const [lastProject, setLastProject] = useState<string>();
  const user = "user" in access ? access.user : undefined;
  const lastKey =
    "jadera-last-project:" + [user?.sub, user?.activeOrg, user?.activeWorkspace].join(":");
  useEffect(() => {
    try {
      setLastProject(localStorage.getItem(lastKey) || undefined);
    } catch {
      // Remembering a view is optional when browser storage is unavailable.
    }
  }, [lastKey]);
  const navigate = useCallback(
    (href: string, options?: { replace?: boolean }) => {
      if (!window.dispatchEvent(new Event("jadera:before-navigate", { cancelable: true }))) return;
      const sequence = ++navigationSequence.current;
      setNavigationFailure(undefined);
      const legacy =
        /^#ws\/([^/]+)\/product\/(analysis|requirements|planning|chapters|review|export)$/.exec(
          href,
        );
      if (legacy) {
        void loadCompilations(legacy[1]!)
          .then((group) => {
            if (
              sequence !== navigationSequence.current ||
              !window.dispatchEvent(new Event("jadera:before-navigate", { cancelable: true }))
            )
              return;
            const path = writingPath(group.rootId, legacy[1]!, legacy[2]);
            options?.replace ? router.replace(path) : router.push(path);
          })
          .catch(() => {
            if (sequence === navigationSequence.current) setNavigationFailure(href);
          });
        return;
      }
      if (writing || reader || href.startsWith("/")) {
        options?.replace
          ? router.replace(href.startsWith("#") ? "/" + href : href)
          : router.push(href.startsWith("#") ? "/" + href : href);
        return;
      }
      if (options?.replace) {
        const url = new URL(location.href);
        url.hash = href;
        history.replaceState(null, "", url);
        window.dispatchEvent(new HashChangeEvent("hashchange"));
      } else location.hash = href;
    },
    [router, !!writing, !!reader],
  );
  useEffect(() => {
    if (projectId && tab === "overview" && logicalProjectId)
      navigate("#projects/" + logicalProjectId + "/versions/" + projectId);
  }, [projectId, tab, logicalProjectId, navigate]);
  const projectsLoaded = useRef(false);
  const reload = useCallback(
    async (notify = false) => {
      try {
        const response = await api.projects();
        setProjects(
          response.items.map((raw) => {
            const project = raw as ProjectMeta &
              ProjectCardData & {
                compilationRecords?: {
                  id: string;
                  label: string;
                  record?: ProjectCardData["record"];
                  backgroundTaskRunning?: boolean;
                }[];
              };
            for (const key of ["owner", "creator"] as const) {
              const person = project[key];
              if (person && person.id === user?.sub && user?.picture)
                project[key] = { ...person, avatarSrc: user.picture };
            }
            let selected = project.id;
            try {
              selected = localStorage.getItem(lastKey + ":version:" + project.id) || project.id;
            } catch {
              /* Use the original version if view storage is unavailable. */
            }
            const version = project.compilationRecords?.find((item) => item.id === selected);
            return version
              ? {
                  ...project,
                  record: version.record,
                  versionLabel: version.label,
                  backgroundTaskRunning: version.backgroundTaskRunning,
                }
              : project;
          }),
        );
        projectsLoaded.current = true;
        setState("ready");
      } catch {
        if (!projectsLoaded.current) setState("failed");
        if (notify) throw Error("Projects could not be refreshed");
      }
    },
    [api, lastKey, user?.sub, user?.picture],
  );
  usePageRefresh(async () => {
    if (projectId || ["#home", "#projects", ""].includes(parts[0] || "")) await reload(true);
  });
  useEffect(() => {
    let acceptedHash = window.location.hash;
    const update = () => {
      if (
        window.location.hash !== acceptedHash &&
        !window.dispatchEvent(new Event("jadera:before-navigate", { cancelable: true }))
      ) {
        window.history.replaceState(null, "", acceptedHash);
        return;
      }
      acceptedHash = window.location.hash;
      setHash(acceptedHash);
    };
    update();
    window.addEventListener("hashchange", update);
    return () => {
      window.removeEventListener("hashchange", update);
    };
  }, []);
  useEffect(() => {
    void reload();
  }, [reload, projectId]);
  useEffect(() => {
    if (projectId) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const refresh = async () => {
      if (document.visibilityState === "visible") await reload();
      if (!stopped) timer = setTimeout(refresh, 5000);
    };
    timer = setTimeout(refresh, 5000);
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [reload, projectId]);
  useEffect(() => {
    if (!writing && projectId && tab === "product")
      navigate("#ws/" + projectId + "/product/" + section, { replace: true });
  }, [writing, projectId, tab, section, navigate]);
  useEffect(() => {
    if (!projectId || tab !== "product") return;
    if (!logicalProjectId) return;
    setLastProject(logicalProjectId);
    try {
      localStorage.setItem(lastKey, logicalProjectId);
      localStorage.setItem(lastKey + ":version:" + logicalProjectId, projectId);
      localStorage.setItem(lastKey + ":" + projectId, section);
    } catch {
      // Project persistence does not depend on local view preferences.
    }
  }, [projectId, logicalProjectId, tab, section, lastKey]);
  const open = async (id: string) => {
    await reload();
    setLastProject(id);
    try {
      localStorage.setItem(lastKey, id);
    } catch {
      // Continue to the project even when browser storage is unavailable.
    }
    let resume =
      stages[projects.find((project) => project.id === id)?.record?.stageIndex ?? 0] || "analysis";
    try {
      const saved = localStorage.getItem(lastKey + ":" + id);
      if (saved && stages.includes(saved)) resume = saved;
    } catch {
      // The recorded stage remains the fallback for this project.
    }
    let selectedId = id;
    try {
      const saved = localStorage.getItem(lastKey + ":version:" + id);
      if (saved && saved !== id) {
        const versions = await compilationRequest<
          import("@bidproposal/shared/compilations").CompilationList
        >(id, "compilations");
        if (versions.items.some((item) => item.id === saved && item.state === "ready"))
          selectedId = saved;
      }
      const stage = localStorage.getItem(lastKey + ":" + selectedId);
      if (stage && stages.includes(stage)) resume = stage;
    } catch {
      /* The original project stays available if a saved version cannot be resolved. */
    }
    navigate("#ws/" + selectedId + "/product/" + resume);
  };
  const openVersion = async (id: string) => {
    try {
      const versions = await loadCompilations(id),
        origin = versions.items.find((item) => item.id === id)?.origin;
      let resume: string = origin?.stage && origin.stage !== "overview" ? origin.stage : "analysis";
      try {
        const saved = localStorage.getItem(lastKey + ":" + id);
        if (saved && stages.includes(saved)) resume = saved;
      } catch {
        /* Use this version's configured starting stage. */
      }
      navigate("#ws/" + id + "/product/" + resume);
    } catch {
      navigate("#ws/" + id + "/product/analysis");
    }
  };
  const page = projectId
    ? "business"
    : reader
      ? "projects"
      : library
      ? "knowledge"
      : catalog || proposalPage
        ? "projects"
        : management
          ? "admin"
          : parts[0] === "#templates"
            ? "templates"
            : hash === "#help"
              ? "help"
              : "home";
  const headerNavigate = (target: string) =>
    navigate(
      (
        {
          home: "#home",
          projects: "#projects",
          knowledge: "#library",
          templates: "#templates",
          admin: "#admin",
          help: "#help",
        } as Record<string, string>
      )[target] || "#home",
    );
  const assistant = () => setAssistantOpen((value) => !value);
  const signOut = () => {
    const form = document.createElement("form");
    form.method = "post";
    form.action = "/auth/logout";
    document.body.append(form);
    form.submit();
  };
  const upload = async (file: File) => {
    const bytes = new Uint8Array(await file.arrayBuffer());
    let encoded = "";
    for (let i = 0; i < bytes.length; i += 16384)
      encoded += String.fromCharCode(...bytes.subarray(i, i + 16384));
    const response = await transport("/projects/" + projectId + "/files", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: file.name, base64: btoa(encoded) }),
    });
    if (!response.ok) {
      const error = await response.json();
      throw Error(error.message ?? "Upload failed");
    }
  };
  return (
    <div
      ref={shellRegion.ref}
      data-page-width="preferred"
      className="bid-workbench"
      id="jadera-application"
    >
      <ShellViewport
        header={
          <ApplicationHeader
            brand={<ProductIdentity />}
            identity={{
              name: displayNameFor(user, "\u5f53\u524d\u8d26\u53f7"),
              email: user?.email || undefined,
              account: user?.account || undefined,
              phone: user?.phone,
              realNameVerified: user?.realNameVerified,
              avatarSrc: user?.picture || undefined,
              organization: user?.activeOrgName || undefined,
              organizationId: user?.activeOrg || undefined,
              workspaceId: user?.activeWorkspace || undefined,
              organizationShortName: user?.activeOrgDisplayName || undefined,
              organizationLogoSrc: user?.activeOrgLogoUrl || undefined,
              workspace: user?.activeWorkspaceName || undefined,
              personal: user?.activeOrgType === "personal",
            }}
            page={page}
            projectCount={projects.length}
            onNavigate={headerNavigate}
            onSignOut={signOut}
            onAssistant={assistant}
            assistantOpen={assistantOpen}
            search={
              <WorkspaceSearch
                open={searchOpen}
                onOpen={() => setSearchOpen(true)}
                onClose={() => setSearchOpen(false)}
                projects={projects}
                onNavigate={navigate}
              />
            }
          />
        }
        sidebar={
          projectId ? (
            <WorkflowNavigation
              onNavigate={navigate}
              stageHref={
                writing
                  ? (stage) => writingPath(writing.rootId, writing.versionId, stage)
                  : undefined
              }
              steps={items}
              projectId={projectId}
              activeId={tab === "product" ? section : tab}
              collapsed={collapsed}
              onToggle={() => setCollapsed(!collapsed)}
              pending={pending}
              versionSelector={
                <CompilationSelector
                  key={projectId}
                  data={compilation.data}
                  selectedId={projectId}
                  collapsed={collapsed}
                  readOnly={projectArchived}
                  loading={compilation.loading}
                  failed={compilation.failed}
                  onReload={() => void compilation.reload()}
                  onSelect={(id) => navigate("#projects/" + logicalProjectId + "/versions/" + id)}
                  onNew={() => navigate("#projects/" + logicalProjectId + "/versions/new")}
                  onRetry={async (id) => {
                    const result = await compilationRequest<{
                      selectedId: string;
                    }>(projectId, "compilations", {
                      method: "POST",
                      body: JSON.stringify({ retryId: id }),
                    });
                    navigate("#ws/" + result.selectedId + "/overview");
                  }}
                  onRename={async (label) => {
                    await compilationRequest(projectId, "compilations", {
                      method: "PATCH",
                      body: JSON.stringify({
                        label,
                        revision: compilation.data?.revision,
                      }),
                    });
                    await compilation.reload();
                    await reload();
                  }}
                  onCreate={async (input) => {
                    const result = await compilationRequest<{
                      selectedId: string;
                    }>(projectId, "compilations", {
                      method: "POST",
                      body: JSON.stringify(input),
                    });
                    navigate(
                      "#ws/" +
                        result.selectedId +
                        (input.startStage === "overview"
                          ? "/overview"
                          : "/product/" + input.startStage),
                    );
                  }}
                />
              }
            />
          ) : management ? (
            <ManagementNavigation
              page={adminPage}
              collapsed={collapsed}
              onToggle={() => setCollapsed(!collapsed)}
            />
          ) : null
        }
        sidebarMode={!projectId && !management ? "hidden" : collapsed ? "collapsed" : "expanded"}
      >
        <ShellPageContainer
          width="wide-2xl"
          className={projectId ? "workbench-page" : "workbench-page jadera-landing-page"}
        >
          <div className="jadera-work-area" ref={workRegion.ref}>
            {navigationFailure && (
              <div role="alert" className="jadera-writing-feedback">
                {"\u6682\u65f6\u65e0\u6cd5\u6253\u5f00\u7f16\u5236\u7248\u672c"}
                <Button variant="secondary" onClick={() => navigate(navigationFailure)}>
                  {"\u91cd\u8bd5"}
                </Button>
              </div>
            )}
            {reader?<SourceReader pid={reader.pid} id={reader.id} expanded onClose={()=>{if(window.history.length>1)router.back();else router.push("/#projects/"+reader.pid);}}/>:proposalPage ? (
              <ProposalPage
                key={hash.split("/").slice(0, 2).join("/")}
                route={hash}
                assistantOpen={assistantOpen}
                onAssistantClose={() => setAssistantOpen(false)}
                currentPerson={{
                  id: user!.sub,
                  name: displayNameFor(user, "\u5f53\u524d\u6210\u5458"),
                  avatarSrc: user?.picture || undefined,
                }}
                onNavigate={navigate}
                onChanged={reload}
                onOpen={(id) => void openVersion(id)}
              />
            ) : projectId ? (
              <ProjectWorkspace
                key={projectId}
                api={api}
                id={projectId}
                name={projectName || "\u6807\u4e66\u9879\u76ee"}
                tab={tab}
                section={section}
                workflowContext={
                  writing ? (
                    <WritingContext
                      section={section}
                      name={projectName || "\u6807\u4e66\u9879\u76ee"}
                      shortName={projectShortName}
                      versionLabel={versionLabel}
                      versionNumber={currentVersion?.number}
                      onProjects={() => navigate("#projects")}
                    />
                  ) : undefined
                }
                content={writing ? children : <WorkspaceLoading />}
                onPending={setPending}
                onNavigate={navigate}
                upload={upload}
                versionLabel={versionLabel}
                archived={projectArchived}
                onProjectChanged={reload}
                onEditProject={() => navigate("#projects/" + logicalProjectId + "/edit")}
                onEditVersion={() =>
                  navigate("#projects/" + logicalProjectId + "/versions/" + projectId + "/edit")
                }
              />
            ) : library || page === "templates" ? (
              <ResourceCollection
                organizationName={user?.activeOrgName || undefined}
                workspaceName={user?.activeWorkspaceName || undefined}
                tenantLabel={user?.activeOrgDisplayName || user?.activeOrgName || undefined}
                loadCompilations={loadCompilations}
                templates={page === "templates"}
                onConfigureTypes={() =>
                  navigate("#admin/" + (page === "templates" ? "template-types" : "resource-types"))
                }
                projects={projects}
                onUse={async (resource, version, pid) => {
                  const selected = await transport("/projects/" + pid + "/library-selection");
                  if (!selected.ok)
                    throw Error(
                      "\u9879\u76ee\u8d44\u6599\u672a\u80fd\u8bfb\u53d6\uff0c\u8bf7\u91cd\u8bd5",
                    );
                  const snapshot = await selected.json();
                  const saved = await transport("/projects/" + pid + "/library-selection", {
                    method: "POST",
                    headers: { "content-type": "application/json" },
                    body: JSON.stringify({
                      id: resource.id,
                      version,
                      revision: snapshot.revision,
                    }),
                  });
                  if (!saved.ok)
                    throw Error(
                      "\u9009\u7528\u672a\u5b8c\u6210\uff0c\u8bf7\u91cd\u65b0\u8bfb\u53d6\u9879\u76ee\u540e\u91cd\u8bd5",
                    );
                }}
                onOpenProject={(id) => navigate("#ws/" + id + "/product/analysis")}
                documentVersion={
                  parts[2] === "file" && /^\d+$/.test(parts[3] || "") ? Number(parts[3]) : undefined
                }
                detailAction={resourceDetailAction(parts[2])}
                onOpenFile={(id, version) =>
                  navigate(
                    (page === "templates" ? "#templates" : "#library") +
                      "/" +
                      id +
                      "/file/" +
                      version,
                  )
                }
                onCloseFile={(id) =>
                  navigate((page === "templates" ? "#templates" : "#library") + "/" + id)
                }
                selectedId={parts[1] !== "bidproposal" ? parts[1] : undefined}
                onSelect={(id, action) =>
                  navigate(
                    (page === "templates" ? "#templates" : "#library") +
                      (id ? "/" + id + (action && action !== "info" ? "/" + action : "") : ""),
                  )
                }
              />
            ) : management ? (
              <Management access={access} page={adminPage} onNavigate={navigate} />
            ) : page === "help" ? (
              <main className="jadera-static-page" data-page-scroll>
                <h1>{"\u4f7f\u7528\u5e2e\u52a9"}</h1>
                <p>
                  {
                    "\u521b\u5efa\u6216\u9009\u62e9\u6807\u4e66\u9879\u76ee\u540e\uff0c\u4f9d\u6b21\u5b8c\u6210\u62db\u6807\u89e3\u8bfb\u3001\u9700\u6c42\u786e\u8ba4\u3001\u7f16\u5199\u89c4\u5212\u3001\u6807\u4e66\u7f16\u5199\u3001\u5ba1\u6838\u4fee\u8ba2\u548c\u6210\u679c\u5bfc\u51fa\u3002"
                  }
                </p>
                <Button onClick={() => navigate("#projects")}>
                  {"\u67e5\u770b\u6807\u4e66\u9879\u76ee"}
                </Button>
              </main>
            ) : (
              <ProjectCollection
                projects={projects}
                state={state}
                catalog={catalog}
                currentId={lastProject}
                onOpen={(id) => navigate("#projects/" + id)}
                onCreate={() => navigate("#projects/new/project")}
                onCatalog={() => navigate("#projects")}
                onReload={() => void reload()}
                onContinue={
                  projects.some((project) => project.id === lastProject && !project.archivedAt)
                    ? () => void open(lastProject!)
                    : undefined
                }
                brand={
                  <>
                    <ProductMark size={20} />
                    <span>{BRAND.fullName}</span>
                  </>
                }
                resources={
                  <ResourceProgress
                    tenantLabel={user?.activeOrgDisplayName || user?.activeOrgName || undefined}
                    onKnowledge={(id, action) =>
                      navigate(
                        "#library" +
                          (id ? "/" + id + (action && action !== "info" ? "/" + action : "") : ""),
                      )
                    }
                    onTemplates={(id, action) =>
                      navigate(
                        "#templates" +
                          (id ? "/" + id + (action && action !== "info" ? "/" + action : "") : ""),
                      )
                    }
                    onOpenFile={(id, version, templates) =>
                      navigate((templates ? "#templates/" : "#library/") + id + "/file/" + version)
                    }
                  />
                }
                companion={
                  <HomeCompanion
                    running={projects.some(
                      (project) => project.backgroundTaskRunning && !project.archivedAt,
                    )}
                    onOpen={assistant}
                  />
                }
              />
            )}
            <AssistantDock
              drawer={workRegion.width !== undefined && workRegion.width <= 1100}
              open={assistantOpen && !proposalAssistant}
              onClose={() => setAssistantOpen(false)}
              client={assistantClient}
              projectId={projectId}
              projectName={projectName}
              workflow={writing ? <WorkflowAssistant /> : undefined}
              workflowRunning={
                workflow?.session.tender?.run?.state === "running" ||
                workflow?.session.planning?.run?.state === "running"
              }
            />
            <PageScrollHint scopeRef={workRegion.ref} />
          </div>
        </ShellPageContainer>
      </ShellViewport>
      <SessionRecovery original={access} />
    </div>
  );
}
