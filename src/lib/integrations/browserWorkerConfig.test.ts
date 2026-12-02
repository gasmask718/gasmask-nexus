import { describe, it, expect } from "vitest";
import { capacityCheck, isMakeWebhookUrl, shopifyScopesSafe, preflight } from "./browserWorkerConfig";
const full = Array.from({ length: 100 }, (_, i) => `K${i}`);
describe("browserWorkerConfig", () => {
  it("blocks at 100 secrets, passes after removals", () => {
    expect(capacityCheck(full).ok).toBe(false);
    expect(capacityCheck(full, ["K1", "K2"]).ok).toBe(true);
  });
  it("accepts only make.com hook urls", () => {
    expect(isMakeWebhookUrl("https://hook.us1.make.com/abc")).toBe(true);
    expect(isMakeWebhookUrl("http://hook.us1.make.com/abc")).toBe(false);
    expect(isMakeWebhookUrl("https://hook.us1.make.com.evil.io/abc")).toBe(false);
  });
  it("rejects shopify write scopes", () => {
    expect(shopifyScopesSafe(["read_products"])).toBe(true);
    expect(shopifyScopesSafe(["read_products", "write_products"])).toBe(false);
  });
  it("transaction lane needs staging and approval; read-only needs only secrets", () => {
    const s = ["BROWSER_WORKER_SIGNING_KEY", "MAKE_BROWSER_RESULTS_WEBHOOK_URL"];
    expect(preflight({ lane: "read_only", secretsPresent: s, stagingVerified: false, ownerApproved: false }).ready).toBe(true);
    expect(preflight({ lane: "transaction", secretsPresent: s, stagingVerified: false, ownerApproved: true }).ready).toBe(false);
  });
});
