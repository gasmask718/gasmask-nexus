import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { z } from "npm:zod@3";

const BodySchema = z.object({
  language: z.enum(["spanish", "english"]).optional().default("spanish"),
  max_per_va: z.number().int().min(1).max(100).optional().default(20),
});

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") {
    return new Response(JSON.stringify({ error: "Method not allowed" }), {
      status: 405,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  try {
    const parsed = BodySchema.safeParse(await req.json().catch(() => ({})));
    if (!parsed.success) {
      return new Response(JSON.stringify({ error: parsed.error.flatten() }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    const { language, max_per_va } = parsed.data;
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabase = createClient(
      supabaseUrl,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    );

    const authorization = req.headers.get("Authorization");
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? Deno.env.get("SUPABASE_PUBLISHABLE_KEY");
    if (!authorization || !anonKey) {
      return new Response(JSON.stringify({ error: "Authorization required" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    const userClient = createClient(supabaseUrl, anonKey, { global: { headers: { Authorization: authorization } } });
    const { data: { user }, error: userError } = await userClient.auth.getUser();
    if (userError || !user) {
      return new Response(JSON.stringify({ error: "Invalid or expired sign-in" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    const { data: adminRoles, error: adminError } = await supabase
      .from("user_roles").select("role").eq("user_id", user.id).in("role", ["owner", "admin"]);
    if (adminError) throw adminError;
    if (!adminRoles?.length) {
      return new Response(JSON.stringify({ error: "Brandaro owner or admin access required" }), {
        status: 403,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const errors: { lead_id?: string; stage: string; error: string }[] = [];

    const now = new Date().toISOString();
    const { error: unlockError } = await supabase
      .from("brandaro_leads_master")
      .update({ assigned_va_id: null, assigned_locked_until: null, lock_assigned_by: null })
      .lt("assigned_locked_until", now)
      .not("assigned_locked_until", "is", null)
      .in("status", ["new"]);
    if (unlockError) throw unlockError;

    let candidateQuery = supabase
      .from("brandaro_leads_master")
      .select("id, language, region, intent_score, priority_tier")
      .is("assigned_va_id", null)
      .eq("callable", true)
      .order("intent_score", { ascending: false })
      .limit(200);
    candidateQuery = language === "spanish"
      ? candidateQuery.in("language", ["spanish", "spanish_probable"])
      : candidateQuery.eq("language", "english");

    const { data: unassigned, error: leadsErr } = await candidateQuery;
    if (leadsErr) throw leadsErr;
    if (!unassigned || unassigned.length === 0) {
      return new Response(
        JSON.stringify({ message: "No reviewed, callable, unassigned leads", distributed: 0, by_tier: { hot: 0, warm: 0, cold: 0 }, errors }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    const { data: teamMembers, error: teamErr } = await supabase
      .from("brandaro_team_hierarchy")
      .select("va_id, manager_id")
      .eq("status", "active");
    if (teamErr) throw teamErr;
    const vaIds = (teamMembers || []).map((t: any) => t.va_id);
    if (vaIds.length === 0) {
      return new Response(
        JSON.stringify({ message: "No VAs available", distributed: 0, errors }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    const { data: currentLoads, error: loadError } = await supabase
      .from("brandaro_leads_master")
      .select("assigned_va_id")
      .in("assigned_va_id", vaIds)
      .in("status", ["new", "contacted", "interested", "ai_warmed", "hot_lead"]);
    if (loadError) throw loadError;

    const loadMap: Record<string, number> = {};
    vaIds.forEach((id: string) => (loadMap[id] = 0));
    (currentLoads || []).forEach((l: any) => {
      if (l.assigned_va_id) loadMap[l.assigned_va_id] = (loadMap[l.assigned_va_id] || 0) + 1;
    });

    const { data: perfData, error: perfError } = await supabase
      .from("brandaro_va_performance")
      .select("va_id, total_closes, total_calls")
      .in("va_id", vaIds);
    if (perfError) throw perfError;
    const perfMap: Record<string, number> = {};
    (perfData || []).forEach((p: any) => {
      perfMap[p.va_id] = (p.total_closes || 0) * 10 + (p.total_calls || 0);
    });

    const sortedVAs = vaIds
      .filter((id: string) => (loadMap[id] || 0) < max_per_va)
      .sort((a: string, b: string) => {
        const scoreA = (perfMap[a] || 0) - (loadMap[a] || 0) * 2;
        const scoreB = (perfMap[b] || 0) - (loadMap[b] || 0) * 2;
        return scoreB - scoreA || a.localeCompare(b);
      });
    if (sortedVAs.length === 0) {
      return new Response(
        JSON.stringify({ message: "All VAs at max capacity", distributed: 0, errors }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    const distributions: any[] = [];
    const tierCounts = { hot: 0, warm: 0, cold: 0 };
    let vaIndex = 0;
    const lockDuration = 2 * 60 * 60 * 1000;

    for (const lead of unassigned) {
      const requestedTier = (lead.priority_tier || "cold") as keyof typeof tierCounts;
      const tier = requestedTier in tierCounts ? requestedTier : "cold";
      const targetVaIndex = tier === "hot" ? 0 : vaIndex % sortedVAs.length;
      const vaId = sortedVAs[targetVaIndex];
      if (!vaId || (loadMap[vaId] || 0) >= max_per_va) {
        vaIndex++;
        if (vaIndex >= sortedVAs.length * 2) break;
        continue;
      }

      const lockUntil = new Date(Date.now() + lockDuration).toISOString();
      const { data: updated, error: updateErr } = await supabase
        .from("brandaro_leads_master")
        .update({
          assigned_va_id: vaId,
          assigned_locked_until: lockUntil,
          lock_assigned_by: "auto_distribution",
        })
        .eq("id", lead.id)
        .is("assigned_va_id", null)
        .eq("callable", true)
        .select("id")
        .maybeSingle();

      if (updateErr) {
        errors.push({ lead_id: lead.id, stage: "assignment", error: updateErr.message });
        continue;
      }
      if (!updated) continue; // Another worker won the assignment race.

      const { error: logError } = await supabase.from("brandaro_lead_distributions").insert({
        lead_id: lead.id,
        assigned_to: vaId,
        assigned_by: "auto_distribution",
        distribution_reason: `Priority: ${tier.toUpperCase()} | Score: ${lead.intent_score} | Perf: ${perfMap[vaId] || 0} | Load: ${loadMap[vaId] || 0}`,
      });
      if (logError) {
        errors.push({ lead_id: lead.id, stage: "history", error: logError.message });
      }

      loadMap[vaId] = (loadMap[vaId] || 0) + 1;
      tierCounts[tier]++;
      distributions.push({ lead_id: lead.id, va_id: vaId, tier });
      if (tier !== "hot") vaIndex++;
    }

    return new Response(
      JSON.stringify({
        distributed: distributions.length,
        total_unassigned: unassigned.length,
        by_tier: tierCounts,
        distributions,
        va_loads: loadMap,
        errors,
        status: errors.length ? "completed_with_errors" : "completed",
      }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  } catch (error) {
    console.error("Auto-distribute error:", error);
    return new Response(
      JSON.stringify({ error: error instanceof Error ? error.message : "Unknown error" }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  }
});
