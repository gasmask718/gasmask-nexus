/**
 * Cross-system integration contracts (pure, no network, no database).
 * Shared shapes for UT / Dynasty Connect / Clipper / Media Factory events.
 * Media Factory is DISABLED and mock-only: see MEDIA_FACTORY_DEFAULTS.
 */
import { z } from "zod";

export const EVENT_TYPES = [
  "ut.venue.upserted", "ut.staff.upserted", "ut.rental.upserted", "ut.ambassador.upserted",
  "ut.booking.created", "ut.booking.paid",
  "dc.call.completed",
  "clipper.submission.approved", "clipper.earning.posted",
  "media.job.status_changed",
] as const;
export type EventType = (typeof EVENT_TYPES)[number];

export const EventEnvelope = z.object({
  event_id: z.string().min(8).max(128),
  event_type: z.enum(EVENT_TYPES),
  source: z.enum(["ut", "dynasty_os", "dynasty_connect", "clipper_connect", "media_factory", "toptier"]),
  tenant: z.string().min(1).max(64),
  occurred_at: z.string().datetime(),
  schema_version: z.literal(1),
  payload: z.record(z.unknown()),
});
export type EventEnvelope = z.infer<typeof EventEnvelope>;

/** Split known payload fields from unknown ones (unknowns go to mirror_extra and get echoed). */
export function splitUnknownFields(payload: Record<string, unknown>, allow: readonly string[]) {
  const known: Record<string, unknown> = {};
  const extra: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(payload)) (allow.includes(k) ? known : extra)[k] = v;
  return { known, mirror_extra: extra, unknown_fields: Object.keys(extra).sort() };
}

/** Fields only finance managers (and the owner) may read. */
export const FINANCE_FIELDS = ["amount", "total", "subtotal", "payout_amount", "commission", "price", "unit_price", "balance", "revenue"] as const;
export function redactFinance<T extends Record<string, unknown>>(row: T, canSeeFinance: boolean): T {
  if (canSeeFinance) return row;
  const out: Record<string, unknown> = { ...row };
  for (const f of FINANCE_FIELDS) if (f in out) out[f] = null;
  return out as T;
}

/** Retry: 1m, 5m, 30m, 2h, 12h, then dead-letter. */
export const RETRY_SCHEDULE_SECONDS = [60, 300, 1800, 7200, 43200] as const;
export function nextRetry(attempt: number): { deadLetter: true } | { deadLetter: false; delaySeconds: number } {
  if (attempt < 0 || !Number.isInteger(attempt)) throw new Error("attempt must be a non-negative integer");
  return attempt >= RETRY_SCHEDULE_SECONDS.length
    ? { deadLetter: true }
    : { deadLetter: false, delaySeconds: RETRY_SCHEDULE_SECONDS[attempt] };
}

/** Nightly reconciliation: compare counts/sums per event type; never auto-fix. */
export type ReconSide = Record<string, { count: number; sum?: number }>;
export function reconcile(local: ReconSide, remote: ReconSide) {
  const keys = [...new Set([...Object.keys(local), ...Object.keys(remote)])].sort();
  return keys
    .map((k) => {
      const l = local[k] ?? { count: 0, sum: 0 };
      const r = remote[k] ?? { count: 0, sum: 0 };
      const sumDiff = Math.round(((l.sum ?? 0) - (r.sum ?? 0)) * 100) / 100;
      return { key: k, countDiff: l.count - r.count, sumDiff };
    })
    .filter((m) => m.countDiff !== 0 || m.sumDiff !== 0);
}

/** Idempotency: same key returns the stored first response. In-memory model of the DB contract. */
export function createIdempotencyStore<T>() {
  const seen = new Map<string, T>();
  return {
    run(key: string, fn: () => T): { replay: boolean; result: T } {
      if (!key || key.length < 8) throw new Error("Idempotency-Key required (min 8 chars)");
      if (seen.has(key)) return { replay: true, result: seen.get(key)! };
      const result = fn();
      seen.set(key, result);
      return { replay: false, result };
    },
  };
}

/* ---------------- Media Factory (disabled, mock only) ---------------- */
export const MEDIA_FACTORY_DEFAULTS = { enabled: false, provider: "mock", budgetCapUsd: 0 } as const;

export const MediaJobRequest = z.object({
  idempotency_key: z.string().min(8).max(128),
  tenant: z.string().min(1),
  brand: z.string().min(1),
  job_type: z.literal("venue_preview"),
  source_asset_paths: z.array(z.string().min(1).refine((p) => !/^https?:\/\//i.test(p), "paths only, never URLs")).min(1).max(20),
  constraints: z.object({ camera_only: z.literal(true), ai_label: z.literal(true) }),
});

export const MEDIA_STATUSES = ["queued", "generating", "needs_approval", "approved", "rejected", "delivered", "failed"] as const;
export type MediaStatus = (typeof MEDIA_STATUSES)[number];
const MEDIA_TRANSITIONS: Record<MediaStatus, MediaStatus[]> = {
  queued: ["generating", "failed"],
  generating: ["needs_approval", "failed"],
  needs_approval: ["approved", "rejected"],
  approved: ["delivered", "failed"],
  rejected: [],
  delivered: [],
  failed: ["queued"],
};
export function canTransition(from: MediaStatus, to: MediaStatus) {
  return MEDIA_TRANSITIONS[from].includes(to);
}

/** Gate before any generation step. Real providers are never allowed while disabled. */
export function mediaGenerationAllowed(cfg: { enabled: boolean; provider: string; budgetCapUsd: number }, estCostUsd: number) {
  if (cfg.provider === "mock") return { ok: true as const, reason: "mock provider" };
  if (!cfg.enabled) return { ok: false as const, reason: "media factory disabled" };
  if (estCostUsd > cfg.budgetCapUsd) return { ok: false as const, reason: "over budget cap" };
  return { ok: true as const, reason: "within budget" };
}

/* ---------------- PR approval + campaign staleness ---------------- */
export type PrStatus = "draft" | "owner_review" | "approved" | "scheduled";
export function prCanSend(status: PrStatus, approvedBy: string | null) {
  return (status === "approved" || status === "scheduled") && !!approvedBy;
}

/** A campaign marked active with no activity in `days` is stale and must not be treated as running. */
export function classifyCampaign(status: string, lastActivityIso: string | null, now = new Date(), days = 30) {
  if (status !== "active") return status === "failed" ? "failed" : "inactive";
  if (!lastActivityIso) return "stale";
  const ageDays = (now.getTime() - new Date(lastActivityIso).getTime()) / 86_400_000;
  return ageDays > days ? "stale" : "running";
}
