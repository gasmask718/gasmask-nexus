import { BROWSER_KINDS, BrowserOperations, type BrowserResult, type Principal, type Task } from './browserOperations';
/** Deliberately fake evidence; never upload or treat these paths as real screenshots. */
export function mockResult(t: Task, now: number): BrowserResult {
  if (!t.lease) throw new Error('Lease required');
  return { result_id: `mock-${t.lease.id}`, task_id: t.id, worker_id: t.lease.worker_id, lease_id: t.lease.id,
    tenant: t.tenant, brand: t.brand, issued_at: new Date(now).toISOString(), outcome: 'passed',
    checks: [{ name: 'Mock contract check (not a website test)', passed: true }],
    evidence: (['screenshot', 'trace', 'test_report', 'error_log'] as const).map(type => ({ type,
      path: `${t.tenant}/${t.brand}/${t.id}/mock-${type}.json`, sha256: '0'.repeat(64), captured_at: new Date(now).toISOString(), sanitized: true })) };
}
export function createMockOperations(principal: Principal) {
  const engine = new BrowserOperations({ allowlistedOrigins: ['http://localhost:8080'], isolatedOrigins: [], stagingVerified: false }, (_worker, _r, sig) => sig === 'LOCAL_MOCK_ONLY');
  engine.register(principal, { id: 'mock-worker', provider: 'mock', scopes: [...principal.scopes], kinds: [...BROWSER_KINDS] });
  return engine;
}