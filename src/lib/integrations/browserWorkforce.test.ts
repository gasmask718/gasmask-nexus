import { describe, expect, it } from 'vitest';
import { BROWSER_KINDS, type Task } from './browserOperations';
import { WORKFORCE, activationBlockers, makePayload, toRecord } from './browserWorkforce';
import { mockResult } from './browserOperationsMock';

const now = Date.parse('2026-12-02T00:30:00Z');
const base = { idempotency_key: 'qa-test-123', tenant: 'test', brand: 'ut', title: 'x', target: 'http://localhost:8080', mode: 'production_read_only', viewport: 'mobile', scheduled_at: new Date(now).toISOString(), timeout_seconds: 60, estimated_cost_usd: 0 } as const;
const task = (kind: Task['kind'], extra: Partial<Task> = {}): Task => ({ ...base, kind, id: 'task-1', state: 'queued', attempt: 0, next_at: now, ...extra });

describe('Browser workforce assignments', () => {
  it('covers all eight requested assignments with a supported worker kind', () => {
    expect(WORKFORCE).toHaveLength(8);
    for (const a of WORKFORCE) expect(BROWSER_KINDS).toContain(a.kind);
  });
  it('a passed run has evidence, no error report and needs no approval', () => {
    const t = task('visual', { state: 'running', lease: { id: 'lease-1', worker_id: 'mock-worker', expires_at: now + 60000 } });
    const r = toRecord({ ...t, state: 'completed', result: mockResult(t, now) });
    expect(r.evidence.length).toBeGreaterThan(0); expect(r.error_report).toBeNull(); expect(r.approval_satisfied).toBe(true);
  });
  it('a defect produces an error report naming failed checks', () => {
    const t = task('regression', { lease: { id: 'lease-1', worker_id: 'mock-worker', expires_at: now + 60000 } });
    const res = mockResult(t, now); res.outcome = 'defect'; res.checks[0].passed = false;
    expect(toRecord({ ...t, state: 'human_review', result: res }).error_report).toContain(res.checks[0].name);
  });
  it('dead-lettered tasks report the failure', () => { expect(toRecord(task('uptime', { state: 'failed', attempt: 5 })).error_report).toContain('5 attempts'); });
  it('Shopify and supplier work stay unapproved until the owner approves', () => {
    expect(toRecord(task('shopify')).approval_satisfied).toBe(false);
    expect(toRecord(task('supplier')).approval_satisfied).toBe(false);
    expect(toRecord(task('supplier'), 'owner').approval_satisfied).toBe(true);
  });
  it('lists every missing activation prerequisite', () => {
    expect(activationBlockers({ allowlistedOrigins: [], isolatedOrigins: [], stagingVerified: false }, { makeWebhookConfigured: false, shopifyConnected: false, workerSigningKeyConfigured: false })).toHaveLength(4);
  });
  it('Make.com payload carries hashes and status only, with a stable idempotency key', () => {
    const p = makePayload(toRecord(task('errors', { state: 'failed', attempt: 5 })));
    expect(p.idempotency_key).toBe('task-1:failed:5'); expect(JSON.stringify(p)).not.toMatch(/target|localhost/);
  });
});
