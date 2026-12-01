/**
 * Phase 3 owner-approved rules (pure; mirrored by docs/patches/phase3/*.sql).
 * Finance manager = existing 'accountant' role (has_finance_access already covers owner/admin/accountant).
 */
export const FINANCE_READ_ROLES = ["owner", "admin", "accountant"] as const;
export const PAYOUT_EXECUTE_ROLES = ["owner", "admin"] as const;
export const canReadFinance = (roles: readonly string[]) => roles.some((r) => (FINANCE_READ_ROLES as readonly string[]).includes(r));
export const canExecutePayout = (roles: readonly string[]) => roles.some((r) => (PAYOUT_EXECUTE_ROLES as readonly string[]).includes(r));

/* School / corporate segment on the existing corporate_event_requests pipeline */
export const SALES_SEGMENTS = ["corporate", "school"] as const;
export type SalesSegment = (typeof SALES_SEGMENTS)[number];
export const SALES_STAGES = ["lead", "contacted", "proposal", "contract", "booked", "delivered", "lost"] as const;
export type SalesStage = (typeof SALES_STAGES)[number];
const NEXT: Record<SalesStage, SalesStage[]> = {
  lead: ["contacted", "lost"], contacted: ["proposal", "lost"], proposal: ["contract", "lost"],
  contract: ["booked", "lost"], booked: ["delivered", "lost"], delivered: [], lost: ["lead"],
};
export const canAdvanceStage = (from: SalesStage, to: SalesStage) => NEXT[from].includes(to);
/** Existing rows have no segment: they are corporate (the pipeline's original meaning). */
export const segmentOf = (v: string | null | undefined): SalesSegment => (v === "school" ? "school" : "corporate");

/* PR campaign workflow: create -> review -> approve; only owner/admin approve; author cannot self-approve */
export const PR_STATUSES = ["draft", "owner_review", "approved", "rejected", "scheduled"] as const;
export type PrState = (typeof PR_STATUSES)[number];
export function prTransition(from: PrState, to: PrState, actor: { id: string; roles: string[] }, authorId: string) {
  const approver = actor.roles.includes("owner") || actor.roles.includes("admin");
  const allowed: Record<PrState, PrState[]> = {
    draft: ["owner_review"], owner_review: ["approved", "rejected", "draft"],
    approved: ["scheduled", "draft"], rejected: ["draft"], scheduled: ["draft"],
  };
  if (!allowed[from].includes(to)) return { ok: false as const, reason: `cannot go ${from} -> ${to}` };
  if ((to === "approved" || to === "rejected") && !approver) return { ok: false as const, reason: "owner/admin only" };
  if (to === "approved" && actor.id === authorId && !actor.roles.includes("owner")) return { ok: false as const, reason: "author cannot self-approve" };
  return { ok: true as const };
}

/* Stale campaign pause preparation (no writes) */
export function campaignsToPause(rows: { id: string; status: string; updated_at: string | null }[], now: Date, days = 30) {
  return rows.filter((r) => {
    if (r.status !== "active") return false;
    if (!r.updated_at) return true;
    return (now.getTime() - new Date(r.updated_at).getTime()) / 86_400_000 > days;
  }).map((r) => r.id);
}

/* DNC recovery: a phone may be restored ONLY from a verified opt-out source; net of later removals */
export type DncEvidence = { phone: string; kind: "added" | "removed"; at: string; source: "opt_out_events" | "dc_compliance_events" | "inbound_stop" | "backup_file" };
export const last10 = (p: string) => p.replace(/\D/g, "").slice(-10);
export function recoverableDnc(evidence: DncEvidence[]): string[] {
  const latest = new Map<string, DncEvidence>();
  for (const e of evidence) {
    const k = last10(e.phone);
    if (k.length !== 10) continue;
    const prev = latest.get(k);
    if (!prev || prev.at < e.at) latest.set(k, e);
  }
  return [...latest.entries()].filter(([, e]) => e.kind === "added").map(([k]) => k).sort();
}
