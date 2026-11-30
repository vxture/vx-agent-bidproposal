"use client";
import { useEffect, useState, useMemo, type ReactNode } from "react";
import {
  ContentWidthContainer,
  Button,
  Icon,
  ShellDock,
  ShellHeader,
  ShellIconButton,
  Tabs,
  TabsList,
  TabsTrigger,
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
} from "@vxture/design-system";
import {
  Api,
  ProjectPanel,
  ProjectFilesSection,
  PRODUCT_REVIEW_EVENT,
} from "@vxture/ruyin-workbench-ui";
import type { TabId } from "@vxture/ruyin-workbench-ui/workspace-tabs";
import {
  usePageRefresh,
  useRefreshGuard,
  NameDialog,
  useContainerWidth,
  usePanelFocus,
} from "@bidproposal/shared/presentation";
import { SOURCE_OPEN } from "./sources/source-reference";
import { SourceLibrary } from "./sources/source-library";
import { productFetch } from "./product-fetch";
export function ProjectWorkspace({
  api,
  id,
  name,
  tab,
  section,
  content,
  onPending,
  onNavigate,
  upload,
  requirementsView,
  versionLabel,
  archived,
  onProjectChanged,
  onRename,
  onEditProject,
  onEditVersion,
  workflowContext,
}: {
  api: Api;
  id: string;
  name: string;
  tab: TabId;
  section: string;
  content: ReactNode;
  onPending: (count: number) => void;
  onNavigate: (hash: string) => void;
  upload: (file: File) => Promise<void>;
  requirementsView?: ReactNode;
  versionLabel?: string;
  archived?: boolean;
  onProjectChanged?: () => Promise<void>;
  onRename?: (name: string) => Promise<void>;
  onEditProject?: () => void;
  onEditVersion?: () => void;
  workflowContext?: ReactNode;
}) {
  const [contextOpen, setContextOpen] = useState(false),
    [rightTab, setRightTab] = useState("tasks");
  const [operationBusy, setOperationBusy] = useState(false),
    [operationError, setOperationError] = useState("");
  const [renaming, setRenaming] = useState(false);
  const [refreshRevision, setRefreshRevision] = useState(0);
  usePageRefresh(() => setRefreshRevision((value) => value + 1));
  useRefreshGuard(operationBusy || renaming);
  const region = useContainerWidth();
  const drawer = region.width !== undefined && region.width <= 1100;
  const visibleContext = contextOpen;
  const panel = usePanelFocus(visibleContext, drawer, () =>
    setContextOpen(false),
  );
  useEffect(() => {
    setContextOpen(false);
  }, [id]);
  useEffect(() => {
    const show = (event: Event) => {
      if ((event as CustomEvent).detail?.projectId !== id) return;
      setContextOpen(true);
      setRightTab("tasks");
    };
    window.addEventListener(PRODUCT_REVIEW_EVENT, show);
    return () => window.removeEventListener(PRODUCT_REVIEW_EVENT, show);
  }, [id]);
  useEffect(() => {
    const open = (event: Event) => {
      if ((event as CustomEvent).detail?.pid === id) {
        setContextOpen(true);
        setRightTab("files");
      }
    };
    window.addEventListener(SOURCE_OPEN, open);
    return () => window.removeEventListener(SOURCE_OPEN, open);
  }, [id]);
  const referenceApi = useMemo(
    () =>
      new Proxy(api, {
        get(target, key) {
          if (key === "files")
            return async (pid: string) => {
              const [files, response] = await Promise.all([
                target.files(pid),
                productFetch("/api/workbench/projects/" + pid + "/sources"),
              ]);
              if (!response.ok)
                throw Error("Source classification unavailable");
              const sources = await response.json();
              const hashes = new Set(
                sources.items.map((s: { hash: string }) => s.hash),
              );
              return {
                ...files,
                items: files.items.filter((f) => !hashes.has(f.hash)),
              };
            };
          const value = Reflect.get(target, key);
          return typeof value === "function" ? value.bind(target) : value;
        },
      }),
    [api],
  );
  const exportView = (
    <a
      className="bid-workbench-download"
      href={"/api/workbench/host/projects/" + id + "/export"}
      download
    >
      {"\u4e0b\u8f7d\u9879\u76ee\u8bb0\u5f55"}
    </a>
  );
  return (
    <div
      className="jadera-project-workspace"
      ref={region.ref}
      data-context-drawer={drawer}
    >
      <div className="jadera-business-column">
        <ShellHeader
          height="md"
          surface="background"
          className="jadera-project-context jadera-dock-header"
          leading={
            workflowContext || (
              <div className="jadera-project-identity">
                <Button
                  size="xl"
                  variant="ghost"
                  onClick={() => onNavigate("#projects")}
                >
                  {"\u6807\u4e66\u9879\u76ee"}
                </Button>
                <Icon name="chevron-right" size="xs" />
                <strong>{name}</strong>
                {versionLabel && (
                  <span className="jadera-context-version">{versionLabel}</span>
                )}
              </div>
            )
          }
          trailing={
            <div className="jadera-project-context-actions">
              <Button
                size="xl"
                variant="ghost"
                onClick={() => {
                  setContextOpen(true);
                  setRightTab("files");
                }}
              >
                {"\u62db\u6807\u6587\u4ef6"}
              </Button>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <ShellIconButton
                    icon="dots-three"
                    disabled={operationBusy}
                    label={"\u9879\u76ee\u64cd\u4f5c"}
                  />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  {onEditProject && (
                    <DropdownMenuItem
                      disabled={archived}
                      onSelect={onEditProject}
                    >
                      {"\u9879\u76ee\u4fe1\u606f"}
                    </DropdownMenuItem>
                  )}
                  {onEditVersion && (
                    <DropdownMenuItem
                      disabled={archived}
                      onSelect={onEditVersion}
                    >
                      {"\u7248\u672c\u914d\u7f6e"}
                    </DropdownMenuItem>
                  )}
                  {onRename && (
                    <DropdownMenuItem
                      disabled={archived}
                      onSelect={() => setRenaming(true)}
                    >
                      {"\u91cd\u547d\u540d\u9879\u76ee"}
                    </DropdownMenuItem>
                  )}
                  {!onEditVersion && (
                    <>
                      <DropdownMenuItem
                        onSelect={() => onNavigate("#ws/" + id + "/overview")}
                      >
                        {"\u7f16\u5236\u8981\u6c42"}
                      </DropdownMenuItem>
                    </>
                  )}
                  <DropdownMenuItem
                    onSelect={() => onNavigate("#ws/" + id + "/audit")}
                  >
                    {"\u64cd\u4f5c\u8bb0\u5f55"}
                  </DropdownMenuItem>
                  <DropdownMenuItem asChild>
                    <a
                      href={"/api/workbench/host/projects/" + id + "/export"}
                      download
                    >
                      {"\u4e0b\u8f7d\u672c\u7248\u9879\u76ee\u8bb0\u5f55"}
                    </a>
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    disabled={operationBusy}
                    onSelect={() => {
                      setOperationBusy(true);
                      setOperationError("");
                      void (
                        archived
                          ? api.restoreProject(id)
                          : api.archiveProject(id)
                      )
                        .then(async () => {
                          await onProjectChanged?.();
                        })
                        .catch((error) =>
                          setOperationError(
                            error instanceof Error
                              ? error.message
                              : "\u9879\u76ee\u64cd\u4f5c\u672a\u5b8c\u6210",
                          ),
                        )
                        .finally(() => setOperationBusy(false));
                    }}
                  >
                    {archived
                      ? "\u6062\u590d\u9879\u76ee"
                      : "\u5f52\u6863\u6574\u4efd\u6807\u4e66"}
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
              {!contextOpen && (
                <ShellIconButton
                  icon="sidebar"
                  label={"\u5c55\u5f00\u4efb\u52a1\u4e0e\u8d44\u6599"}
                  onClick={() => setContextOpen(true)}
                />
              )}
            </div>
          }
        />
        <ContentWidthContainer className="jadera-center-content">
          {renaming && onRename && (
            <NameDialog
              title={"\u91cd\u547d\u540d\u9879\u76ee"}
              initialName={name}
              maxLength={120}
              onClose={() => setRenaming(false)}
              onSave={onRename}
            />
          )}
          {operationError && (
            <p role="alert" className="jadera-project-operation-error">
              {operationError}
            </p>
          )}
          <div
            className="jadera-business-scroll"
            data-stage={tab === "product" || undefined}
            data-page-scroll={tab !== "product" || undefined}
          >
            <div
              hidden={tab !== "product"}
              className="jadera-business-stage-slot"
            >
              {content}
            </div>
            {tab === "overview" && requirementsView
              ? requirementsView
              : tab !== "product" && (
                  <ProjectPanel
                    key={refreshRevision}
                    api={api}
                    id={id}
                    tab={tab}
                    exportView={exportView}
                  />
                )}
          </div>
        </ContentWidthContainer>
      </div>
      {drawer && visibleContext && (
        <button
          className="jadera-drawer-backdrop"
          aria-label={"\u5173\u95ed\u8f85\u52a9\u680f"}
          onClick={() => setContextOpen(false)}
          tabIndex={-1}
        />
      )}
      <div
        ref={panel}
        tabIndex={-1}
        role={drawer ? "dialog" : "complementary"}
        aria-modal={drawer && visibleContext ? true : undefined}
        aria-label={"\u4efb\u52a1\u4e0e\u8d44\u6599"}
        hidden={!visibleContext}
        className="jadera-context-slot"
      >
        <ShellDock mode="narrow" className="jadera-context-dock">
          <ShellHeader
            height="md"
            surface="card"
            className="jadera-dock-header"
            leading={
              <Tabs value={rightTab} onValueChange={setRightTab}>
                <TabsList>
                  <TabsTrigger value="tasks">{"\u4efb\u52a1"}</TabsTrigger>
                  <TabsTrigger value="files">{"\u8d44\u6599"}</TabsTrigger>
                </TabsList>
              </Tabs>
            }
            trailing={
              <ShellIconButton
                icon="x"
                label={"\u5173\u95ed\u8f85\u52a9\u680f"}
                onClick={() => setContextOpen(false)}
              />
            }
          />
          <div className="jadera-context-body">
            <div hidden={rightTab !== "tasks"}>
              <ProjectPanel
                api={api}
                id={id}
                tab="tasks"
                surface={{ productId: "bidproposal", available: true }}
                onPending={onPending}
                productView={<span />}
              />
            </div>
            <div hidden={rightTab !== "files"}>
              <SourceLibrary
                key={id + ":" + refreshRevision}
                pid={id}
                compact
              />
              <div className="jadera-reference-files">
                <ProjectFilesSection
                  key={refreshRevision}
                  api={referenceApi}
                  projectId={id}
                  grants={[]}
                  uploadFile={upload}
                />
              </div>
            </div>
          </div>
        </ShellDock>
      </div>
    </div>
  );
}
