/** Same-document authenticated adapter. No browser-window or renderer protocol. */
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
      const response = await fetcher("/api/workbench/projects/" + versionId + path, {
        method,
        credentials: "same-origin",
        cache: "no-store",
        redirect: "error",
        headers: body === undefined ? {} : { "content-type": "application/json" },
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
    },
    downloadUrl(path) {
      if (!/^\/(?:api\/workbench\/)?downloads\/[a-f0-9]{64}$/.test(path))
        throw Error("Invalid download ticket");
      return path.startsWith("/api/") ? path : "/api/workbench" + path;
    },
  };
}
