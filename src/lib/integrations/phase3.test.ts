import { describe, it, expect } from "vitest";
import { canReadFinance, canExecutePayout, canAdvanceStage, segmentOf, prTransition, campaignsToPause, recoverableDnc } from "./phase3";

describe("phase 3 rules", () => {
  it("finance records: owner, admin, finance manager (accountant) only", () => {
    for (const r of ["owner", "admin", "accountant"]) expect(canReadFinance([r])).toBe(true);
    for (const r of ["ambassador", "staff", "va", "driver"]) expect(canReadFinance([r])).toBe(false);
  });
  it("finance manager can read but not execute payouts", () => {
    expect(canExecutePayout(["accountant"])).toBe(false);
    expect(canExecutePayout(["owner"])).toBe(true);
  });
  it("school deals use the same stages; old rows count as corporate", () => {
    expect(canAdvanceStage("lead", "contacted")).toBe(true);
    expect(canAdvanceStage("lead", "booked")).toBe(false);
    expect(segmentOf(null)).toBe("corporate");
    expect(segmentOf("school")).toBe("school");
  });
  it("PR: staff cannot approve, author cannot self-approve, owner can", () => {
    const staff = { id: "s", roles: ["staff"] }, admin = { id: "a", roles: ["admin"] }, owner = { id: "o", roles: ["owner"] };
    expect(prTransition("owner_review", "approved", staff, "x").ok).toBe(false);
    expect(prTransition("owner_review", "approved", admin, "a").ok).toBe(false);
    expect(prTransition("owner_review", "approved", owner, "o").ok).toBe(true);
    expect(prTransition("draft", "approved", owner, "x").ok).toBe(false);
  });
  it("only stale active campaigns are listed for pause", () => {
    const now = new Date("2026-12-01");
    expect(campaignsToPause([
      { id: "old", status: "active", updated_at: "2026-07-15" },
      { id: "new", status: "active", updated_at: "2026-11-25" },
      { id: "f", status: "failed", updated_at: "2026-07-01" },
    ], now)).toEqual(["old"]);
  });
  it("DNC recovery uses the latest verified event per number", () => {
    expect(recoverableDnc([
      { phone: "+1 (718) 555-0101", kind: "added", at: "2026-07-01", source: "dc_compliance_events" },
      { phone: "7185550101", kind: "removed", at: "2026-07-03", source: "dc_compliance_events" },
      { phone: "7185550102", kind: "added", at: "2026-07-03", source: "opt_out_events" },
      { phone: "123", kind: "added", at: "2026-07-03", source: "inbound_stop" },
    ])).toEqual(["7185550102"]);
  });
});
