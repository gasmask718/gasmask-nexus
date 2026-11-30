import { describe, expect, it } from "vitest";
import {
  classifyLanguage,
  classifyRegion,
  masterPriorityTier,
  normalizeInternationalPhone,
  reconciledStatus,
  stableSourceValue,
} from "../../supabase/functions/_shared/brandaroLeadReconciliation";

describe("Brandaro reconciliation phone safety", () => {
  it("normalizes international and NANP phones to one deterministic key", () => {
    expect(normalizeInternationalPhone("+1 (347) 201-6324").e164).toBe("+13472016324");
    expect(normalizeInternationalPhone("347-201-6324", "US").e164).toBe("+13472016324");
    expect(normalizeInternationalPhone("+52 55 1234 5678").e164).toBe("+525512345678");
    expect(normalizeInternationalPhone("+1 (347) 201-6324").last10).toBe("3472016324");
  });

  it("quarantines missing and uncertain phones instead of inventing a country code", () => {
    const missing = normalizeInternationalPhone(null);
    expect(missing.e164).toBeNull();
    expect(reconciledStatus({ lead_status: "hot_lead" }, missing)).toBe("quarantine_missing_phone");

    const uncertain = normalizeInternationalPhone("55 1234 5678", "Mexico");
    expect(uncertain.e164).toBeNull();
    expect(reconciledStatus({ lead_status: "new" }, uncertain)).toBe("quarantine_invalid_phone");
  });

  it("preserves hot and rejected source statuses for valid phones", () => {
    const phone = normalizeInternationalPhone("+17183089391");
    expect(reconciledStatus({ lead_status: "hot_lead" }, phone)).toBe("hot_lead");
    expect(reconciledStatus({ lead_status: "not_interested" }, phone)).toBe("not_interested");
  });
});

describe("Brandaro language and region evidence", () => {
  it("uses explicit history for confirmed Spanish", () => {
    const region = { region: "US", evidence: "state:Texas" };
    expect(classifyLanguage({ call_notes: "Owner prefers Spanish on calls" }, region).language).toBe("spanish");
  });

  it("marks Spanish markets probable, never confirmed from geography", () => {
    const region = classifyRegion({ state: "Distrito Nacional" }, { state: "DR" });
    const result = classifyLanguage({ business_name: "Sample" }, region);
    expect(region.region).toBe("DR");
    expect(result.language).toBe("spanish_probable");
    expect(result.pipeline).toBe("spanish");
  });

  it("leads without evidence stay unknown and never use a surname", () => {
    const region = classifyRegion({ state: "Texas" }, null);
    const result = classifyLanguage({ business_name: "Rodriguez Services" }, region);
    expect(region.region).toBe("US");
    expect(result.language).toBe("unknown");
    expect(result.pipeline).toBe("unknown");
  });

  it("uses Puerto Rico and Mexico source jobs without guessing", () => {
    expect(classifyRegion({ state: "San Juan" }, { state: "PR" }).region).toBe("PR");
    expect(classifyRegion({ state: "Quintana Roo" }, { state: "Mexico" }).region).toBe("Mexico");
    expect(classifyRegion({ state: "Unknown" }, null).region).toBe("unknown");
  });
});

describe("Brandaro deterministic source mapping", () => {
  it("maps source tiers without resetting source status", () => {
    expect(masterPriorityTier("tier_1")).toBe("hot");
    expect(masterPriorityTier("tier_2")).toBe("warm");
    expect(masterPriorityTier("tier_3")).toBe("cold");
  });

  it("produces stable source values independent of object key order", () => {
    expect(stableSourceValue({ b: 2, a: 1 })).toBe(stableSourceValue({ a: 1, b: 2 }));
  });
});
