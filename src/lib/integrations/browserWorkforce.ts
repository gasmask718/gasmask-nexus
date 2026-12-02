/** Browser workforce catalog + assignment records on top of BrowserOperations. Offline only: activation needs verified staging. */
import { BROWSER_KINDS, type Policy, type Task } from './browserOperations';

type Kind = typeof BROWSER_KINDS[number];
export type Approval = 'none' | 'owner_before_run' | 'owner_before_isolated_submit' | 'owner_before_credentials';
export type Assignment = { id: string; label: string; kind: Kind; approval: Approval; needsCredentialRef: boolean; makeEvent: string };

export const WORKFORCE: readonly Assignment[] = [
  { id: 'visual-inspection', label: 'Website visual inspection', kind: 'visual', approval: 'none', needsCredentialRef: false, makeEvent: 'browser.visual.finished' },
  { id: 'customer-journey', label: 'Customer journey testing', kind: 'journey', approval: 'owner_before_isolated_submit', needsCredentialRef: false, makeEvent: 'browser.journey.finished' },
  { id: 'shopify-products', label: 'Shopify product verification', kind: 'shopify', approval: 'owner_before_credentials', needsCredentialRef: true, makeEvent: 'browser.shopify.finished' },
  { id: 'supplier-research', label: 'Supplier research', kind: 'supplier', approval: 'owner_before_run', needsCredentialRef: false, makeEvent: 'browser.supplier.finished' },
  { id: 'error-detection', label: 'Website error detection', kind: 'errors', approval: 'none', needsCredentialRef: false, makeEvent: 'browser.errors.finished' },
  { id: 'evidence-collection', label: 'Screenshot and evidence collection', kind: 'evidence', approval: 'none', needsCredentialRef: false, makeEvent: 'browser.evidence.finished' },
  { id: 'regression', label: 'Automated regression testing', kind: 'regression', approval: 'none', needsCredentialRef: false, makeEvent: 'browser.regression.finished' },
  { id: 'app-monitoring', label: 'Business application monitoring', kind: 'uptime', approval: 'none', needsCredentialRef: false, makeEvent: 'browser.monitoring.finished' },
];

export type AssignmentRecord = {
  assignment: string; task_id: string; status: Task['state']; attempts: number;
  execution: { worker_id?: string; lease_id?: string; outcome?: string; checks_passed: number; checks_total: number };
  evidence: { type: string; path: string; sha256: string }[];
  error_report: string | null; approval_required: Approval; approval_satisfied: boolean;
};

export function assignmentFor(kind: Kind) { const a = WORKFORCE.find(w => w.kind === kind); if (!a) throw new Error('UNKNOWN_ASSIGNMENT'); return a; }

/** Every assignment yields status, execution record, evidence, error report and approval state. */
export function toRecord(t: Task, approvedBy?: string): AssignmentRecord {
  const a = assignmentFor(t.kind); const r = t.result;
  const failedChecks = r?.checks.filter(c => !c.passed).map(c => c.name) ?? [];
  const error_report = t.state === 'failed' ? `Dead-lettered after ${t.attempt} attempts`
    : r && r.outcome !== 'passed' ? `${r.outcome}${failedChecks.length ? `: ${failedChecks.join(', ')}` : ''}` : null;
  return {
    assignment: a.id, task_id: t.id, status: t.state, attempts: t.attempt,
    execution: { worker_id: r?.worker_id ?? t.lease?.worker_id, lease_id: r?.lease_id ?? t.lease?.id, outcome: r?.outcome, checks_passed: r?.checks.filter(c => c.passed).length ?? 0, checks_total: r?.checks.length ?? 0 },
    evidence: (r?.evidence ?? []).map(e => ({ type: e.type, path: e.path, sha256: e.sha256 })),
    error_report, approval_required: a.approval, approval_satisfied: a.approval === 'none' || !!approvedBy,
  };
}

/** Real activation gate: lists exactly what is still missing. */
export function activationBlockers(policy: Policy, env: { makeWebhookConfigured: boolean; shopifyConnected: boolean; workerSigningKeyConfigured: boolean }) {
  const b: string[] = [];
  if (!policy.stagingVerified) b.push('Independent staging backend (database, functions, secrets, outbound network) not verified');
  if (!env.workerSigningKeyConfigured) b.push('Browser worker signing key not provisioned');
  if (!env.makeWebhookConfigured) b.push('Make.com scenario webhook for browser results not provided (only the grants hook exists)');
  if (!env.shopifyConnected) b.push('Shopify store connection needed for product verification');
  return b;
}

/** Make.com payload: ids, status and evidence hashes only — no page content, credentials or personal data. */
export function makePayload(rec: AssignmentRecord) {
  const a = WORKFORCE.find(w => w.id === rec.assignment)!;
  return { event: a.makeEvent, idempotency_key: `${rec.task_id}:${rec.status}:${rec.attempts}`, task_id: rec.task_id, status: rec.status, outcome: rec.execution.outcome ?? null, evidence_sha256: rec.evidence.map(e => e.sha256), error_report: rec.error_report };
}
