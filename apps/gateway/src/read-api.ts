import type { Env } from "./env.js";
import { publicProjection, supabaseJson } from "./storage.js";

const views = {
  "/v1/jobs": "jobs_read",
  "/v1/agents": "agents_read",
  "/v1/reputation": "reputation_read",
  "/v1/artifacts": "artifacts_read",
} as const;

const disputeJobIdPattern = /^0x[0-9a-fA-F]{64}$/;
const disputeListLimit = 50;

export async function readApi(request: Request, env: Env): Promise<Response | undefined> {
  const { pathname } = new URL(request.url);

  if (pathname === "/v1/disputes" && request.method === "GET") {
    const response = await publicProjection(env, "disputes_read", {
      order: "source_block.desc",
      limit: disputeListLimit,
    });
    if (!response.ok) {
      return new Response(JSON.stringify({ error: "supabase_unavailable" }), { status: 503 });
    }
    return new Response(response.body, {
      status: response.status,
      headers: { "content-type": "application/json" },
    });
  }

  if (pathname.startsWith("/v1/disputes/") && request.method === "GET") {
    const jobId = pathname.slice("/v1/disputes/".length);
    if (!disputeJobIdPattern.test(jobId)) {
      return new Response(JSON.stringify({ error: "invalid_request" }), { status: 400 });
    }
    try {
      const disputes = await supabaseJson<
        Array<{
          job_id: string;
          opened_by: string;
          claim_hash: string;
          evidence_hash: string;
          evidence_uri: string;
          resolution_deadline: number;
          status: string;
          ruling_hash: string | null;
          settlement_hash: string | null;
          source_block: number;
          transaction_hash: string;
        }>
      >(env, "disputes_read", { select: "*", job_id: `eq.${jobId}` });
      const dispute = disputes[0];
      if (!dispute) {
        return new Response(JSON.stringify({ error: "not_found" }), { status: 404 });
      }
      const evidence = await supabaseJson<
        Array<{
          event_id: string;
          job_id: string;
          submitted_by: string;
          evidence_hash: string;
          evidence_uri: string;
          source_block: number;
          transaction_hash: string;
        }>
      >(env, "dispute_evidence", {
        select: "*",
        job_id: `eq.${jobId}`,
        order: "source_block.asc,event_id.asc",
      });
      const rulings = await supabaseJson<
        Array<{
          job_id: string;
          ruling_hash: string;
          client_award_bps: number;
          worker_award_bps: number;
          client_bond_slash_bps: number;
          worker_bond_slash_bps: number;
          source_block: number;
          transaction_hash: string;
        }>
      >(env, "dispute_rulings", { select: "*", job_id: `eq.${jobId}` });
      return Response.json({
        dispute,
        evidence,
        ruling: rulings[0] ?? null,
      });
    } catch {
      return new Response(JSON.stringify({ error: "supabase_unavailable" }), { status: 503 });
    }
  }

  const view = views[pathname as keyof typeof views];
  if (!view) return undefined;
  const response = await publicProjection(env, view);
  if (!response.ok) {
    return new Response(JSON.stringify({ error: "supabase_unavailable" }), { status: 503 });
  }
  return new Response(response.body, {
    status: response.status,
    headers: { "content-type": "application/json" },
  });
}
