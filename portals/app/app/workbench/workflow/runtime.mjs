/** Same-document authenticated adapter. No browser-window or renderer protocol. */
export const WORKFLOW_READ_TIMEOUT_MS = 30000;
export function workflowRuntime(versionId, { fetcher, review, configure, inspectTask = /** @type {((taskInstanceId: string) => void) | undefined} */ (undefined), navigate = undefined }) {
  if (!/^(?:prj_[a-f0-9]{32}|[a-f0-9-]{36})$/i.test(versionId)) throw Error("Invalid version");
  return {
    review,
    inspectTask,
    configure,
    navigate,
    openAssistant() {
      if (typeof window !== "undefined") window.dispatchEvent(new Event("jadera:open-assistant"));
    },
    async request(method, path, body) {
      if (
        !["GET", "POST", "PUT", "DELETE"].includes(method) ||
        !/^\/[A-Za-z0-9_/-]+$/.test(path) ||
        path.includes("//")
      )
        throw Error("Invalid workflow request");
      // Only bounded UI reads use this deadline. AI work and mutations keep
      // their existing server-side lifetime and must never be replayed here.
      const controller = method === "GET" ? new AbortController() : null;
      /** @type {ReturnType<typeof setTimeout> | undefined} */
      let timer;
      const read = async () => {
        const response = await fetcher("/api/workbench/projects/" + versionId + path, {
          method,
          credentials: "same-origin",
          cache: "no-store",
          redirect: "error",
          headers: body === undefined ? {} : { "content-type": "application/json" },
          ...(controller ? { signal: controller.signal } : {}),
          ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        });
        const value = await response.json();
        return response.ok
          ? { ok: true, status: response.status, body: value }
          : {
              ok: false,
              status: response.status,
              error: { message: value.message || value.error?.message || "Request failed", code: value.code || value.error?.code },
            };
      };
      if (!controller) return read();
      try {
        return await Promise.race([read(), /** @type {Promise<never>} */ (new Promise((_, reject) => {
          timer = setTimeout(() => {
            reject(Error("\u8bfb\u53d6\u672c\u7248\u5185\u5bb9\u8d85\u65f6\uff0c\u8bf7\u70b9\u51fb\u5237\u65b0\u91cd\u8bd5\u3002\u5df2\u4fdd\u5b58\u5185\u5bb9\u548c\u540e\u53f0\u4efb\u52a1\u4fdd\u7559"));
            controller.abort();
          }, WORKFLOW_READ_TIMEOUT_MS);
        }))]);
      } finally { clearTimeout(timer); }
    },
    downloadUrl(path) {
      if (!/^\/(?:api\/workbench\/)?downloads\/[a-f0-9]{64}$/.test(path))
        throw Error("Invalid download ticket");
      return path.startsWith("/api/") ? path : "/api/workbench" + path;
    },
  };
}
