// Server-side proxy for the Unforgettable Times marketplace admin API.
// The marketplace key (UFT_MARKETPLACE_API_KEY) stays here; callers must be signed in as owner/admin.
import { createClient } from "npm:@supabase/supabase-js@2";

const UFT_API_BASE = "https://pxylmrmwqmxotqffejbe.supabase.co/functions/v1";
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
// Only these existing marketplace endpoints may be called, with these methods.
const ALLOWED: Record<string, "GET" | "POST"> = {
  "ut-get-platform-metrics": "GET",
  "ut-get-vendor-summary": "GET",
  "ut-get-ambassador-leaderboard": "GET",
  "ut-get-payout-requests": "GET",
  "ut-update-payout-status": "POST",
  "ut-get-verification-queue": "GET",
  "ut-update-vendor-verification": "POST",
  "ut-get-vendors-list": "GET",
  "ut-update-vendor-status": "POST",
  "ut-get-transport-referrals": "GET",
};
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  if (req.method !== "POST") return json(405, { error: "POST only" });

  const auth = req.headers.get("Authorization") ?? "";
  if (!auth.startsWith("Bearer ")) return json(401, { error: "Sign in required" });
  const userClient = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: { Authorization: auth } },
  });
  const { data: u, error: uErr } = await userClient.auth.getUser();
  if (uErr || !u.user) { console.warn("uft-admin-proxy auth failed", uErr?.message); return json(401, { error: "Sign in required" }); }
  const { data: isAdmin, error: rErr } = await userClient.rpc("ut_is_admin", { _uid: u.user.id });
  if (rErr || isAdmin !== true) return json(403, { error: "Owner or admin only" });

  let payload: { endpoint?: string; query?: Record<string, string>; body?: unknown };
  try { payload = await req.json(); } catch { return json(400, { error: "Invalid JSON" }); }
  const endpoint = payload.endpoint ?? "";
  const method = ALLOWED[endpoint];
  if (!method) return json(400, { error: "Endpoint not allowed" });

  const key = Deno.env.get("UFT_MARKETPLACE_API_KEY");
  if (!key) return json(503, { error: "Marketplace connection not configured" });

  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(payload.query ?? {})) if (v != null && v !== "") qs.set(k, String(v));
  const url = `${UFT_API_BASE}/${endpoint}${qs.size ? `?${qs}` : ""}`;
  const upstream = await fetch(url, {
    method,
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
    body: method === "POST" ? JSON.stringify(payload.body ?? {}) : undefined,
  });
  const text = await upstream.text();
  if (!upstream.ok) console.warn("uft-admin-proxy upstream", endpoint, upstream.status);
  if (upstream.status === 401 || upstream.status === 403) {
    return json(502, { error: "Marketplace rejected the stored connection key", upstream_status: upstream.status });
  }
  return new Response(text, { status: upstream.status, headers: { ...cors, "Content-Type": "application/json" } });
});
