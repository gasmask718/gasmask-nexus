/** Browser worker activation config. Pure: callers pass env names present (never values). */
export const MAKE_SCENARIO_ID = 7268960;
export const MAKE_WEBHOOK_ID = 3133304;
export const SECRET_LIMIT = 100;
export const REQUIRED_WORKER_SECRETS = ["BROWSER_WORKER_SIGNING_KEY", "MAKE_BROWSER_RESULTS_WEBHOOK_URL"] as const;
export const SHOPIFY_READ_SCOPES = ["read_products", "read_inventory"] as const;
const SHOPIFY_WRITE = /^write_|^(unauthenticated_)?write/;

export type Lane = "read_only" | "transaction";

export function slotsNeeded(existing: readonly string[]): number {
  return REQUIRED_WORKER_SECRETS.filter((n) => !existing.includes(n)).length;
}

export function capacityCheck(existing: readonly string[], plannedRemovals: readonly string[] = []) {
  const after = existing.filter((n) => !plannedRemovals.includes(n)).length;
  const needed = slotsNeeded(existing);
  return { after, needed, ok: after + needed <= SECRET_LIMIT };
}

export function isMakeWebhookUrl(url: string): boolean {
  try {
    const u = new URL(url);
    return u.protocol === "https:" && /^hook\.[a-z0-9-]+\.make\.com$/.test(u.hostname) && u.pathname.length > 1;
  } catch { return false; }
}

export function shopifyScopesSafe(scopes: readonly string[]): boolean {
  return scopes.length > 0 && scopes.every((s) => !SHOPIFY_WRITE.test(s) && s.startsWith("read_"));
}

export interface Preflight { lane: Lane; secretsPresent: readonly string[]; stagingVerified: boolean; ownerApproved: boolean }
export function preflight(p: Preflight): { ready: boolean; blockers: string[] } {
  const blockers = REQUIRED_WORKER_SECRETS.filter((n) => !p.secretsPresent.includes(n)).map((n) => `missing ${n}`);
  if (p.lane === "transaction") {
    if (!p.stagingVerified) blockers.push("transaction lane needs verified isolated staging");
    if (!p.ownerApproved) blockers.push("transaction lane needs owner approval");
  }
  return { ready: blockers.length === 0, blockers };
}
