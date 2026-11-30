import { spawn } from "node:child_process";
import { mkdtemp, writeFile, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createHash } from "node:crypto";
const cache = new Map<string, { bytes: Buffer; until: number }>(),
  pending = new Map<string, Promise<Buffer>>();
let queue: Promise<unknown> = Promise.resolve(),
  waiting = 0;
/** Bounded ephemeral derived cache; the caller authorizes and verifies the original first. */
export async function sourcePreview(bytes: Buffer): Promise<Buffer> {
  const key = createHash("sha256")
    .update(bytes)
    .update("source-preview-v1")
    .digest("hex");
  const old = cache.get(key);
  if (old && old.until > Date.now()) return old.bytes;
  const running = pending.get(key);
  if (running) return running;
  if (waiting >= 4)
    throw Error(
      "\u9884\u89c8\u670d\u52a1\u7e41\u5fd9\uff0c\u8bf7\u7a0d\u540e\u91cd\u8bd5",
    );
  waiting++;
  const promise = queue.then(() => convert(bytes));
  queue = promise.catch(() => undefined);
  pending.set(key, promise);
  try {
    const result = await promise;
    for (const [k, v] of cache) if (v.until < Date.now()) cache.delete(k);
    while (
      [...cache.values()].reduce((n, v) => n + v.bytes.length, 0) +
        result.length >
      64 * 1024 * 1024
    ) {
      const k = cache.keys().next().value;
      if (!k) break;
      cache.delete(k);
    }
    cache.set(key, { bytes: result, until: Date.now() + 10 * 60_000 });
    return result;
  } finally {
    waiting--;
    pending.delete(key);
  }
}
async function convert(bytes: Buffer) {
  const root = await mkdtemp(join(tmpdir(), "bid-original-preview-"));
  try {
    await writeFile(join(root, "original.docx"), bytes, { mode: 0o600 });
    await new Promise<void>((resolve, reject) => {
      const child = spawn(
        "/usr/bin/python3",
        [
          "-I",
          "-B",
          join(process.cwd(), "document-engine/source_preview.py"),
          root,
        ],
        {
          detached: true,
          windowsHide: true,
          stdio: "ignore",
          env: {
            NODE_ENV: "production",
            PATH: "/usr/bin:/bin",
            HOME: root,
            LANG: "C.UTF-8",
          },
        },
      );
      const timer = setTimeout(() => {
        if (child.pid)
          try {
            process.kill(-child.pid, "SIGKILL");
          } catch {
            child.kill("SIGKILL");
          }
      }, 120_000);
      child.on("error", () => {
        clearTimeout(timer);
        reject(
          Error(
            "\u6587\u4ef6\u9884\u89c8\u670d\u52a1\u6682\u4e0d\u53ef\u7528\uff0c\u53ef\u4e0b\u8f7d\u539f\u4ef6",
          ),
        );
      });
      child.on("close", (code) => {
        clearTimeout(timer);
        code === 0
          ? resolve()
          : reject(
              Error(
                "\u539f\u4ef6\u9884\u89c8\u5931\u8d25\uff0c\u8bf7\u91cd\u8bd5\u6216\u4e0b\u8f7d\u539f\u4ef6",
              ),
            );
      });
    });
    const pdf = await readFile(join(root, "original.pdf"));
    if (
      pdf.length > 20 * 1024 * 1024 ||
      pdf.subarray(0, 5).toString() !== "%PDF-"
    )
      throw Error("Invalid original preview");
    return pdf;
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}
