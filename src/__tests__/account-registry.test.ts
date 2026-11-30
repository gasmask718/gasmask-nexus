import { describe, it, expect } from 'vitest';
import { dedupeKey, looksLikeSecret, buildReminderQueue, billingSummary, toCsv, parseCsv } from '@/lib/accountRegistry';

describe('account registry rules', () => {
  it('dedupes on service + workspace + email, case-insensitive', () => {
    expect(dedupeKey({ service_name: 'Make.com', workspace_label: 'Main', login_email: 'A@x.com' }))
      .toBe(dedupeKey({ service_name: 'make.com ', workspace_label: 'main', login_email: 'a@x.com' }));
  });
  it('never merges unknown emails', () => {
    expect(dedupeKey({ service_name: 'n8n', login_email: null })).toBeNull();
    expect(dedupeKey({ service_name: 'n8n', login_email: 'unknown' })).toBeNull();
  });
  it('flags secret-looking text', () => {
    expect(looksLikeSecret('password: hunter2')).toBe(true);
    expect(looksLikeSecret('key sk-abcdefghijklmnopqrstu')).toBe(true);
    expect(looksLikeSecret('Stored in vault as "fal main"')).toBe(false);
  });
  it('queues renewals inside the window and unknown temp-access expiry', () => {
    const now = new Date('2026-11-30T12:00:00Z');
    const q = buildReminderQueue([
      { id: '1', service_name: 'A', renewal_date: '2026-12-05' },
      { id: '2', service_name: 'B', renewal_date: '2027-03-01' },
      { id: '3', service_name: 'Google Workspace', billing_status: 'temporary_restored' },
    ], now);
    expect(q.map((r) => r.id).sort()).toEqual(['1', '3']);
    expect(q.find((r) => r.id === '3')!.kind).toBe('temp_access_unknown_expiry');
  });
  it('keeps confirmed and historical amounts apart', () => {
    const s = billingSummary([
      { monthly_cost: 43.44, monthly_cost_basis: 'historical' },
      { outstanding_balance: 38.36, balance_basis: 'user_reported' },
      { monthly_cost: 10, monthly_cost_basis: 'confirmed' },
    ]);
    expect(s.confirmedMonthly).toBe(10);
    expect(s.historicalMonthly).toBeCloseTo(43.44);
    expect(s.confirmedOutstanding).toBe(0);
    expect(s.reportedOutstanding).toBeCloseTo(38.36);
  });
  it('round-trips CSV, drops unknown columns and neutralizes formulas', () => {
    const csv = toCsv([{ service_name: 'X', notes: '=HYPERLINK("bad")', password: 'nope' }]);
    expect(csv).not.toContain('nope');
    const back = parseCsv(csv + '\n');
    expect(back[0].service_name).toBe('X');
    expect(back[0].notes).toBe('=HYPERLINK("bad")');
    expect(csv).toContain(`"'=HYPERLINK(""bad"")"`);
  });
});
