import { describe, expect, it } from 'vitest';
import { randomBytes } from 'node:crypto';
import { BrowserOperations, BrowserRequest, BrowserResult, VIEWPORTS, actionAllowed, allowedTarget, type Principal, type Task } from './browserOperations';
import { mockResult } from './browserOperationsMock';
import { signResult, verifyResult } from '../../../automation-worker/browser-operations/signing';

const now = Date.parse('2026-12-02T00:30:00Z');
const owner: Principal = { id: 'test-owner', authenticated: true, roles: ['owner'], scopes: ['test:ut', 'test:brandaro'] };
const request = { idempotency_key: 'qa-test-123', tenant: 'test', brand: 'ut', title: 'UT fixture', kind: 'journey', target: 'http://localhost:8080', mode: 'production_read_only', viewport: 'mobile', scheduled_at: new Date(now).toISOString(), timeout_seconds: 60, estimated_cost_usd: 0 };
function fixture() {
  const key = randomBytes(32);
  const engine = new BrowserOperations({ allowlistedOrigins: ['http://localhost:8080'], isolatedOrigins: [], stagingVerified: false }, (_id, r, sig) => verifyResult(r, sig, key));
  engine.register(owner, { id: 'mock-worker', provider: 'mock', scopes: ['test:ut'], kinds: ['journey'] });
  return { engine, key };
}
function running(engine: BrowserOperations): Task {
  engine.enqueue(owner, request); const t = engine.lease('mock-worker', now);
  if (!t?.lease) throw new Error('Expected lease');
  engine.start('mock-worker', t.id, t.lease.id, now); return t;
}
describe('Browser Operations offline contract', () => {
  it('denies signed-out task creation', () => { const { engine } = fixture(); expect(() => engine.enqueue({ ...owner, authenticated: false }, request)).toThrow('AUTHORIZATION_DENIED'); });
  it('denies non-operator roles', () => { const { engine } = fixture(); expect(() => engine.enqueue({ ...owner, roles: ['ambassador'] }, request)).toThrow('AUTHORIZATION_DENIED'); });
  it('denies brands outside the authenticated principal scope', () => { const { engine } = fixture(); expect(() => engine.enqueue(owner, { ...request, brand: 'toptier' })).toThrow('AUTHORIZATION_DENIED'); });
  it('does not register an external paid worker without staging', () => { const { engine } = fixture(); expect(() => engine.register(owner, { id: 'external', provider: 'external', kinds: ['journey'], scopes: ['test:ut'] })).toThrow('STAGING_NOT_ISOLATED'); });
  it('rejects real spending even if an owner submits it', () => { expect(BrowserRequest.safeParse({ ...request, estimated_cost_usd: 0.01 }).success).toBe(false); });
  it('rejects credential values in contracts', () => { expect(BrowserRequest.safeParse({ ...request, password: 'test-not-a-real-password' }).success).toBe(false); });
  it('allows exact approved origins only and rejects URL credentials/query data', () => {
    expect(allowedTarget('https://approved.example/path', ['https://approved.example'])).toBe(true);
    for (const url of ['https://approved.example.evil/path', 'https://user:pass@approved.example', 'https://approved.example?token=x', 'http://169.254.169.254']) expect(allowedTarget(url, ['https://approved.example'])).toBe(false);
  });
  it('never allows production submissions or financial/outreach/security/load actions', () => {
    expect(actionAllowed('production_read_only', 'submit', true)).toBe(false);
    for (const action of ['payment', 'refund', 'outreach', 'security_test', 'load_test'] as const) expect(actionAllowed('isolated_test', action, true)).toBe(false);
    expect(actionAllowed('isolated_test', 'submit', false)).toBe(false);
  });
  it('requires verified isolation for transaction-like test jobs', () => { const { engine } = fixture(); expect(() => engine.enqueue(owner, { ...request, mode: 'isolated_test' })).toThrow('STAGING_NOT_ISOLATED'); });
  it('replays creation within a tenant/brand without duplicate tasks', () => { const { engine } = fixture(); const a = engine.enqueue(owner, request); const b = engine.enqueue(owner, request); expect(b.id).toBe(a.id); expect(engine.list(owner)).toHaveLength(1); });
  it('keeps identical keys separate across authorized brands', () => { const { engine } = fixture(); engine.enqueue(owner, request); engine.enqueue(owner, { ...request, brand: 'brandaro' }); expect(engine.list(owner)).toHaveLength(2); });
  it('does not lease a scheduled future task', () => { const { engine } = fixture(); engine.enqueue(owner, { ...request, scheduled_at: new Date(now + 3600000).toISOString() }); expect(engine.lease('mock-worker', now)).toBeNull(); });
  it('gives only one worker lease per queued task', () => { const { engine } = fixture(); running(engine); expect(engine.lease('mock-worker', now)).toBeNull(); });
  it('never calls a submitted request completed', () => { const { engine } = fixture(); const t = engine.enqueue(owner, request); expect(t.state).toBe('queued'); expect(t.result).toBeUndefined(); });
  it('rejects another worker using an existing lease', () => { const { engine } = fixture(); const t = running(engine); expect(() => engine.start('intruder', t.id, t.lease?.id ?? '', now)).toThrow('LEASE_DENIED'); });
  it('requires cryptographically signed results and rejects tampering', () => { const { engine, key } = fixture(); const r = mockResult(running(engine), now); const sig = signResult(r, key); expect(() => engine.submit({ ...r, outcome: 'defect' }, sig, now)).toThrow('INVALID_SIGNATURE'); expect(engine.submit(r, sig, now).state).toBe('completed'); });
  it('requires screenshots, traces, outcomes and error evidence', () => { const { engine, key } = fixture(); const r = mockResult(running(engine), now); r.evidence = r.evidence.filter(e => e.type !== 'trace'); expect(() => engine.submit(r, signResult(r, key), now)).toThrow('EVIDENCE_INCOMPLETE'); });
  it('never accepts failing checks as successful completion', () => { const { engine, key } = fixture(); const r = mockResult(running(engine), now); r.checks[0].passed = false; expect(() => engine.submit(r, signResult(r, key), now)).toThrow('FALSE_COMPLETION'); });
  it('rejects unsigned/public/path-traversal or unsanitized evidence references', () => { const r = mockResult({ ...request, id: 'task-1', state: 'leased', attempt: 0, next_at: now, lease: { id: 'lease-1', worker_id: 'mock-worker', expires_at: now + 60000 } } as Task, now); for (const path of ['https://public.example/a.png', '../other/a.png', '/absolute/a.png']) expect(BrowserResult.safeParse({ ...r, evidence: [{ ...r.evidence[0], path }] }).success).toBe(false); expect(BrowserResult.safeParse({ ...r, evidence: [{ ...r.evidence[0], sanitized: false }] }).success).toBe(false); });
  it('denies evidence belonging to another tenant/job', () => { const { engine, key } = fixture(); const r = mockResult(running(engine), now); r.evidence[0].path = 'other/ut/task/a.png'; expect(() => engine.submit(r, signResult(r, key), now)).toThrow('EVIDENCE_SCOPE_OR_TIME_DENIED'); });
  it('replays identical signed results but rejects conflicting IDs', () => { const { engine, key } = fixture(); const r = mockResult(running(engine), now); const sig = signResult(r, key); engine.submit(r, sig, now); expect(engine.submit(r, sig, now).state).toBe('completed'); const other = { ...r, outcome: 'blocked' as const }; expect(() => engine.submit(other, signResult(other, key), now)).toThrow('RESULT_REPLAY_CONFLICT'); });
  it('recovers an expired lease with the shared 60-second retry delay', () => { const { engine } = fixture(); running(engine); engine.reap(now + 60000); expect(engine.list(owner)[0].state).toBe('retry_wait'); expect(engine.list(owner)[0].next_at).toBe(now + 120000); expect(engine.lease('mock-worker', now + 119999)).toBeNull(); expect(engine.lease('mock-worker', now + 120000)?.state).toBe('leased'); });
  it('requires human review for authentication and revokes the lease', () => { const { engine } = fixture(); const t = running(engine); engine.takeover(owner, t.id, now); expect(engine.list(owner)[0].state).toBe('human_review'); expect(engine.list(owner)[0].lease).toBeUndefined(); });
  it('stops queued and running work without deleting evidence/history', () => { const { engine } = fixture(); running(engine); engine.shutdown(owner, now); expect(engine.list(owner)[0].state).toBe('cancelled'); expect(() => engine.lease('mock-worker', now)).toThrow('EMERGENCY_STOP'); expect(engine.events.some(e => e.event === 'emergency_stop')).toBe(true); });
  it('uses the requested phone width and separate tablet/desktop dimensions', () => { expect(VIEWPORTS.mobile.width).toBe(390); expect(VIEWPORTS.tablet.width).toBe(768); expect(VIEWPORTS.desktop.width).toBe(1280); });
  it('dead-letters after all five shared retries without looping forever', () => {
    const { engine } = fixture(); engine.enqueue(owner, request); let tick = now;
    for (const delay of [60, 300, 1800, 7200, 43200, 0]) {
      const t = engine.lease('mock-worker', tick); expect(t?.state).toBe('leased');
      tick += 60000; engine.reap(tick); tick += delay * 1000;
    }
    expect(engine.list(owner)[0].state).toBe('failed'); expect(engine.lease('mock-worker', tick)).toBeNull();
  });
  it('routes defects to human review rather than completed or auto-repair', () => {
    const { engine, key } = fixture(); const r = mockResult(running(engine), now); r.outcome = 'defect'; r.checks[0].passed = false;
    expect(engine.submit(r, signResult(r, key), now).state).toBe('human_review');
  });
  it('rejects results after the absolute lease timeout', () => {
    const { engine, key } = fixture(); const r = mockResult(running(engine), now);
    expect(() => engine.submit(r, signResult(r, key), now + 60000)).toThrow('LEASE_DENIED');
  });
});