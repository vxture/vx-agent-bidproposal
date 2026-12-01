/** Isolated synthetic ports for tests and local acceptance; never imported by a product route. */
import { BidRuntime } from "../app/workbench-server/service";
import { runtimeContract } from "../app/workbench-server/contract";
import { EMPTY_ENTITLEMENT } from "../app/entitlement/types";
import type {
  WorkbenchAccess,
  Principal,
} from "../app/workbench-server/identity";
export const tenderPrincipal: Principal = {
  sub: "w2-review",
  sessionId: "local-w2-session",
  orgId: "local-w2-org",
  workspaceId: "local-w2-space",
  displayName: "Local reviewer",
};
export const tenderAccess: WorkbenchAccess = {
  principal: tenderPrincipal,
  caller: {
    sub: tenderPrincipal.sub,
    orgId: tenderPrincipal.orgId,
    workspaceId: tenderPrincipal.workspaceId,
    mint: { subjectToken: "local-synthetic" },
  },
  entitlement: {
    ...EMPTY_ENTITLEMENT,
    product: "bidproposal",
    workspace_id: tenderPrincipal.workspaceId,
    tier: "starter",
    status: "active",
    limits: {},
    quota_pools: [],
  },
};
export function syntheticRuntime(
  root: string,
  {
    conflict = false,
    flags = [] as string[],
    manuscript = false,
    gateway = undefined as
      | ConstructorParameters<typeof BidRuntime>[0]["gateway"]
      | undefined,
    reader = undefined as
      | ConstructorParameters<typeof BidRuntime>[0]["reader"]
      | undefined,
    layout = undefined as
      | ConstructorParameters<typeof BidRuntime>[0]["layout"]
      | undefined,
    transform = undefined as undefined | ((request: any, result: any) => Promise<any> | any),
    contract = runtimeContract(),
  } = {},
) {
  return new BidRuntime({
    root,
    masterHex: "ac".repeat(32),
    principal: tenderPrincipal,
    contract,
    layoutCacheVersion: "de".repeat(32),
    storageAccess: async () => tenderAccess.entitlement,
    reportStorage: async (observation) => ({ ...observation, applied: true }),
    reader: reader || (async (bytes, _format, start, unit) => {
      start({ engine: { name: "synthetic-reader-v1" }, total: 1 });
      unit({
        index: 0,
        text: bytes.toString("utf8"),
        markdown: bytes.toString("utf8"),
        location: { page: 1 },
        tables: [],
        images: [],
        flags,
      });
    }),
    layout:
      layout ||
      (async () => {
        throw Error(
          "This isolated acceptance runtime does not render documents",
        );
      }),
    gateway: gateway || syntheticGateway({ conflict, manuscript, transform }),
  });
}

/** Deterministic model fixture, also served over the actual Atlas SSE wire in Q3. */
export function syntheticGateway({ conflict = false, manuscript = false, transform = undefined as undefined | ((request: any, result: any) => Promise<any> | any) } = {}) {
  return {
      turn: async (request: any) => {
        if (request.capability.startsWith("verify:"))
          return transform ? transform(request, { kind: "verdict", passed: true }) : { kind: "verdict", passed: true };
        const context = request.context.find(
          (item: any) => item.origin.kind === "connector",
        );
        const input = JSON.parse((context?.content as { text: string }).text);
        let result;
        if (manuscript && input.chapterId && input.chapter) {
          const markdown =
            "## " +
            (input.section?.title || input.chapter.title) +
            "\n\n" +
            "Proposed implementation: monitor for 24 hours, assign an on-call role, record checks and verify the result against the tender. " +
            (input.instruction
              ? "The revised response addresses the recorded review finding."
              : "");
          result =
            input.draftRevision !== undefined
              ? {
                  requestId: input.requestId,
                  chapterId: input.chapterId,
                  draftRevision: input.draftRevision,
                  requirementsRevision: input.requirementsRevision,
                  planRevision: input.planRevision,
                  summary: "Current manuscript checked against pinned evidence",
                  evidenceDigest: input.enterpriseAudit.digest,
                  coverage: input.requirements.map((r: { id: string }) => ({
                    requirementId: r.id,
                    status: "covered",
                    quote: "24 hours",
                  })),
                  findings: input.chapter.markdown.includes("NEEDS_REVISION")
                    ? [
                        {
                          severity: "warning",
                          category: "quality",
                          title: "Clarify the implementation",
                          detail:
                            "The current text lacks an actionable verification step",
                          quote: "NEEDS_REVISION",
                          requirementIds: input.requirements.map(
                            (r: { id: string }) => r.id,
                          ),
                          suggestion: "Add a measurable verification step",
                          evidenceIds: [],
                          relatedChapterIds: [],
                        },
                      ]
                    : [],
                }
              : {
                  requestId: input.requestId,
                  chapterId: input.chapterId,
                  planRevision: input.planRevision,
                  requirementsRevision: input.requirementsRevision,
                  markdown,
                  summary: "Bounded section completed",
                  materialGaps: [],
                  coveredRequirementIds: input.chapter.requirementIds,
                  evidenceDigest: input.enterpriseEvidence.digest,
                  usedEvidence: [],
                };
        } else if (input.requirements && input.configuration)
          result = {
            requirementsRevision: input.requirementsRevision,
            summary: "Source-based outline with allocated section budgets",
            chapters: input.requirements.map(
              (r: { id: string; text: string }, i: number) => ({
                ...(input.existingChapters?.find(
                  (c: { requirementIds: string[] }) =>
                    c.requirementIds.length === 1 &&
                    c.requirementIds[0] === r.id,
                )?.id
                  ? {
                      id: input.existingChapters.find(
                        (c: { requirementIds: string[] }) =>
                          c.requirementIds[0] === r.id,
                      ).id,
                    }
                  : {}),
                title: /[\u4e00-\u9fff]/.test(r.text)
                  ? r.text.slice(0, 40)
                  : "Response " + (i + 1),
                purpose: r.text,
                requirementIds: [r.id],
              }),
            ),
          };
        if (manuscript && input.runId && input.requirements && input.facts)
          result = { runId: input.runId, inputDigest: input.inputDigest, batchId: input.batchId, recommendations: input.requirements.map((r: { id: string }) => ({ requirementId: r.id, status: "not_required", factIds: [], reason: "Proposed method; no enterprise qualification claim is requested" })) };
        else if (input.runId && input.segments)
          result = {
            runId: input.runId,
            readingId: input.readingId,
            sourceHash: input.sourceHash,
            batchId: input.batchId,
            processedSegmentIds: input.segments.map(
              (s: { id: string }) => s.id,
            ),
            requirements: input.segments
              .filter((s: { text?: string }) => s.text?.trim())
              .map((s: { id: string; text: string }) => ({
                segmentId: s.id,
                category: "technical",
                text: s.text,
                quote: s.text,
                attributes: [],
              })),
            issues: [],
          };
        else if (input.reviewId)
          result = {
            reviewId: input.reviewId,
            analysisRunId: input.analysisRunId,
            readingId: input.readingId,
            sourceHash: input.sourceHash,
            batchId: input.batchId,
            reviews: input.candidates.map((c: { id: string }) => ({
              id: c.id,
              support: "supported",
              scope: "shared",
              reason: "Explicit requirement in the pinned source",
              conflicts: [],
            })),
          };
        else if (input.requestId && input.items)
          result = {
            requestId: input.requestId,
            digest: input.digest,
            batchId: input.batchId,
            processedIds: input.items.map((i: { id: string }) => i.id),
            relations:
              conflict && input.items.length > 1
                ? [
                    {
                      from: input.items[1].id,
                      to: input.items[0].id,
                      kind: "conflicts",
                      quote: input.items[1].quote,
                      reason: "Different service duration for the same scope",
                      explicit: false,
                    },
                  ]
                : [],
          };
        else if (/^source-exception-v[12]$/.test(input.policy)) result={inputDigest:input.inputDigest,decisions:input.issues.map((issue:{id:string})=>({
          id:issue.id,action:'human',kind:'missing_material',scope:'uncertain',reason:'Synthetic review retains the source question for actual evidence',references:[]
        }))};
        else if (!result) throw Error("Unexpected synthetic task input");
        const output = { kind: "content", content: JSON.stringify(result) } as const;
        return transform ? transform(request, output) : output;
      },
    };
}
