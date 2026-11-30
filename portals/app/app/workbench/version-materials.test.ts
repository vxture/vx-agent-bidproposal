import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import {
  EMPTY_PROPOSAL,
  firstVersion,
} from "@bidproposal/shared/proposal-configuration";
import {
  syntheticRuntime,
  tenderAccess,
  tenderPrincipal,
} from "../../test-support/tender-runtime";
import { dispatch } from "../workbench-server/dispatch";
import { versionReferences } from "./version-material-data";

test("version references separate external originals from internal files and retain the selected library bytes after a newer upload", async () => {
  const root = mkdtempSync(join(tmpdir(), "version-materials-")),
    service = syntheticRuntime(root);
  const call = (path: string[], method = "GET", body?: unknown) =>
    service.run(tenderAccess, () =>
      dispatch(
        service,
        tenderAccess,
        path,
        new Request("http://local.test/api/workbench/" + path.join("/"), {
          method,
          ...(body
            ? {
                headers: { "content-type": "application/json" },
                body: JSON.stringify(body),
              }
            : {}),
        }),
      ),
    );
  try {
    const create = await call(["projects"], "POST", {
      requestId: randomUUID(),
      project: {
        ...EMPTY_PROPOSAL,
        name: "Material entry regression",
        ownerId: tenderPrincipal.sub,
      },
      version: firstVersion(tenderPrincipal.sub),
      inputs: {
        files: [
          {
            name: "Tender.md",
            role: "tender",
            base64: Buffer.from("# Main tender").toString("base64"),
          },
        ],
        selections: [],
      },
    });
    assert.equal(create.status, 201);
    const { selectedId: pid } = await create.json();
    const internal = await (
      await call(["projects", pid, "files"], "POST", {
        name: "Internal.md",
        base64: Buffer.from("# Internal reference").toString("base64"),
      })
    ).json();
    const library = await (
      await call(["library"], "POST", {
        name: "Library.md",
        category: "reference",
        base64: Buffer.from("# Pinned v1").toString("base64"),
      })
    ).json();
    for (
      let attempt = 0;
      attempt < 100 &&
      service.library.get(service.scope(), library.id)?.versions[0]?.reading
        ?.state !== "completed";
      attempt++
    )
      await new Promise((resolve) => setTimeout(resolve, 10));
    assert.equal(
      (
        await call(["projects", pid, "library-selection"], "POST", {
          id: library.id,
          version: 1,
          revision: 0,
        })
      ).status,
      200,
    );
    const latest = await (await call(["library", library.id])).json();
    assert.equal(
      (
        await call(["library"], "POST", {
          id: library.id,
          name: "Library-v2.md",
          category: library.category,
          expectedVersion: 1,
          revision: latest.revision,
          base64: Buffer.from("# New v2").toString("base64"),
        })
      ).status,
      201,
    );
    const [sources, config, files, pins] = await Promise.all(
      ["sources", "version-configuration", "files", "library-selection"].map(
        async (endpoint) => (await call(["projects", pid, endpoint])).json(),
      ),
    );
    const rows = versionReferences(pid, sources, config, files, pins);
    assert.equal(rows.length, 2);
    assert.equal(rows[0]?.name, "Internal.md");
    assert.match(rows[0]!.url, new RegExp("/files/" + internal.id + "$"));
    assert.equal(rows[1]?.name, library.name);
    assert.equal(rows[1]?.version, 1);
    assert.equal(rows[1]?.libraryId, library.id);
    assert.equal(
      await (
        await call(["library", library.id, "versions", "1", "file"])
      ).text(),
      "# Pinned v1",
    );
    assert.equal(
      rows.some((row) => row.name === "Tender.md"),
      false,
    );
    assert.equal(
      files.items.length,
      3,
      "both evidence and pinned copies exist underneath; neither is duplicated as an internal reference",
    );
    assert.equal(
      service.jobs.list(pid, "bidproposal").length,
      0,
      "browsing starts no AI task",
    );
  } finally {
    service.close();
    rmSync(root, { recursive: true, force: true });
  }
});
