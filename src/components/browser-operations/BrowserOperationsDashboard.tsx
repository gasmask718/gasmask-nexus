import { useState } from 'react';
import { Monitor, Play, OctagonX, ShieldCheck, Smartphone, Tablet, FileCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { createMockOperations, mockResult } from '@/lib/integrations/browserOperationsMock';
import type { BrowserRequest, Principal, Task } from '@/lib/integrations/browserOperations';

const assignments = [
  ['Unforgettable Times', 'ut', 'Marketplace journeys'], ['Shopify gift shop', 'shopify', 'Desktop and mobile inspection'],
  ['AutoDS', 'autods', 'Product and supplier verification'], ['Brandaro', 'brandaro', 'Website quality review'],
  ['TopTier', 'toptier', 'Booking journey'], ['Dynasty OS', 'dynasty_os', 'Internal functionality'],
] as const;
const principal: Principal = { id: 'local-fixture', authenticated: true, roles: ['owner'], scopes: assignments.map(a => `local:${a[1]}`) };

/** Unmounted local mock dashboard. This principal is a fixture, not an authentication mechanism. */
export default function BrowserOperationsDashboard() {
  const [engine] = useState(() => createMockOperations(principal));
  const [tasks, setTasks] = useState<Task[]>([]);
  const [viewport, setViewport] = useState<BrowserRequest['viewport']>('mobile');
  const [error, setError] = useState('');
  const [stopped, setStopped] = useState(false);
  const [selected, setSelected] = useState<Task | null>(null);
  function run(action: () => void) { try { action(); setTasks(engine.list(principal)); setError(''); } catch (e) { setError(e instanceof Error ? e.message : String(e)); } }
  function queue(title: string, brand: string) { run(() => { engine.enqueue(principal, { idempotency_key: `${brand}-${viewport}`, tenant: 'local', brand, title,
    kind: brand === 'autods' ? 'supplier' : 'journey', target: 'http://localhost:8080', mode: 'production_read_only', viewport,
    scheduled_at: new Date().toISOString(), timeout_seconds: 60, estimated_cost_usd: 0 }); }); }
  function process() { run(() => { const t = engine.lease('mock-worker', Date.now()); if (!t?.lease) return;
    engine.start('mock-worker', t.id, t.lease.id, Date.now()); engine.submit(mockResult(t, Date.now()), 'LOCAL_MOCK_ONLY', Date.now()); }); }
  return <main className="min-h-screen bg-background text-foreground p-4 md:p-8 max-w-6xl mx-auto">
    <header className="border-b border-border pb-5 flex flex-wrap justify-between gap-4">
      <div><div className="flex items-center gap-2 text-warning text-sm"><ShieldCheck className="w-4 h-4"/>Local mock · No live connections</div><h1 className="text-3xl font-semibold mt-2">Browser Operations</h1><p className="text-muted-foreground mt-2">Dynasty OS / Workforce / Quality assurance</p></div>
      <Button variant="destructive" disabled={stopped} onClick={() => run(() => { engine.shutdown(principal, Date.now()); setStopped(true); })}><OctagonX/>Emergency stop</Button>
    </header>
    {error && <p role="alert" className="text-destructive border border-destructive p-3 mt-4 break-words">{error}</p>}
    <section className="grid grid-cols-3 gap-3 py-6 border-b border-border" aria-label="Assignment totals">
      {[[tasks.length, 'Assigned'], [tasks.filter(t => t.state === 'queued').length, 'Queued'], [tasks.filter(t => t.state === 'completed').length, 'Mock results']].map(([value, label]) => <div key={label}><p className="text-3xl font-semibold">{value}</p><p className="text-sm text-muted-foreground">{label}</p></div>)}
    </section>
    <section className="py-6"><div className="flex flex-wrap justify-between items-center gap-3 mb-4"><h2 className="text-lg font-semibold">First assignments</h2><div className="flex gap-1" aria-label="Screen size">{([['desktop', Monitor], ['tablet', Tablet], ['mobile', Smartphone]] as const).map(([name, Icon]) => <Button key={name} size="icon" title={name} aria-label={name} aria-pressed={viewport === name} variant={viewport === name ? 'secondary' : 'ghost'} onClick={() => setViewport(name)}><Icon/></Button>)}</div></div>
      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">{assignments.map(([title, brand, subtitle]) => <article key={brand} className="border border-border rounded-md p-4 flex flex-col gap-3"><div><h3 className="font-semibold">{title}</h3><p className="text-sm text-muted-foreground mt-1">{subtitle}</p></div><p className="text-xs text-warning">External testing blocked · Target approval required</p><Button className="mt-auto" disabled={stopped} variant="outline" onClick={() => queue(title, brand)}><FileCheck/>Queue local mock</Button></article>)}</div>
    </section>
    <section className="border-t border-border py-6"><div className="flex flex-wrap justify-between gap-3 mb-4"><h2 className="text-lg font-semibold">Assignment queue</h2><Button disabled={stopped || !tasks.some(t => t.state === 'queued')} onClick={process}><Play/>Run next mock</Button></div>
      {tasks.length === 0 ? <p className="text-muted-foreground py-6">No assignments queued</p> : <ul className="divide-y divide-border">{tasks.map(t => <li key={t.id} className="py-4 flex flex-wrap items-center justify-between gap-3"><div className="min-w-0"><p className="font-medium break-words">{t.title}</p><p className="text-xs text-muted-foreground">{t.viewport} · {t.id}</p></div><div className="flex items-center gap-3"><span className="text-sm">{t.state === 'completed' ? 'Mock passed' : t.state.replace('_', ' ')}</span><Button variant="ghost" size="icon" aria-label={`Evidence for ${t.title}`} title="Evidence" disabled={!t.result} onClick={() => setSelected(t)}><FileCheck/></Button></div></li>)}</ul>}
    </section>
    {selected?.result && <section className="border-t border-border py-6" aria-label="Evidence report"><h2 className="font-semibold">{selected.title} — Mock evidence only</h2><p className="text-warning text-sm mt-2">No actual website was inspected.</p><ul className="mt-3 space-y-2">{selected.result.evidence.map(e => <li key={e.type} className="text-sm break-all"><span className="font-medium">{e.type}</span><p className="text-muted-foreground">{e.path}</p></li>)}</ul></section>}
  </main>;
}