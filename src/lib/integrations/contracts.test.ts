import { describe, it, expect } from "vitest";
import {
  EventEnvelope, splitUnknownFields, redactFinance, nextRetry, reconcile, createIdempotencyStore,
  MediaJobRequest, canTransition, mediaGenerationAllowed, MEDIA_FACTORY_DEFAULTS, prCanSend, classifyCampaign,
} from "./contracts";

const env = { event_id: "evt_12345678", event_type: "ut.venue.upserted", source: "ut", tenant: "unforgettable_times",
  occurred_at: "2026-12-01T10:00:00Z", schema_version: 1, payload: { name: "Hall" } };

describe("integration contracts", () => {
  it("rejects envelopes with unknown event types", () => {
    expect(EventEnvelope.safeParse(env).success).toBe(true);
    expect(EventEnvelope.safeParse({ ...env, event_type: "ut.made.up" }).success).toBe(false);
  });
  it("puts unknown fields in mirror_extra and lists them", () => {
    const r = splitUnknownFields({ name: "A", zz: 1 }, ["name"]);
    expect(r.unknown_fields).toEqual(["zz"]);
    expect(r.known).toEqual({ name: "A" });
  });
  it("hides money fields from non-finance users only", () => {
    expect(redactFinance({ id: 1, amount: 50 }, false).amount).toBeNull();
    expect(redactFinance({ id: 1, amount: 50 }, true).amount).toBe(50);
  });
  it("dead-letters after five failed retries", () => {
    expect(nextRetry(0)).toEqual({ deadLetter: false, delaySeconds: 60 });
    expect(nextRetry(5)).toEqual({ deadLetter: true });
  });
  it("flags a mismatched count", () => {
    expect(reconcile({ booking: { count: 9, sum: 1530 } }, { booking: { count: 8, sum: 1530 } }))
      .toEqual([{ key: "booking", countDiff: 1, sumDiff: 0 }]);
    expect(reconcile({ a: { count: 1 } }, { a: { count: 1 } })).toEqual([]);
  });
  it("same idempotency key runs once and replays", () => {
    const s = createIdempotencyStore<number>(); let n = 0;
    expect(s.run("key-12345", () => ++n)).toEqual({ replay: false, result: 1 });
    expect(s.run("key-12345", () => ++n)).toEqual({ replay: true, result: 1 });
  });
  it("media requests must use storage paths and camera-only constraints", () => {
    const ok = { idempotency_key: "job-12345", tenant: "ut", brand: "ut", job_type: "venue_preview",
      source_asset_paths: ["venues/1/a.jpg"], constraints: { camera_only: true, ai_label: true } };
    expect(MediaJobRequest.safeParse(ok).success).toBe(true);
    expect(MediaJobRequest.safeParse({ ...ok, source_asset_paths: ["https://x/a.jpg"] }).success).toBe(false);
  });
  it("media jobs need approval before delivery", () => {
    expect(canTransition("generating", "delivered")).toBe(false);
    expect(canTransition("needs_approval", "approved")).toBe(true);
  });
  it("real providers are blocked while disabled", () => {
    expect(mediaGenerationAllowed(MEDIA_FACTORY_DEFAULTS, 0).ok).toBe(true);
    expect(mediaGenerationAllowed({ enabled: false, provider: "fal", budgetCapUsd: 100 }, 1).ok).toBe(false);
    expect(mediaGenerationAllowed({ enabled: true, provider: "fal", budgetCapUsd: 0 }, 1).ok).toBe(false);
  });
  it("PR cannot send without owner approval", () => {
    expect(prCanSend("draft", null)).toBe(false);
    expect(prCanSend("approved", null)).toBe(false);
    expect(prCanSend("approved", "owner")).toBe(true);
  });
  it("July 'active' campaigns are stale in December", () => {
    expect(classifyCampaign("active", "2026-07-15T00:00:00Z", new Date("2026-12-01"))).toBe("stale");
    expect(classifyCampaign("active", "2026-11-30T00:00:00Z", new Date("2026-12-01"))).toBe("running");
  });
});
