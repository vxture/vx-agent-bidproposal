import { spawn, type ChildProcess } from "node:child_process";
import { createServer } from "node:net";
import { mkdtempSync, mkdirSync, createWriteStream, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve, join } from "node:path";
import { randomBytes } from "node:crypto";
import { upstream } from "./upstream";
import { localResp } from "./resp";

export async function browserApp() {
  if (process.env.CI && !process.env.Q3_REDIS_URL) throw Error("Q3 CI requires an isolated real Redis");
  if (process.env.DEPLOY_STAGE && process.env.DEPLOY_STAGE !== "dev") throw Error("Q3 refuses deployed stages");
  if (process.env.Q3_REDIS_URL && !["127.0.0.1", "localhost"].includes(new URL(process.env.Q3_REDIS_URL).hostname)) throw Error("Q3 Redis must be loopback");
  const data = mkdtempSync(join(tmpdir(), "bid-q3-")), out = resolve("test-results/q3"); mkdirSync(out, { recursive: true });
  const fixture = await upstream(), redis = process.env.Q3_REDIS_URL ? null : await localResp();
  const reservation = createServer(); await new Promise<void>(done => reservation.listen(0, "127.0.0.1", done));
  const port = (reservation.address() as any).port; await new Promise<void>(done => reservation.close(() => done()));
  const origin = "http://127.0.0.1:" + port; fixture.app(origin);
  const log = createWriteStream(join(out, "next.log")); let child: ChildProcess | undefined;
  const env: NodeJS.ProcessEnv = { ...process.env, NODE_ENV: process.env.CI ? "production" : "development", DEPLOY_STAGE: "dev", NEXT_TELEMETRY_DISABLED: "1",
    OIDC_RP_ENABLED: "on", OIDC_ISSUER: fixture.origin, OIDC_CLIENT_ID: "bidproposal", OIDC_CLIENT_SECRET: fixture.secret,
    OIDC_REDIRECT_URI: origin + "/auth/callback", NEXT_PUBLIC_APP_URL: origin, RP_SESSION_COOKIE_NAME: "q3_rp_session",
    PLATFORM_API_URL: fixture.origin, ATLAS_API_URL: fixture.origin, ATLAS_ENDPOINT_CODE: "chat/default",
    REDIS_URL: process.env.Q3_REDIS_URL || redis!.url, BID_RUNTIME_DATA_DIR: data, BID_RUNTIME_MASTER_KEY: randomBytes(32).toString("hex"),
    ...(process.env.Q3_READER_PYTHON ? { BID_READER_PYTHON: process.env.Q3_READER_PYTHON } : {}),
  };
  async function start() {
    child = spawn(process.execPath, [resolve("node_modules/next/dist/bin/next"), process.env.CI ? "start" : "dev", "--hostname", "127.0.0.1", "--port", String(port)], { cwd: process.cwd(), env, detached: process.platform !== "win32", windowsHide: true, stdio: ["ignore", "pipe", "pipe"] });
    child.stdout!.pipe(log, { end: false }); child.stderr!.pipe(log, { end: false });
    for (let n = 0; n < 150; n++) {
      if (child.exitCode !== null) throw Error("Q3 Next app exited; inspect next.log");
      try { const response = await fetch(origin + "/api/status", { signal: AbortSignal.timeout(2000) }); if (response.ok) return; } catch {}
      await new Promise(r => setTimeout(r, 500));
    }
    throw Error("Q3 Next app did not become ready");
  }
  async function stop() {
    if (!child || child.exitCode !== null) return;
    const ended = new Promise<void>(done => child!.once("exit", () => done()));
    if (process.platform === "win32") await new Promise<void>(done => { spawn("C:\\Windows\\System32\\taskkill.exe", ["/pid", String(child!.pid), "/t", "/f"], { windowsHide: true, stdio: "ignore" }).once("exit", () => done()); });
    else process.kill(-child.pid!, "SIGKILL"); // Kill Next CLI AND its server worker, not only the launcher.
    await ended;
  }
  try { await start(); } catch (error) { await stop(); await fixture.close(); await redis?.close(); log.end(); rmSync(data, { recursive: true, force: true }); throw error; }
  return { origin, out, fixture, realWriter: process.platform === "linux", redis: redis ? "synthetic-RESP-local-only" : "real-Redis",
    restart: async () => { await stop(); await start(); },
    close: async () => { await stop(); await fixture.close(); await redis?.close(); log.end(); rmSync(data, { recursive: true, force: true }); } };
}
