// Inspection-only browser worker (read-only lane). GET/HEAD on owner-approved public pages only,
// every hop checked by the shared policy; result signed with BROWSER_WORKER_SIGNING_KEY, verified,
// then a status + hashes-only payload goes to the existing Make.com scenario 7268960 (webhook 3133304).
// Callers: owner/admin JWT or the service role. No forms, logins, checkout, downloads or writes.
import { createClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { checkRequest, createResultVerifier, makeStatusPayload, sha256Hex, signResult } from "./policy.ts";

const APPROVED_PAGES = ["https://gasmask-os-nexus.lovable.app/", "https://unforgettabletimes.com/"];
const POLICY = { approvedOrigins: APPROVED_PAGES.map((u) => new URL(u).origin), maxRedirects: 3 };
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

async function authorized(auth: string): Promise<boolean> {
  if (!auth.startsWith("Bearer ")) return false;
  const svc = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (svc && auth.slice(7) === svc) return true;
  const c = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: auth } } });
  const { data: u } = await c.auth.getUser();
  if (!u?.user) return false;
  const { data } = await c.rpc("ut_is_admin", { _uid: u.user.id });
  return data === true;
}

async function inspect(start: string) {
  const blocked: string[] = [];
  let url = start;
  const chain: string[] = [];
  for (let hop = 0; hop <= POLICY.maxRedirects; hop++) {
    const v = checkRequest({ method: "GET", url }, POLICY);
    if (!v.allowed) { blocked.push(v.reason); return { url: start, status: 0, blocked, chain }; }
    chain.push(url);
    const t0 = Date.now();
    const r = await fetch(url, { method: "GET", redirect: "manual", headers: { "User-Agent": "DynastyOS-ReadOnlyWorker/1" } });
    const ms = Date.now() - t0;
    if (r.status >= 300 && r.status < 400 && r.headers.get("location")) {
      await r.body?.cancel(); url = new URL(r.headers.get("location")!, url).toString(); continue;
    }
    const text = (await r.text()).slice(0, 2_000_000);
    return { url: start, status: r.status, ms, bytes: text.length, title: (text.match(/<title[^>]*>([^<]{0,200})/i)?.[1] ?? "").trim(),
      body_sha256: await sha256Hex(text), blocked, chain };
  }
  blocked.push("TOO_MANY_REDIRECTS");
  return { url: start, status: 0, blocked, chain };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json(405, { error: "POST only" });
  if (!(await authorized(req.headers.get("Authorization") ?? ""))) return json(401, { error: "Owner or admin only" });
  if ((Deno.env.get("BROWSER_WORKER_DISABLED") ?? "").toLowerCase() === "true") return json(503, { error: "Worker disabled by owner switch" });
  const key = Deno.env.get("BROWSER_WORKER_SIGNING_KEY");
  const hook = Deno.env.get("MAKE_BROWSER_RESULTS_WEBHOOK_URL");
  if (!key || !hook) return json(503, { error: "Worker not configured" });
  if (!/^https:\/\/hook\.[a-z0-9]+\.make\.com\//.test(hook)) return json(503, { error: "Results address is not a Make.com webhook" });

  const task_id = crypto.randomUUID();
  const pages = [];
  for (const p of APPROVED_PAGES) { try { pages.push(await inspect(p)); } catch (e) { pages.push({ url: p, status: 0, blocked: [], error: String(e).slice(0, 200) }); } }
  const now = Date.now();
  const signed = await signResult({ task_id, kind: "uptime", pages }, "edge-readonly-1", key, now, crypto.randomUUID());
  const verify = createResultVerifier(key);
  const v1 = await verify(signed, Date.now());
  const replay = await verify(signed, Date.now());
  const tampered = await createResultVerifier(key)({ ...signed, body: signed.body.replace("uptime", "visual") }, Date.now());
  if (!v1.ok) return json(500, { error: "Signature self-check failed" });

  const ok = pages.every((p) => p.status >= 200 && p.status < 400);
  const payload = makeStatusPayload({ task_id, kind: "uptime", status: ok ? "completed" : "failed", attempt: 1,
    evidence_sha256: pages.map((p) => (p as { body_sha256?: string }).body_sha256 ?? "").filter(Boolean),
    blocked_reasons: pages.flatMap((p) => p.blocked), result_sha256: await sha256Hex(signed.body) });
  const mk = await fetch(hook, { method: "POST", headers: { "Content-Type": "application/json", "X-Worker-Signature": signed.signature },
    body: JSON.stringify({ ...payload, worker_id: signed.worker_id, nonce: signed.nonce, issued_at: signed.issued_at, signature: signed.signature }) });
  const makeStatus = mk.status; await mk.body?.cancel();
  console.log("browser-worker-readonly", task_id, ok ? "completed" : "failed", "make", makeStatus);
  return json(200, { task_id, status: payload.status, pages: pages.map(({ url, status, ms, title, blocked }: any) => ({ url, status, ms, title, blocked })),
    signature_check: { verified: v1.ok, replay_rejected: !replay.ok && replay.reason, tamper_rejected: !tampered.ok && tampered.reason },
    make_status: makeStatus, result_sha256: payload.result_sha256 });
});
