/** Loopback-only signed identity, platform and streaming model fixtures. No real account/model. */
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { createHash, randomUUID, randomBytes } from "node:crypto";
import { generateKeyPair, exportJWK, SignJWT, jwtVerify } from "jose";
import { syntheticGateway } from "../tender-runtime";
import { productionText } from "../production-scenario";
import { atlasFixtureSse, atlasRequestInput } from "../atlas-sse";

export const browserIdentity = { sub: "usr_q3_isolated", org: "00000000-0000-4000-8000-000000000031", workspace: "00000000-0000-4000-8000-000000000032" };
export async function upstream() {
  assert.ok(!process.env.DEPLOY_STAGE || process.env.DEPLOY_STAGE === "dev", "Fixtures refuse deployed stages");
  const { privateKey, publicKey } = await generateKeyPair("RS256"), jwk = { ...await exportJWK(publicKey), kid: "q3-ephemeral", alg: "RS256", use: "sig" };
  const secret = randomBytes(32).toString("hex"), codes = new Map<string, URLSearchParams>();
  const metrics = { logins: 0, pkce: 0, exchanges: 0, entitlements: 0, assignments: 0, gauge: 0, errors: [] as string[], calls: [] as Array<{ taskId: string; inputHash: string; kind: string }> };
  let origin = "", appOrigin = "", held = false, failNext = false;
  const model = syntheticGateway({ manuscript: true, transform: productionText });
  const sign = (aud: string, claims: Record<string, any>) => new SignJWT(claims).setProtectedHeader({ alg: "RS256", kid: jwk.kid }).setIssuer(origin).setAudience(aud).setIssuedAt().setExpirationTime("2h").sign(privateKey);
  const verify = async (token: string, aud: string) => (await jwtVerify(token, publicKey, { issuer: origin, audience: aud, algorithms: ["RS256"] })).payload;
  const server = createServer(async (req, res) => {
    req.on("error", () => {}); res.on("error", () => {});
    const json = (body: any, status = 200) => { res.writeHead(status, { "content-type": "application/json" }); res.end(JSON.stringify(body)); };
    try {
      const url = new URL(req.url!, origin);
      if (url.pathname === "/oidc/jwks") return json({ keys: [jwk] });
      if (url.pathname === "/oidc/authorize") {
        const args = url.searchParams;
        assert.equal(args.get("client_id"), "bidproposal"); assert.equal(args.get("redirect_uri"), appOrigin + "/auth/callback");
        assert.equal(args.get("code_challenge_method"), "S256"); assert.ok(args.get("nonce")); assert.ok(args.get("state"));
        const code = randomUUID(); codes.set(code, args); metrics.logins++;
        const redirect = new URL(args.get("redirect_uri")!); redirect.searchParams.set("code", code); redirect.searchParams.set("state", args.get("state")!);
        res.writeHead(302, { location: redirect.href }); return res.end();
      }
      let raw = ""; for await (const chunk of req) { raw += chunk; assert.ok(raw.length < 3_000_000); }
      if (url.pathname === "/oidc/token") {
        const form = new URLSearchParams(raw), grant = form.get("grant_type");
        if (grant === "authorization_code") {
          assert.equal(req.headers.authorization, "Basic " + Buffer.from("bidproposal:" + secret).toString("base64"));
          const args = codes.get(form.get("code")!); assert.ok(args); codes.delete(form.get("code")!);
          assert.equal(createHash("sha256").update(form.get("code_verifier")!).digest("base64url"), args.get("code_challenge")); metrics.pkce++;
          const claims = { sub: browserIdentity.sub, active_org: browserIdentity.org, active_workspace: browserIdentity.workspace, active_org_name: "Q3 isolated team", active_workspace_name: "Q3 acceptance", roles: ["workspace:owner"], account_status: "active" };
          return json({ token_type: "Bearer", expires_in: 7200, access_token: await sign("bidproposal", claims), id_token: await sign("bidproposal", { sub: claims.sub, sid: "q3-local", nonce: args.get("nonce"), name: "Q3 Reviewer" }) });
        }
        assert.equal(grant, "urn:ietf:params:oauth:grant-type:token-exchange");
        assert.equal(form.get("client_id"), "bidproposal"); assert.equal(form.get("client_secret"), secret);
        const subject = form.get("subject_token") ? await verify(form.get("subject_token")!, "bidproposal") : null;
        if (subject) assert.equal(subject.sub, browserIdentity.sub); else assert.equal(form.get("workspace_id"), browserIdentity.workspace);
        metrics.exchanges++;
        return json({ token_type: "Bearer", expires_in: 7200, access_token: await sign(form.get("audience")!, { ...(subject ? { sub: subject.sub } : {}), workspace_id: browserIdentity.workspace, org_id: browserIdentity.org, tenant_id: browserIdentity.org, scope: "tool:atlas", mode: subject ? "obo" : "service", act: { sub: "bidproposal" } }) });
      }
      const bearer = (req.headers.authorization || "").replace(/^Bearer /, "");
      if (url.pathname === "/oidc/userinfo") { await verify(bearer, "bidproposal"); return json({ sub: browserIdentity.sub, name: "Q3 Reviewer" }); }
      const claims = await verify(bearer, url.pathname === "/v1/chat" ? "atlas" : "vxture");
      assert.equal(claims.workspace_id, browserIdentity.workspace);
      if (url.pathname === "/platform/entitlements") { metrics.entitlements++; return json({ workspace_id: browserIdentity.workspace, product: "bidproposal", tier: "starter", bundled: false, status: "active", limits: {}, quota_pools: [] }); }
      if (url.pathname === "/platform/product-access") { metrics.assignments++; return json({ product: "bidproposal", subject: claims.sub, workspace_id: browserIdentity.workspace, org_id: browserIdentity.org, allowed: true }); }
      if (url.pathname === "/usage/gauge") { metrics.gauge++; return json({ ...JSON.parse(raw), applied: true }); }
      assert.equal(url.pathname, "/v1/chat");
      const body = JSON.parse(raw), input = atlasRequestInput(body), review = body.tools?.some((t: any) => t.name === "report_verdict");
      const capability = review ? "verify:fixture" : (body.messages[0].content.match(/ ([a-z_]+) /)?.[1] || "requirement_analysis");
      metrics.calls.push({ taskId: body.taskId, inputHash: createHash("sha256").update(JSON.stringify(input)).digest("hex"), kind: review ? "independent-review" : capability });
      if (failNext) { failNext = false; return json({ error: { code: "MODEL_UNAVAILABLE", message: "Isolated injected outage", retryable: true, requestId: body.requestId } }, 503); }
      res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-store" });
      res.write('data: {"type":"reasoning","delta":"Synthetic fixture is processing pinned source evidence."}\n\n');
      while (held && !res.destroyed) { await new Promise(r => setTimeout(r, 250)); res.write(": fixture waiting\n\n"); }
      if (res.destroyed) return;
      const result = await model.turn({ capability, context: [{ origin: { kind: "connector" }, content: { text: JSON.stringify(input) } }] });
      res.end(atlasFixtureSse({ modelCode: "q3-synthetic", finishReason: review ? "tool_calls" : "stop", usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 }, message: review ? { content: "", toolCalls: [{ id: randomUUID(), name: "report_verdict", arguments: { passed: true, reason: "Synthetic structural verdict only" } }] } : { content: (result as any).content } }));
    } catch (error) { metrics.errors.push(req.url!.split("?")[0] + ":" + (error as Error).name); if (!res.headersSent) json({ error: "Isolated fixture request rejected" }, 400); else res.destroy(); }
  });
  await new Promise<void>(done => server.listen(0, "127.0.0.1", done)); origin = "http://127.0.0.1:" + (server.address() as any).port;
  return { origin, secret, metrics, app: (value: string) => { assert.equal(new URL(value).hostname, "127.0.0.1"); appOrigin = value; }, hold: (value: boolean) => { held = value; }, fail: () => { failNext = true; }, close: async () => { held = false; server.closeAllConnections(); await new Promise<void>(done => server.close(() => done())); } };
}
