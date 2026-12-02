/** Offline reference implementation. Principals/verifiers must come from a trusted server adapter, never client claims. */
import { z } from 'zod';
import { nextRetry } from './contracts';

export const BROWSER_KINDS = ['journey', 'visual', 'research', 'supplier', 'uptime', 'regression', 'shopify', 'errors', 'evidence'] as const;
export const VIEWPORTS = { desktop: { width: 1280, height: 1800 }, tablet: { width: 768, height: 1024 }, mobile: { width: 390, height: 844 } } as const;
const identifier = z.string().regex(/^[a-zA-Z0-9_-]{1,128}$/);
const privatePath = z.string().min(1).max(512).refine(p => !p.startsWith('/') && !p.includes('..') && !p.includes('://') && /^[a-zA-Z0-9_./-]+$/.test(p), 'private relative path required');
export const BrowserRequest = z.object({
  idempotency_key: z.string().min(8).max(128), tenant: identifier, brand: identifier,
  title: z.string().min(1).max(160), kind: z.enum(BROWSER_KINDS),
  target: z.string().url().max(1024), mode: z.enum(['production_read_only', 'isolated_test']),
  viewport: z.enum(['desktop', 'tablet', 'mobile']),
  scheduled_at: z.string().datetime(), timeout_seconds: z.number().int().min(10).max(300),
  estimated_cost_usd: z.literal(0), credential_reference: identifier.optional(),
}).strict();
export type BrowserRequest = Required<Omit<z.infer<typeof BrowserRequest>, 'credential_reference'>> & { credential_reference?: string };
export type Principal = { id: string; authenticated: boolean; roles: readonly string[]; scopes: readonly string[] };
export type BrowserState = 'queued' | 'leased' | 'running' | 'human_review' | 'retry_wait' | 'completed' | 'failed' | 'cancelled';
export const Evidence = z.object({
  type: z.enum(['screenshot', 'trace', 'test_report', 'error_log']), path: privatePath,
  sha256: z.string().regex(/^[a-f0-9]{64}$/), captured_at: z.string().datetime(),
  sanitized: z.literal(true),
}).strict();
export const BrowserResult = z.object({
  result_id: identifier, task_id: identifier, worker_id: identifier, lease_id: identifier,
  tenant: identifier, brand: identifier, issued_at: z.string().datetime(),
  outcome: z.enum(['passed', 'defect', 'blocked', 'transient_failure']),
  checks: z.array(z.object({ name: z.string().min(1).max(100), passed: z.boolean() }).strict()).min(1).max(100),
  evidence: z.array(Evidence).min(1).max(30),
}).strict();
export type BrowserResult = Required<z.infer<typeof BrowserResult>>;
export type Task = BrowserRequest & { id: string; state: BrowserState; attempt: number; next_at: number; lease?: { id: string; worker_id: string; expires_at: number }; result?: BrowserResult };
export type Worker = { id: string; provider: 'mock' | 'playwright' | 'external'; scopes: string[]; kinds: typeof BROWSER_KINDS[number][] };
export type Policy = { allowlistedOrigins: readonly string[]; isolatedOrigins: readonly string[]; stagingVerified: boolean };
export const scopeOf = (v: { tenant: string; brand: string }) => `${v.tenant}:${v.brand}`;
function assertOperator(p: Principal, scope?: string) {
  if (!p.authenticated || !p.roles.some(r => ['owner', 'admin'].includes(r)) || (scope && !p.scopes.includes(scope))) throw new Error('AUTHORIZATION_DENIED');
}
export function allowedTarget(target: string, origins: readonly string[]) {
  try {
    const u = new URL(target);
    return !u.username && !u.password && !u.search && !u.hash && origins.includes(u.origin) &&
      (u.protocol === 'https:' || (u.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(u.hostname)));
  } catch { return false; }
}
/** Page text is data only; workers accept declarative checks, never page-suggested commands. */
export function actionAllowed(mode: BrowserRequest['mode'], action: 'navigate' | 'inspect' | 'screenshot' | 'submit' | 'payment' | 'refund' | 'outreach' | 'security_test' | 'load_test', stagingVerified: boolean) {
  if (['payment', 'refund', 'outreach', 'security_test', 'load_test'].includes(action)) return false;
  return ['navigate', 'inspect', 'screenshot'].includes(action) || (mode === 'isolated_test' && stagingVerified && action === 'submit');
}

/** In-memory model only: no backend, timers, storage or external worker activation. */
export class BrowserOperations {
  private tasks = new Map<string, Task>();
  private workers = new Map<string, Worker>();
  private idempotency = new Map<string, string>();
  private receipts = new Map<string, string>();
  private sequence = 0;
  private stopped = false;
  readonly events: { at: number; task_id?: string; event: string }[] = [];
  constructor(private policy: Policy, private verify: (workerId: string, result: BrowserResult, signature: string) => boolean) {}
  register(p: Principal, worker: Worker) {
    assertOperator(p);
    if (!worker.id || !worker.scopes.length || worker.scopes.some(s => !p.scopes.includes(s))) throw new Error('WORKER_SCOPE_DENIED');
    if (worker.provider !== 'mock' && !this.policy.stagingVerified) throw new Error('STAGING_NOT_ISOLATED');
    if (this.workers.has(worker.id)) throw new Error('WORKER_ALREADY_REGISTERED');
    this.workers.set(worker.id, structuredClone(worker));
  }
  enqueue(p: Principal, input: unknown): Task {
    const r = BrowserRequest.parse(input) as BrowserRequest;
    assertOperator(p, scopeOf(r));
    if (this.stopped) throw new Error('EMERGENCY_STOP');
    if (!allowedTarget(r.target, this.policy.allowlistedOrigins)) throw new Error('TARGET_NOT_ALLOWLISTED');
    if (r.mode === 'isolated_test' && (!this.policy.stagingVerified || !allowedTarget(r.target, this.policy.isolatedOrigins))) throw new Error('STAGING_NOT_ISOLATED');
    const key = `${scopeOf(r)}:${r.idempotency_key}`;
    const priorId = this.idempotency.get(key);
    if (priorId) return this.read(priorId);
    const task: Task = { ...r, id: `browser-task-${++this.sequence}`, state: 'queued', attempt: 0, next_at: Date.parse(r.scheduled_at) };
    this.tasks.set(task.id, task); this.idempotency.set(key, task.id);
    this.events.push({ at: Date.now(), task_id: task.id, event: 'queued' });
    return structuredClone(task);
  }
  private read(id: string): Task { const t = this.tasks.get(id); if (!t) throw new Error('TASK_NOT_FOUND'); return structuredClone(t); }
  list(p: Principal): Task[] { assertOperator(p); return [...this.tasks.values()].filter(t => p.scopes.includes(scopeOf(t))).map(t => structuredClone(t)); }
  lease(workerId: string, now: number): Task | null {
    if (this.stopped) throw new Error('EMERGENCY_STOP');
    const w = this.workers.get(workerId); if (!w) throw new Error('WORKER_NOT_REGISTERED');
    this.reap(now);
    const t = [...this.tasks.values()].find(t => ['queued', 'retry_wait'].includes(t.state) && t.next_at <= now && w.scopes.includes(scopeOf(t)) && w.kinds.includes(t.kind));
    if (!t) return null;
    t.state = 'leased'; t.lease = { id: `lease-${++this.sequence}`, worker_id: workerId, expires_at: now + t.timeout_seconds * 1000 };
    this.events.push({ at: now, task_id: t.id, event: 'leased' });
    return structuredClone(t);
  }
  start(workerId: string, taskId: string, leaseId: string, now: number) {
    const t = this.owned(workerId, taskId, leaseId, now);
    if (t.state !== 'leased') throw new Error('INVALID_TRANSITION');
    t.state = 'running';
  }
  private owned(workerId: string, id: string, leaseId: string, now: number) {
    if (this.stopped) throw new Error('EMERGENCY_STOP');
    const t = this.tasks.get(id);
    if (!t || !['leased', 'running'].includes(t.state) || t.lease?.id !== leaseId || t.lease.worker_id !== workerId || t.lease.expires_at <= now) throw new Error('LEASE_DENIED');
    return t;
  }
  submit(input: unknown, signature: string, now: number) {
    const r = BrowserResult.parse(input) as BrowserResult;
    if (this.stopped) throw new Error('EMERGENCY_STOP');
    if (!this.verify(r.worker_id, r, signature)) throw new Error('INVALID_SIGNATURE');
    const receiptKey = `${r.worker_id}:${r.result_id}`;
    const canonical = JSON.stringify(r);
    const prior = this.receipts.get(receiptKey);
    if (prior) { if (prior !== canonical) throw new Error('RESULT_REPLAY_CONFLICT'); return this.read(r.task_id); }
    const t = this.owned(r.worker_id, r.task_id, r.lease_id, now);
    if (t.state !== 'running') throw new Error('INVALID_TRANSITION');
    if (scopeOf(t) !== scopeOf(r) || Math.abs(now - Date.parse(r.issued_at)) > 300_000) throw new Error('RESULT_SCOPE_OR_TIME_DENIED');
    const start = t.lease ? t.lease.expires_at - t.timeout_seconds * 1000 : now;
    if (r.evidence.some(e => Date.parse(e.captured_at) < start || Date.parse(e.captured_at) > now || !e.path.startsWith(`${t.tenant}/${t.brand}/${t.id}/`))) throw new Error('EVIDENCE_SCOPE_OR_TIME_DENIED');
    const types = new Set(r.evidence.map(e => e.type));
    if (!types.has('screenshot') || !types.has('test_report') || !types.has('trace') || !types.has('error_log')) throw new Error('EVIDENCE_INCOMPLETE');
    if (r.outcome === 'passed' && !r.checks.every(c => c.passed)) throw new Error('FALSE_COMPLETION');
    t.result = r; this.receipts.set(receiptKey, canonical);
    if (r.outcome === 'transient_failure') this.retry(t, now);
    else { t.state = r.outcome === 'passed' ? 'completed' : 'human_review'; delete t.lease; }
    this.events.push({ at: now, task_id: t.id, event: t.state });
    return structuredClone(t);
  }
  private retry(t: Task, now: number) {
    const retry = nextRetry(t.attempt++);
    t.state = retry.deadLetter ? 'failed' : 'retry_wait';
    t.next_at = 'delaySeconds' in retry ? now + retry.delaySeconds * 1000 : now;
    delete t.lease;
  }
  reap(now: number) { for (const t of this.tasks.values()) if (['leased', 'running'].includes(t.state) && t.lease && t.lease.expires_at <= now) this.retry(t, now); }
  takeover(p: Principal, id: string, now: number) {
    const t = this.tasks.get(id); if (!t) throw new Error('TASK_NOT_FOUND'); assertOperator(p, scopeOf(t));
    if (!['leased', 'running'].includes(t.state)) throw new Error('INVALID_TRANSITION');
    t.state = 'human_review'; delete t.lease; this.events.push({ at: now, task_id: id, event: 'authentication_takeover' });
  }
  shutdown(p: Principal, now: number) {
    assertOperator(p); this.stopped = true;
    for (const t of this.tasks.values()) if (!['completed', 'failed', 'cancelled', 'human_review'].includes(t.state)) { t.state = 'cancelled'; delete t.lease; }
    this.events.push({ at: now, event: 'emergency_stop' });
  }
}