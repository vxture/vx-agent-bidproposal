/**
 * @package @bidproposal/app
 * @layer Application
 * @category Tests
 * @author AI-Generated
 * @date 2026-11-25
 */
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync, existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { createRequire } from "node:module";

test("Web asset build ships the matching PDF worker and reader, without the retired DOM page", () => {
  execFileSync(process.execPath, ["workbench/build.mjs"], {
    cwd: process.cwd(),
    stdio: "pipe",
  });
  assert.equal(existsSync(resolve("public/workbench/index.html")), false);
  const require = createRequire(resolve("package.json"));
  const sharedRequire = createRequire(require.resolve("@bidproposal/shared/presentation"));
  assert.deepEqual(
    readFileSync("public/document/pdf.worker.min.mjs"),
    readFileSync(sharedRequire.resolve("pdfjs-dist/build/pdf.worker.min.mjs")),
  );
  for (const resource of ["document-reader.py", "requirements.lock"]) {
    const installed = require.resolve("@vxture/ruyin-node-runtime/" + resource);
    const output = join(
      "document-engine",
      resource === "document-reader.py" ? "reader.py" : resource,
    );
    assert.deepEqual(readFileSync(output), readFileSync(installed));
  }
});
