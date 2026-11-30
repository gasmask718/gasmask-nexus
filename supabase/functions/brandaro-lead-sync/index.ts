import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { z } from "npm:zod@3";
import {
  classifyLanguage,
  classifyRegion,
  masterPriorityTier,
  normalizeInternationalPhone,
  reconciledStatus,
  stableSourceValue,
} from "../_shared/brandaroLeadReconciliation.ts";

const BodySchema = z.object({
  dryRun: z.boolean().optional().default(false),
  pageSize: z.number().int().min(1).max(100).optional().default(100),
  maxPages: z.number().int().min(1).max(1000).optional().default(1000),
});

const QUALIFIED_FIELDS = [
  "id", "business_name", "phone_number", "email", "industry", "city", "state",
  "has_website", "website_status", "priority_score", "priority_tier", "lead_status",
  "assigned_va", "call_attempts", "last_call_at", "next_callback_at", "call_notes",
  "va_notes", "demo_status", "demo_link", "demo_url", "demo_created_at", "demo_sent_at",
  "created_at", "updated_at", "discovery_job_id", "claude_analysis_summary", "last_reply_text",
].join(",");

const TERMINAL_STATUSES = new Set([
  "not_interested", "disqualified", "wrong_number", "do_not_call", "dnc", "sold", "closed",
]);

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

async function sha256(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function requireBrandaroAdmin(req: Request, supabaseUrl: string) {
  const authorization = req.headers.get("Authorization");
  if (!authorization) throw new Error("Authorization required");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? Deno.env.get("SUPABASE_PUBLISHABLE_KEY");
  if (!anonKey) throw new Error("Authentication configuration unavailable");
  const userClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authorization } },
  });
  const { data: { user }, error } = await userClient.auth.getUser();
  if (error || !user) throw new Error("Invalid or expired sign-in");
  const { data: roles, error: roleError } = await createClient(
    supabaseUrl,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  ).from("user_roles").select("role").eq("user_id", user.id).in("role", ["owner", "admin"]);
  if (roleError) throw new Error(`Access check failed: ${roleError.message}`);
  if (!roles?.length) throw new Error("Brandaro owner or admin access required");
  return user.id;
}

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const runId = crypto.randomUUID();
  const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
  const supabase = createClient(supabaseUrl, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

  try {
    await requireBrandaroAdmin(req, supabaseUrl);
    const parsed = BodySchema.safeParse(await req.json().catch(() => ({})));
    if (!parsed.success) return json({ error: parsed.error.flatten() }, 400);
    const { dryRun, pageSize, maxPages } = parsed.data;

    const { data: business, error: businessError } = await supabase
      .from("businesses").select("id,slug").eq("slug", "brandaro").maybeSingle();
    if (businessError) throw businessError;
    if (!business?.id) throw new Error("Canonical Brandaro business record not found");

    const { count: totalQualified, error: countError } = await supabase
      .from("brandaro_qualified_leads").select("id", { count: "exact", head: true });
    if (countError) throw countError;

    const summary = {
      runId,
      dryRun,
      status: "completed",
      totalQualified: totalQualified ?? 0,
      scanned: 0,
      pages: 0,
      inserted: 0,
      updated: 0,
      unchanged: 0,
      failed: 0,
      quarantinedMissingPhone: 0,
      quarantinedInvalidPhone: 0,
      suppressed: 0,
      duplicates: 0,
      unresolvedAssignments: 0,
      probableSpanish: 0,
      confirmedSpanish: 0,
      confirmedEnglish: 0,
      unknownLanguage: 0,
      errors: [] as { lead_id?: string; page?: number; stage: string; error: string }[],
      warnings: [] as { lead_id?: string; page?: number; message: string }[],
    };

    const recordEvent = async (
      leadId: string,
      status: string,
      message: string,
      errorMessage?: string,
    ) => {
      if (dryRun) return;
      const { error } = await supabase.from("brandaro_event_failures").insert({
        lead_id: leadId,
        event_type: "lead_reconciliation",
        message_content: JSON.stringify({ runId, message }),
        error_message: errorMessage ?? null,
        status,
      });
      if (error) {
        summary.warnings.push({ lead_id: leadId, message: `Event logging failed: ${error.message}` });
      }
    };

    for (let page = 0; page < maxPages; page++) {
      const from = page * pageSize;
      const { data: qualified, error: fetchError } = await supabase
        .from("brandaro_qualified_leads")
        .select(QUALIFIED_FIELDS)
        .order("created_at", { ascending: true })
        .order("id", { ascending: true })
        .range(from, from + pageSize - 1);
      if (fetchError) throw fetchError;
      if (!qualified?.length) break;

      summary.pages++;
      summary.scanned += qualified.length;
      const ids = qualified.map((q: any) => q.id);
      const jobIds = Array.from(new Set(qualified.map((q: any) => q.discovery_job_id).filter(Boolean)));
      const assignedIds = Array.from(new Set(qualified.map((q: any) => q.assigned_va).filter(Boolean)));

      const [{ data: jobs, error: jobsError }, { data: profiles, error: profilesError }, { data: existingRows, error: existingError }] = await Promise.all([
        jobIds.length
          ? supabase.from("brandaro_discovery_jobs").select("id,state,search_query").in("id", jobIds)
          : Promise.resolve({ data: [], error: null }),
        assignedIds.length
          ? supabase.from("profiles").select("id").in("id", assignedIds)
          : Promise.resolve({ data: [], error: null }),
        supabase.from("brandaro_leads_master").select("*").in("id", ids),
      ]);
      if (jobsError) throw jobsError;
      if (profilesError) throw profilesError;
      if (existingError) throw existingError;

      const jobMap = new Map((jobs || []).map((j: any) => [j.id, j]));
      const validAssignedIds = new Set((profiles || []).map((p: any) => p.id));
      const existingById = new Map((existingRows || []).map((m: any) => [m.id, m]));

      const normalizedById = new Map<string, ReturnType<typeof normalizeInternationalPhone>>();
      for (const lead of qualified as any[]) {
        const job = lead.discovery_job_id ? jobMap.get(lead.discovery_job_id) : null;
        const region = classifyRegion(lead, job);
        normalizedById.set(lead.id, normalizeInternationalPhone(lead.phone_number, region.region));
      }
      const last10Keys = Array.from(new Set(
        Array.from(normalizedById.values()).map((p) => p.last10).filter(Boolean),
      )) as string[];

      const [{ data: dncRows, error: dncError }, { data: optOutRows, error: optOutError }] = await Promise.all([
        last10Keys.length
          ? supabase.from("dnc_list").select("phone_last10,reason").in("phone_last10", last10Keys)
          : Promise.resolve({ data: [], error: null }),
        last10Keys.length
          ? supabase.from("opt_out_events").select("phone_last10,reason").in("phone_last10", last10Keys)
          : Promise.resolve({ data: [], error: null }),
      ]);
      if (dncError) throw new Error(`DNC safety lookup failed: ${dncError.message}`);
      if (optOutError) throw new Error(`Opt-out safety lookup failed: ${optOutError.message}`);
      const suppressionMap = new Map<string, string>();
      (dncRows || []).forEach((r: any) => suppressionMap.set(r.phone_last10, r.reason || "dnc_list"));
      (optOutRows || []).forEach((r: any) => suppressionMap.set(r.phone_last10, r.reason || "opt_out_events"));

      const phones = Array.from(new Set(
        Array.from(normalizedById.values()).map((p) => p.e164).filter(Boolean),
      )) as string[];
      const { data: phoneRows, error: phoneLookupError } = phones.length
        ? await supabase.from("brandaro_leads_master").select("id,phone_e164").in("phone_e164", phones)
        : { data: [], error: null };
      if (phoneLookupError) throw phoneLookupError;
      const existingByPhone = new Map((phoneRows || []).map((m: any) => [m.phone_e164, m]));

      type Candidate = { row: any; lead: any; action: "insert" | "update"; page: number };
      const candidates: Candidate[] = [];

      for (const lead of qualified as any[]) {
        const job = lead.discovery_job_id ? jobMap.get(lead.discovery_job_id) : null;
        const region = classifyRegion(lead, job);
        const language = classifyLanguage(lead, region);
        const phone = normalizedById.get(lead.id)!;
        const suppressionReason = phone.last10 ? suppressionMap.get(phone.last10) : undefined;
        const suppressionStatus = !phone.e164 ? "unverified" : suppressionReason ? "suppressed" : "checked_clear";
        const sourceStatus = reconciledStatus(lead, phone);
        const validAssignment = lead.assigned_va ? validAssignedIds.has(lead.assigned_va) : false;
        const unresolvedAssignment = Boolean(lead.assigned_va && !validAssignment);
        const existing = existingById.get(lead.id);

        if (language.language === "spanish_probable") summary.probableSpanish++;
        if (language.language === "spanish") summary.confirmedSpanish++;
        if (language.language === "english") summary.confirmedEnglish++;
        if (language.language === "unknown") summary.unknownLanguage++;
        if (sourceStatus === "quarantine_missing_phone") summary.quarantinedMissingPhone++;
        if (sourceStatus === "quarantine_invalid_phone") summary.quarantinedInvalidPhone++;
        if (suppressionStatus === "suppressed") summary.suppressed++;
        if (unresolvedAssignment) {
          summary.unresolvedAssignments++;
          summary.warnings.push({
            lead_id: lead.id,
            page,
            message: "Historical assignee has no matching profile; source ID preserved, master assignee left empty",
          });
        }

        if (phone.e164 && existingByPhone.has(phone.e164) && existingByPhone.get(phone.e164).id !== lead.id) {
          summary.duplicates++;
          summary.errors.push({
            lead_id: lead.id,
            page,
            stage: "dedupe",
            error: `Normalized phone already belongs to master lead ${existingByPhone.get(phone.e164).id}`,
          });
          await recordEvent(lead.id, "duplicate", "Normalized phone belongs to another master lead");
          continue;
        }

        const now = new Date().toISOString();
        const row: any = {
          id: lead.id,
          qualified_lead_id: lead.id,
          business_name: lead.business_name,
          phone: phone.e164 ?? lead.phone_number,
          phone_e164: phone.e164,
          phone_last10: phone.last10,
          email: lead.email || null,
          website: null,
          industry: lead.industry || null,
          location: [lead.city, lead.state].filter(Boolean).join(", ") || null,
          has_website: null,
          historical_has_website: lead.has_website,
          historical_website_status: lead.website_status || "unknown",
          source: "qualified_leads_sync",
          status: sourceStatus,
          source_status: lead.lead_status || "new",
          source_priority_tier: lead.priority_tier,
          intent_score: Math.round(Number(lead.priority_score) || 0),
          priority_tier: masterPriorityTier(lead.priority_tier),
          created_at: lead.created_at,
          updated_at: lead.updated_at,
          assigned_va_id: validAssignment ? lead.assigned_va : null,
          source_assigned_va_id: lead.assigned_va,
          language: language.language,
          language_evidence: language.evidence,
          pipeline: language.pipeline,
          region: region.region,
          region_evidence: region.evidence,
          business_id: business.id,
          callable: false,
          suppression_status: suppressionStatus,
          suppression_reason: suppressionReason ?? phone.reason,
          call_notes: lead.call_notes,
          va_notes: lead.va_notes,
          demo_status: lead.demo_status,
          demo_link: lead.demo_link,
          demo_url: lead.demo_url,
          demo_created_at: lead.demo_created_at,
          demo_sent_at: lead.demo_sent_at,
          call_attempts: lead.call_attempts,
          last_call_at: lead.last_call_at,
          next_callback_at: lead.next_callback_at,
          source_updated_at: lead.updated_at,
          synced_at: now,
          reconciliation_error: unresolvedAssignment ? "unresolved_source_assignment" : null,
        };

        const fingerprint = await sha256(stableSourceValue({
          lead,
          phone,
          region,
          language,
          suppressionStatus,
          suppressionReason,
          validAssignment,
        }));
        row.source_hash = fingerprint;

        if (
          existing?.source_hash === fingerprint &&
          existing.phone_e164 === phone.e164 &&
          existing.phone_last10 === phone.last10 &&
          existing.suppression_status === suppressionStatus
        ) {
          summary.unchanged++;
          continue;
        }

        if (existing) {
          const preserveManualStatus = existing.source_status && existing.status !== existing.source_status;
          const preserveManualAssignment = existing.assigned_va_id !== existing.source_assigned_va_id;
          const unsafe = suppressionStatus === "suppressed" || !phone.e164 || TERMINAL_STATUSES.has(sourceStatus);
          row.status = TERMINAL_STATUSES.has(sourceStatus) || !preserveManualStatus || String(existing.status).startsWith("quarantine_")
            ? sourceStatus
            : existing.status;
          row.assigned_va_id = preserveManualAssignment ? existing.assigned_va_id : row.assigned_va_id;
          row.assigned_manager_id = existing.assigned_manager_id;
          row.assigned_locked_until = existing.assigned_locked_until;
          row.lock_assigned_by = existing.lock_assigned_by;
          row.callable = unsafe ? false : existing.callable === true;
          row.website = existing.website;
          row.has_website = existing.has_website;
          row.english_description = existing.english_description;
          row.spanish_description = existing.spanish_description;
          row.created_at = existing.created_at ?? row.created_at;
          row.updated_at = now;
        }

        candidates.push({ row, lead, action: existing ? "update" : "insert", page });
      }

      if (!dryRun && candidates.length) {
        const { error: batchError } = await supabase
          .from("brandaro_leads_master")
          .upsert(candidates.map((c) => c.row), { onConflict: "id" });

        const writeOne = async (candidate: Candidate) => {
          const { error } = await supabase.from("brandaro_leads_master").upsert(candidate.row, { onConflict: "id" });
          if (error) {
            summary.failed++;
            summary.errors.push({ lead_id: candidate.lead.id, page: candidate.page, stage: "upsert", error: error.message });
            await recordEvent(candidate.lead.id, "failed", "Master upsert failed", error.message);
            return;
          }
          if (candidate.action === "insert") summary.inserted++;
          else summary.updated++;
          if (candidate.row.status === "quarantine_missing_phone" || candidate.row.status === "quarantine_invalid_phone") {
            await recordEvent(candidate.lead.id, "quarantined", candidate.row.status, candidate.row.suppression_reason);
          }
          if (candidate.row.reconciliation_error) {
            await recordEvent(candidate.lead.id, "warning", candidate.row.reconciliation_error);
          }
        };

        if (!batchError) {
          for (const candidate of candidates) {
            if (candidate.action === "insert") summary.inserted++;
            else summary.updated++;
            if (candidate.row.status === "quarantine_missing_phone" || candidate.row.status === "quarantine_invalid_phone") {
              await recordEvent(candidate.lead.id, "quarantined", candidate.row.status, candidate.row.suppression_reason);
            }
            if (candidate.row.reconciliation_error) {
              await recordEvent(candidate.lead.id, "warning", candidate.row.reconciliation_error);
            }
          }
        } else {
          summary.warnings.push({ page, message: `Batch upsert failed; retrying every row separately: ${batchError.message}` });
          for (const candidate of candidates) await writeOne(candidate);
        }
      } else if (dryRun) {
        for (const candidate of candidates) {
          if (candidate.action === "insert") summary.inserted++;
          else summary.updated++;
        }
      }

      if (qualified.length < pageSize) break;
    }

    if (summary.scanned < summary.totalQualified) {
      summary.status = "incomplete";
      summary.errors.push({ stage: "pagination", error: `Stopped at ${summary.scanned} of ${summary.totalQualified} qualified leads` });
    } else if (summary.failed || summary.duplicates) {
      summary.status = "completed_with_errors";
    }

    return json(summary);
  } catch (error) {
    console.error(`Brandaro reconciliation failed run=${runId}:`, error);
    return json({
      runId,
      status: "failed",
      error: error instanceof Error ? error.message : "Unknown reconciliation error",
    }, error instanceof Error && /required|sign-in|Authorization/.test(error.message) ? 401 : 500);
  }
});
