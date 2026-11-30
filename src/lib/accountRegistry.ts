// Pure helpers for the owner-only Business Account Registry.
export const CONNECTION_STATES = ['verified_connected','installed','user_reported','historical_observation','not_connected','not_deployed','in_progress','unknown'] as const;
export const CONNECTION_SOURCES = ['os_backend_tested','chatgpt_observation','user_report','manual_evidence','none'] as const;
export const BILLING_STATUSES = ['active','free','trial','past_due','temporary_restored','inactive','exhausted','unknown'] as const;
export const AMOUNT_BASES = ['confirmed','historical','user_reported','unknown'] as const;

export const CSV_COLUMNS = ['service_name','business','purpose','login_email','workspace_label','login_url','recovery_url','connection_state','connection_source','billing_status','monthly_cost','monthly_cost_basis','outstanding_balance','balance_basis','currency','renewal_date','responsible_role','evidence_ref','vault_ref_label','next_action','notes'] as const;

export const label = (s?: string | null) => (s ? s.replace(/_/g, ' ') : 'unknown');

const SECRET_RE = [
  /(password|passwd|pwd|otp|one[- ]time code|api[_ -]?key|secret|token|bearer)\s*[:=]/i,
  /(sk-[A-Za-z0-9_-]{16,}|sk_live_[A-Za-z0-9]{8,}|ghp_[A-Za-z0-9]{20,}|AIza[0-9A-Za-z_-]{30,}|xox[abp]-[A-Za-z0-9-]{10,}|AKIA[0-9A-Z]{16}|eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.)/,
];
export function looksLikeSecret(t?: string | null): boolean {
  return !!t && SECRET_RE.some((r) => r.test(t));
}

export function dedupeKey(r: { service_name: string; workspace_label?: string | null; login_email?: string | null }): string | null {
  const e = (r.login_email ?? '').trim().toLowerCase();
  if (!e || ['unknown','n/a','na','?','tbd'].includes(e)) return null; // unknown emails never merge
  return `${r.service_name.trim().toLowerCase()}|${(r.workspace_label ?? '').trim().toLowerCase()}|${e}`;
}

export interface ReminderInput { id: string; service_name: string; renewal_date?: string | null; temp_access_expires_at?: string | null; temp_access_note?: string | null; billing_status?: string; archived?: boolean }
export interface Reminder { id: string; service_name: string; kind: 'renewal' | 'temp_access' | 'temp_access_unknown_expiry'; due: string | null; daysLeft: number | null }

export function buildReminderQueue(rows: ReminderInput[], now = new Date(), windowDays = 14): Reminder[] {
  const out: Reminder[] = [];
  const day = 86400000;
  for (const r of rows) {
    if (r.archived) continue;
    if (r.renewal_date) {
      const d = Math.ceil((new Date(r.renewal_date + 'T00:00:00').getTime() - now.getTime()) / day);
      if (d <= windowDays) out.push({ id: r.id, service_name: r.service_name, kind: 'renewal', due: r.renewal_date, daysLeft: d });
    }
    if (r.temp_access_expires_at) {
      const d = Math.ceil((new Date(r.temp_access_expires_at).getTime() - now.getTime()) / day);
      if (d <= windowDays) out.push({ id: r.id, service_name: r.service_name, kind: 'temp_access', due: r.temp_access_expires_at, daysLeft: d });
    } else if (r.billing_status === 'temporary_restored' || r.temp_access_note) {
      out.push({ id: r.id, service_name: r.service_name, kind: 'temp_access_unknown_expiry', due: null, daysLeft: null });
    }
  }
  return out.sort((a, b) => (a.daysLeft ?? -999) - (b.daysLeft ?? -999));
}

export function billingSummary(rows: { monthly_cost?: number | null; monthly_cost_basis?: string; outstanding_balance?: number | null; balance_basis?: string; currency?: string; archived?: boolean }[]) {
  const s = { confirmedMonthly: 0, historicalMonthly: 0, reportedMonthly: 0, confirmedOutstanding: 0, reportedOutstanding: 0 };
  for (const r of rows) {
    if (r.archived || (r.currency && r.currency !== 'USD')) continue;
    const m = Number(r.monthly_cost ?? 0), o = Number(r.outstanding_balance ?? 0);
    if (r.monthly_cost_basis === 'confirmed') s.confirmedMonthly += m;
    else if (r.monthly_cost_basis === 'historical') s.historicalMonthly += m;
    else if (r.monthly_cost_basis === 'user_reported') s.reportedMonthly += m;
    if (r.balance_basis === 'confirmed') s.confirmedOutstanding += o;
    else if (r.balance_basis === 'user_reported' || r.balance_basis === 'historical') s.reportedOutstanding += o;
  }
  return s;
}

function csvCell(v: unknown): string {
  let s = v == null ? '' : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; // block spreadsheet formula injection
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
export function toCsv(rows: Record<string, unknown>[]): string {
  return [CSV_COLUMNS.join(','), ...rows.map((r) => CSV_COLUMNS.map((c) => csvCell(r[c])).join(','))].join('\n');
}

export function parseCsv(text: string): Record<string, string>[] {
  const rows: string[][] = []; let cur: string[] = []; let f = ''; let q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; }
    else if (c === '"') q = true;
    else if (c === ',') { cur.push(f); f = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; cur.push(f); rows.push(cur); cur = []; f = ''; }
    else f += c;
  }
  if (f || cur.length) { cur.push(f); rows.push(cur); }
  const nonEmpty = rows.filter((r) => r.some((x) => x.trim()));
  if (!nonEmpty.length) return [];
  const head = nonEmpty[0].map((h) => h.trim().toLowerCase());
  const allowed = new Set<string>(CSV_COLUMNS);
  return nonEmpty.slice(1).map((r) => {
    const o: Record<string, string> = {};
    head.forEach((h, i) => { if (allowed.has(h)) o[h] = (r[i] ?? '').trim().replace(/^'(?=[=+\-@])/, ''); });
    return o;
  });
}
