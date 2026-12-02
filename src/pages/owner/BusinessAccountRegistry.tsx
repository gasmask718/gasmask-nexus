import { useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Loader2, Plus, Download, Upload, KeyRound, ShieldCheck } from 'lucide-react';
import { toast } from 'sonner';
import ReadOnlyWorkerCheck from '@/components/owner/ReadOnlyWorkerCheck';
import type { Tables } from '@/integrations/supabase/types';
import {
  AMOUNT_BASES, BILLING_STATUSES, CONNECTION_SOURCES, CONNECTION_STATES,
  billingSummary, buildReminderQueue, label, looksLikeSecret, parseCsv, toCsv,
} from '@/lib/accountRegistry';

type Account = Tables<'business_account_registry'>;
type Evidence = Tables<'business_account_evidence'>;
const KEY = ['business-account-registry'];
const money = (n: number) => `$${n.toFixed(2)}`;

const stateTone = (s: string) =>
  s === 'verified_connected' ? 'bg-primary/15 text-primary'
  : s === 'not_connected' || s === 'not_deployed' ? 'bg-destructive/15 text-destructive'
  : s === 'unknown' ? 'bg-muted text-muted-foreground' : 'bg-accent/30';

export default function BusinessAccountRegistry() {
  const qc = useQueryClient();
  const [search, setSearch] = useState('');
  const [stateFilter, setStateFilter] = useState('all');
  const [billingFilter, setBillingFilter] = useState('all');
  const [editing, setEditing] = useState<Partial<Account> | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const accounts = useQuery({
    queryKey: KEY,
    queryFn: async () => {
      const { data, error } = await supabase.from('business_account_registry').select('*').order('service_name');
      if (error) throw error;
      return data as Account[];
    },
  });
  const evidence = useQuery({
    queryKey: [...KEY, 'evidence'],
    queryFn: async () => {
      const { data, error } = await supabase.from('business_account_evidence').select('*').order('created_at', { ascending: false }).limit(500);
      if (error) throw error;
      return data as Evidence[];
    },
  });

  const rows = accounts.data ?? [];
  const active = rows.filter((r) => !r.archived);
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) =>
      (stateFilter === 'all' || r.connection_state === stateFilter) &&
      (billingFilter === 'all' || r.billing_status === billingFilter) &&
      (!q || [r.service_name, r.business, r.purpose, r.login_email, r.workspace_label, r.next_action].some((v) => v?.toLowerCase().includes(q))));
  }, [rows, search, stateFilter, billingFilter]);
  const reminders = useMemo(() => buildReminderQueue(active), [active]);
  const recovery = active.filter((r) => r.needs_recovery || !r.login_email);
  const bill = billingSummary(active);
  const pending = (evidence.data ?? []).filter((e) => e.status === 'pending');
  const countBy = (k: 'connection_state') => CONNECTION_STATES.map((s) => [s, active.filter((r) => r[k] === s).length] as const).filter(([, n]) => n);

  const save = useMutation({
    mutationFn: async (a: Partial<Account>) => {
      const textFields = ['notes','purpose','next_action','evidence_ref','vault_ref_label','temp_access_note','login_url','recovery_url'] as const;
      if (textFields.some((f) => looksLikeSecret(a[f] as string))) throw new Error('That text looks like a password, key or code. Store only a vault reference label.');
      const payload = { ...a, login_email: a.login_email?.trim() || null, workspace_label: a.workspace_label?.trim() || null };
      delete (payload as Record<string, unknown>).created_at; delete (payload as Record<string, unknown>).updated_at;
      const { error } = a.id
        ? await supabase.from('business_account_registry').update(payload).eq('id', a.id)
        : await supabase.from('business_account_registry').insert(payload as Account);
      if (error) throw error;
    },
    onSuccess: () => { toast.success('Saved'); setEditing(null); qc.invalidateQueries({ queryKey: KEY }); },
    onError: (e: Error) => toast.error(e.message),
  });

  const reviewEvidence = useMutation({
    mutationFn: async ({ id, status }: { id: string; status: 'accepted' | 'rejected' }) => {
      const { data: u } = await supabase.auth.getUser();
      const { error } = await supabase.from('business_account_evidence').update({ status, reviewed_at: new Date().toISOString(), reviewed_by: u.user?.id }).eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: [...KEY, 'evidence'] }),
    onError: (e: Error) => toast.error(e.message),
  });

  const importCsv = useMutation({
    mutationFn: async (file: File) => {
      const parsed = parseCsv(await file.text());
      if (!parsed.length) throw new Error('No rows found');
      const { data, error } = await supabase.rpc('business_account_registry_import', { p_rows: parsed });
      if (error) throw error;
      return data as { inserted: number; updated: number; unknown_email_separate: number; errors: { row: number; error: string }[] };
    },
    onSuccess: (r) => {
      toast.success(`Imported: ${r.inserted} new, ${r.updated} matched existing, ${r.unknown_email_separate} kept separate (unknown email)${r.errors.length ? `, ${r.errors.length} rejected` : ''}`);
      r.errors.slice(0, 5).forEach((e) => toast.error(`Row ${e.row}: ${e.error}`));
      qc.invalidateQueries({ queryKey: KEY });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const exportCsv = () => {
    const blob = new Blob([toCsv(filtered as unknown as Record<string, unknown>[])], { type: 'text/csv' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `account-registry-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click(); URL.revokeObjectURL(a.href);
  };

  if (accounts.error) return <div className="p-6 text-destructive">Could not load the registry: {(accounts.error as Error).message}</div>;

  return (
    <div className="p-3 sm:p-6 space-y-4 max-w-6xl mx-auto">
      <div className="flex flex-wrap items-center gap-2 justify-between">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><KeyRound className="h-6 w-6" /> Account Registry</h1>
          <p className="text-sm text-muted-foreground">Owner only. No passwords, keys or codes are stored here — only vault reference labels.</p>
        </div>
        <div className="flex gap-2 flex-wrap">
          <Button onClick={() => setEditing({ connection_state: 'unknown', connection_source: 'none', billing_status: 'unknown', monthly_cost_basis: 'unknown', balance_basis: 'unknown', currency: 'USD', responsible_role: 'owner' })}><Plus className="h-4 w-4 mr-1" />Add</Button>
          <Button variant="outline" onClick={exportCsv}><Download className="h-4 w-4 mr-1" />CSV</Button>
          <Button variant="outline" disabled={importCsv.isPending} onClick={() => fileRef.current?.click()}>
            {importCsv.isPending ? <Loader2 className="h-4 w-4 mr-1 animate-spin" /> : <Upload className="h-4 w-4 mr-1" />}Import
          </Button>
          <input ref={fileRef} type="file" accept=".csv,text/csv" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) importCsv.mutate(f); e.target.value = ''; }} />
        </div>
      </div>
      <ReadOnlyWorkerCheck />

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <Stat title="Accounts" value={String(active.length)} />
        <Stat title="Need recovery / unknown email" value={String(recovery.length)} />
        <Stat title="Reminders (14 days)" value={String(reminders.length)} />
        <Stat title="Evidence to review" value={String(pending.length)} />
      </div>

      <Card>
        <CardHeader className="pb-2"><CardTitle className="text-base">Billing summary (USD)</CardTitle></CardHeader>
        <CardContent className="grid grid-cols-2 md:grid-cols-5 gap-3 text-sm">
          <div><div className="text-muted-foreground">Confirmed monthly</div><div className="text-lg font-semibold">{money(bill.confirmedMonthly)}</div></div>
          <div><div className="text-muted-foreground">User-reported monthly</div><div className="text-lg">{money(bill.reportedMonthly)}</div></div>
          <div><div className="text-muted-foreground">Historical monthly (not current)</div><div className="text-lg text-muted-foreground">{money(bill.historicalMonthly)}</div></div>
          <div><div className="text-muted-foreground">Confirmed owed</div><div className="text-lg font-semibold">{money(bill.confirmedOutstanding)}</div></div>
          <div><div className="text-muted-foreground">Reported owed (unconfirmed)</div><div className="text-lg text-destructive">{money(bill.reportedOutstanding)}</div></div>
          <div className="col-span-full flex flex-wrap gap-1">
            {countBy('connection_state').map(([s, n]) => <Badge key={s} variant="outline" className={stateTone(s)}>{label(s)}: {n}</Badge>)}
          </div>
        </CardContent>
      </Card>

      <Tabs defaultValue="accounts">
        <TabsList className="w-full overflow-x-auto justify-start">
          <TabsTrigger value="accounts">Accounts</TabsTrigger>
          <TabsTrigger value="reminders">Reminders ({reminders.length})</TabsTrigger>
          <TabsTrigger value="recovery">Recovery ({recovery.length})</TabsTrigger>
          <TabsTrigger value="evidence">Evidence ({pending.length})</TabsTrigger>
        </TabsList>

        <TabsContent value="accounts" className="space-y-3">
          <div className="flex flex-col sm:flex-row gap-2">
            <Input placeholder="Search service, business, email…" value={search} onChange={(e) => setSearch(e.target.value)} />
            <Select value={stateFilter} onChange={setStateFilter} options={['all', ...CONNECTION_STATES]} />
            <Select value={billingFilter} onChange={setBillingFilter} options={['all', ...BILLING_STATUSES]} />
          </div>
          {accounts.isLoading ? <Loader2 className="h-6 w-6 animate-spin" /> : filtered.map((r) => (
            <Card key={r.id} className={`cursor-pointer ${r.archived ? 'opacity-50' : ''}`} onClick={() => setEditing(r)}>
              <CardContent className="p-3 space-y-1">
                <div className="flex flex-wrap items-center gap-2 justify-between">
                  <div className="font-semibold">{r.service_name}{r.business ? <span className="text-muted-foreground font-normal"> · {r.business}</span> : null}</div>
                  <div className="flex gap-1 flex-wrap">
                    <Badge variant="outline" className={stateTone(r.connection_state)}>{label(r.connection_state)}</Badge>
                    <Badge variant="outline">{label(r.billing_status)}</Badge>
                  </div>
                </div>
                <div className="text-sm text-muted-foreground">
                  {r.login_email ?? <span className="italic">email unknown</span>}{r.workspace_label ? ` · ${r.workspace_label}` : ''} · source: {label(r.connection_source)}
                </div>
                {(r.monthly_cost != null || r.outstanding_balance != null) && (
                  <div className="text-sm">
                    {r.monthly_cost != null && <span>{money(Number(r.monthly_cost))}/mo ({label(r.monthly_cost_basis)}) </span>}
                    {r.outstanding_balance != null && <span className="text-destructive">owes {money(Number(r.outstanding_balance))} ({label(r.balance_basis)})</span>}
                  </div>
                )}
                {r.next_action && <div className="text-sm">Next: {r.next_action}</div>}
              </CardContent>
            </Card>
          ))}
        </TabsContent>

        <TabsContent value="reminders" className="space-y-2">
          <p className="text-sm text-muted-foreground">Queue only — no notifications are sent.</p>
          {reminders.length === 0 && <p className="text-sm">Nothing due in the next 14 days.</p>}
          {reminders.map((m) => (
            <Card key={m.id + m.kind}><CardContent className="p-3 flex justify-between gap-2 text-sm">
              <span className="font-medium">{m.service_name}</span>
              <span className={m.daysLeft != null && m.daysLeft <= 3 ? 'text-destructive' : ''}>
                {m.kind === 'renewal' ? 'Renewal' : 'Temporary access'} — {m.due ? `${m.due.slice(0, 10)} (${m.daysLeft! < 0 ? `${-m.daysLeft!}d overdue` : `${m.daysLeft}d left`})` : 'expiry unknown — confirm date'}
              </span>
            </CardContent></Card>
          ))}
        </TabsContent>

        <TabsContent value="recovery" className="space-y-2">
          {recovery.map((r) => (
            <Card key={r.id} className="cursor-pointer" onClick={() => setEditing(r)}><CardContent className="p-3 text-sm">
              <div className="font-medium">{r.service_name}</div>
              <div className="text-muted-foreground">{r.needs_recovery ? 'Recovery needed' : 'Login email unknown'}{r.recovery_url ? ' · recovery link on file' : ''}</div>
              {r.next_action && <div>Next: {r.next_action}</div>}
            </CardContent></Card>
          ))}
        </TabsContent>

        <TabsContent value="evidence" className="space-y-3">
          <EvidenceForm accounts={active} onSaved={() => qc.invalidateQueries({ queryKey: [...KEY, 'evidence'] })} />
          {(evidence.data ?? []).map((e) => (
            <Card key={e.id}><CardContent className="p-3 text-sm space-y-1">
              <div className="flex justify-between gap-2">
                <span className="font-medium">{rows.find((r) => r.id === e.account_id)?.service_name ?? 'Unlinked'} · {label(e.source)}</span>
                <Badge variant="outline">{e.status}</Badge>
              </div>
              <div>{e.summary}</div>
              <div className="text-muted-foreground">{e.observed_at ? `Observed ${e.observed_at}` : ''}{e.source_ref ? ` · ref ${e.source_ref}` : ''}</div>
              {e.status === 'pending' && (
                <div className="flex gap-2 pt-1">
                  <Button size="sm" disabled={reviewEvidence.isPending} onClick={() => reviewEvidence.mutate({ id: e.id, status: 'accepted' })}><ShieldCheck className="h-4 w-4 mr-1" />Accept</Button>
                  <Button size="sm" variant="outline" disabled={reviewEvidence.isPending} onClick={() => reviewEvidence.mutate({ id: e.id, status: 'rejected' })}>Reject</Button>
                </div>
              )}
            </CardContent></Card>
          ))}
        </TabsContent>
      </Tabs>

      <Dialog open={!!editing} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto">
          <DialogHeader><DialogTitle>{editing?.id ? editing.service_name : 'New account'}</DialogTitle></DialogHeader>
          {editing && <AccountForm value={editing} onChange={setEditing} saving={save.isPending} onSave={() => save.mutate(editing)} />}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Stat({ title, value }: { title: string; value: string }) {
  return <Card><CardContent className="p-3"><div className="text-xs text-muted-foreground">{title}</div><div className="text-2xl font-bold">{value}</div></CardContent></Card>;
}

function Select({ value, onChange, options }: { value: string; onChange: (v: string) => void; options: readonly string[] }) {
  return (
    <select className="h-10 rounded-md border bg-background px-2 text-sm" value={value} onChange={(e) => onChange(e.target.value)}>
      {options.map((o) => <option key={o} value={o}>{label(o)}</option>)}
    </select>
  );
}

function AccountForm({ value, onChange, onSave, saving }: { value: Partial<Account>; onChange: (v: Partial<Account>) => void; onSave: () => void; saving: boolean }) {
  const set = (k: keyof Account, v: unknown) => onChange({ ...value, [k]: v === '' ? null : v });
  const txt = (k: keyof Account, l: string, type = 'text') => (
    <label className="block text-sm">{l}
      <Input type={type} value={(value[k] as string | number | null) ?? ''} onChange={(e) => set(k, type === 'number' && e.target.value !== '' ? Number(e.target.value) : e.target.value)} />
    </label>
  );
  const sel = (k: keyof Account, l: string, opts: readonly string[]) => (
    <label className="block text-sm">{l}<div><Select value={(value[k] as string) ?? opts[opts.length - 1]} onChange={(v) => set(k, v)} options={opts} /></div></label>
  );
  const history = useQuery({
    queryKey: [...KEY, 'history', value.id],
    enabled: !!value.id,
    queryFn: async () => {
      const { data, error } = await supabase.from('business_account_registry_history').select('*').eq('account_id', value.id!).order('changed_at', { ascending: false }).limit(50);
      if (error) throw error;
      return data;
    },
  });
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        {txt('service_name', 'Service *')}{txt('business', 'Business')}
        {txt('purpose', 'Purpose')}{txt('login_email', 'Login email (blank = unknown)', 'email')}
        {txt('workspace_label', 'Workspace / account label')}{txt('responsible_role', 'Responsible role')}
        {txt('login_url', 'Official login link', 'url')}{txt('recovery_url', 'Recovery link', 'url')}
        {sel('connection_state', 'Connection state', CONNECTION_STATES)}{sel('connection_source', 'Where that came from', CONNECTION_SOURCES)}
        {sel('billing_status', 'Billing status', BILLING_STATUSES)}{txt('currency', 'Currency')}
        {txt('monthly_cost', 'Monthly cost', 'number')}{sel('monthly_cost_basis', 'Monthly cost is', AMOUNT_BASES)}
        {txt('outstanding_balance', 'Outstanding balance', 'number')}{sel('balance_basis', 'Balance is', AMOUNT_BASES)}
        {txt('renewal_date', 'Renewal / due date', 'date')}
        <label className="block text-sm">Temporary access expires
          <Input type="datetime-local" value={value.temp_access_expires_at ? value.temp_access_expires_at.slice(0, 16) : ''} onChange={(e) => set('temp_access_expires_at', e.target.value ? new Date(e.target.value).toISOString() : '')} />
        </label>
        {txt('temp_access_note', 'Temporary access note')}
        <label className="block text-sm">Last verified
          <Input type="date" value={value.last_verified_at?.slice(0, 10) ?? ''} onChange={(e) => set('last_verified_at', e.target.value ? new Date(e.target.value).toISOString() : '')} />
        </label>
        {txt('evidence_ref', 'Evidence / source reference')}{txt('vault_ref_label', 'Vault reference label (never the password)')}
      </div>
      {txt('next_action', 'Next action')}
      <label className="block text-sm">Notes<Textarea value={value.notes ?? ''} onChange={(e) => set('notes', e.target.value)} /></label>
      <div className="flex gap-4 text-sm">
        <label className="flex items-center gap-2"><input type="checkbox" checked={!!value.needs_recovery} onChange={(e) => set('needs_recovery', e.target.checked)} />Needs recovery</label>
        <label className="flex items-center gap-2"><input type="checkbox" checked={!!value.archived} onChange={(e) => set('archived', e.target.checked)} />Archived</label>
      </div>
      <Button className="w-full h-12" disabled={saving || !value.service_name?.trim()} onClick={onSave}>{saving && <Loader2 className="h-4 w-4 mr-1 animate-spin" />}Save</Button>
      {value.id && (
        <div className="text-xs space-y-1 border-t pt-2">
          <div className="font-medium text-sm">History</div>
          {(history.data ?? []).map((h) => (
            <div key={h.id}>{new Date(h.changed_at).toLocaleString()} — {h.action}{h.changed_fields ? `: ${Object.keys(h.changed_fields as object).join(', ')}` : ''}</div>
          ))}
        </div>
      )}
    </div>
  );
}

function EvidenceForm({ accounts, onSaved }: { accounts: Account[]; onSaved: () => void }) {
  const [f, setF] = useState({ account_id: '', source: 'manual', summary: '', source_ref: '', observed_at: '' });
  const add = useMutation({
    mutationFn: async () => {
      if (looksLikeSecret(f.summary) || looksLikeSecret(f.source_ref)) throw new Error('That looks like a password, key or code. Paste only a sanitized summary.');
      const { error } = await supabase.from('business_account_evidence').insert({
        account_id: f.account_id || null, source: f.source, summary: f.summary.trim(), source_ref: f.source_ref || null, observed_at: f.observed_at || null,
      });
      if (error) throw error;
    },
    onSuccess: () => { toast.success('Added for review'); setF({ ...f, summary: '', source_ref: '' }); onSaved(); },
    onError: (e: Error) => toast.error(e.message),
  });
  return (
    <Card><CardContent className="p-3 space-y-2">
      <div className="text-sm font-medium">Add sanitized finding (no raw messages, codes or passwords)</div>
      <div className="flex flex-col sm:flex-row gap-2">
        <Select value={f.account_id || 'unlinked'} onChange={(v) => setF({ ...f, account_id: v === 'unlinked' ? '' : v })} options={['unlinked', ...accounts.map((a) => a.id)]} />
        <Select value={f.source} onChange={(v) => setF({ ...f, source: v })} options={['manual', 'gmail', 'whatsapp', 'chatgpt_observation', 'user_report']} />
        <Input type="date" value={f.observed_at} onChange={(e) => setF({ ...f, observed_at: e.target.value })} />
      </div>
      <Textarea maxLength={2000} placeholder="e.g. Invoice email Nov 28 shows $38.36 due" value={f.summary} onChange={(e) => setF({ ...f, summary: e.target.value })} />
      <Input placeholder="Reference (e.g. Gmail subject/date)" value={f.source_ref} onChange={(e) => setF({ ...f, source_ref: e.target.value })} />
      <Button disabled={add.isPending || !f.summary.trim()} onClick={() => add.mutate()}>{add.isPending && <Loader2 className="h-4 w-4 mr-1 animate-spin" />}Add for review</Button>
    </CardContent></Card>
  );
}
