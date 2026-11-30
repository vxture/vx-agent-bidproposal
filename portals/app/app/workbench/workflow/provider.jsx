"use client";
import React, {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { PRODUCT_REVIEW_EVENT } from "@vxture/ruyin-workbench-ui";
import { usePageRefresh, useRefreshGuard } from "@bidproposal/shared/presentation";
import { productFetch } from "../product-fetch";
import { workflowRuntime } from "./runtime.mjs";
import { WritingWorkspaceSession } from "./session.mjs";
import { usePathname, useRouter } from "next/navigation";
import { writingPath } from './routes';
import { retainDraftOnHistoryNavigation } from "./history-guard.mjs";
import { inspectTask } from "./task-inspection.mjs";
const Context = createContext(
  /** @type {{session:WritingWorkspaceSession,snapshot:ReturnType<WritingWorkspaceSession['getSnapshot']>,ready:boolean,failure:string,rootId:string,versionId:string,retry:()=>void}|null} */ (
    null
  ),
);
export const useWritingWorkspace = () => useContext(Context);
export function WritingWorkspaceProvider({
  rootId,
  versionId,
  onNavigate,
  children,
  fetcher = productFetch,
}) {
  const pathname = usePathname();
  const router = useRouter();
  const navigation = useRef(onNavigate);
  navigation.current = onNavigate;
  const session = useMemo(
    () =>
      new WritingWorkspaceSession(
        workflowRuntime(versionId, {
          fetcher,
          inspectTask(taskInstanceId) { inspectTask(window, versionId, taskInstanceId); },
          review(taskInstanceId) {
            window.dispatchEvent(
              new CustomEvent(PRODUCT_REVIEW_EVENT, {
                detail: { projectId: versionId, taskInstanceId },
              }),
            );
          },
          configure() {
            if (window.dispatchEvent(new Event("jadera:before-navigate", { cancelable: true })))
              navigation.current("#projects/" + rootId + "/versions/" + versionId + "/edit");
          },
          navigate(stage) {
            if(window.dispatchEvent(new Event('jadera:before-navigate',{cancelable:true})))
              router.push(writingPath(rootId,versionId,stage));
          },
        }),
      ),
    [rootId, versionId, fetcher],
  );
  const snapshot = useSyncExternalStore(
    session.subscribe,
    session.getSnapshot,
    session.getSnapshot,
  );
  const [ready, setReady] = useState(false),
    [failure, setFailure] = useState(""),
    [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let stopped = false;
    setReady(false);
    setFailure("");
    void (async () => {
      const response = await fetcher(
        "/api/workbench/host/projects/" + versionId + "/compilations",
        { credentials: "same-origin", cache: "no-store" },
      );
      if (!response.ok) throw Error("\u65e0\u6cd5\u786e\u8ba4\u672c\u7248\u6240\u5c5e\u9879\u76ee");
      const group = await response.json();
      if (
        group.rootId !== rootId ||
        !group.items.some((item) => item.id === versionId && item.state === "ready")
      )
        throw Error("\u7248\u672c\u4e0e\u9879\u76ee\u4e0d\u5339\u914d");
      if (stopped) return;
      await session.initialize();
      if (!stopped) setReady(true);
    })().catch((error) => {
      if (!stopped) setFailure(error.message);
    });
    return () => {
      stopped = true;
    };
  }, [session, rootId, versionId, fetcher, attempt]);
  useEffect(() => {
    let timer,
      stopped = false;
    const poll = async () => {
      if (stopped) return;
      if (ready && document.visibilityState !== "hidden") await session.tick();
      if (!stopped) timer = setTimeout(poll, 2500);
    };
    timer = setTimeout(poll, 2500);
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [session, ready]);
  usePageRefresh(async () => {
    if (ready) await session.activate(session.active);
  });
  useRefreshGuard(snapshot.dirty || snapshot.busy, () =>
    session.emit({ notice: "\u8bf7\u5148\u4fdd\u5b58\u6216\u53d6\u6d88\u5f53\u524d\u64cd\u4f5c" }),
  );
  useEffect(() => {
    const guard = (event) => {
      if (session.snapshot.dirty || session.snapshot.busy) {
        event.preventDefault();
        session.emit({
          notice: "\u8bf7\u5148\u4fdd\u5b58\u6216\u53d6\u6d88\u5f53\u524d\u64cd\u4f5c",
        });
      }
    };
    const unload = (event) => {
      if (session.snapshot.dirty) {
        event.preventDefault();
        event.returnValue = "";
      }
    };
    window.addEventListener("jadera:before-navigate", guard);
    window.addEventListener("beforeunload", unload);
    return () => {
      window.removeEventListener("jadera:before-navigate", guard);
      window.removeEventListener("beforeunload", unload);
    };
  }, [session]);
  useEffect(
    () =>
      retainDraftOnHistoryNavigation(
        window,
        window.history,
        window.location.href,
        () => session.snapshot.dirty || session.snapshot.busy,
        () =>
          session.emit({
            notice: "\u8bf7\u5148\u4fdd\u5b58\u6216\u53d6\u6d88\u5f53\u524d\u4fee\u6539",
          }),
      ),
    [session, pathname],
  );
  return (
    <Context.Provider
      value={{
        session,
        snapshot,
        ready,
        failure,
        rootId,
        versionId,
        retry: () => setAttempt((value) => value + 1),
      }}
    >
      {children}
    </Context.Provider>
  );
}
