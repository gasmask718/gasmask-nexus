// ALL MY STORES: thousands of stops in a virtualized list with filters, Near me, and
// "Build today's route" from the filtered/selected stops.
import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useVirtualizer } from '@tanstack/react-virtual';
import { AmbassadorLayout } from '@/components/ambassador/AmbassadorLayout';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Check, LocateFixed, Loader2, Phone, Route as RouteIcon, Search, Store, WifiOff } from 'lucide-react';
import { toast } from 'sonner';
import { useMasterLists, useMasterStops, STOP_TYPES, stopTypeLabel, isDone, hasGps, type MasterStop } from '@/hooks/useMasterRoute';
import { milesBetween, type Position } from '@/lib/routes/nearMe';
import { DayRouteBuilder } from '@/components/routes/DayRouteBuilder';

type Status = 'pending' | 'visited' | 'skipped' | 'all';
const chip = (on: boolean) => `h-10 shrink-0 rounded-full border px-4 text-sm font-medium ${on ? 'bg-primary text-primary-foreground border-primary' : 'bg-card'}`;

export default function MasterList() {
  const { routeId: paramId } = useParams();
  const navigate = useNavigate();
  const lists = useMasterLists();
  const routeId = paramId || lists.data?.[0]?.route_id || null;
  const list = lists.data?.find((l) => l.route_id === routeId);
  const stops = useMasterStops(routeId, list?.stops ?? 1000);

  const [q, setQ] = useState('');
  const [area, setArea] = useState('all');
  const [type, setType] = useState('all');
  const [status, setStatus] = useState<Status>('pending');
  const [gpsOnly, setGpsOnly] = useState<'all' | 'needs'>('all');
  const [radius, setRadius] = useState<number | null>(null);
  const [loc, setLoc] = useState<Position | null>(null);
  const [locating, setLocating] = useState(false);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [pickN, setPickN] = useState(25);
  const [building, setBuilding] = useState(false);
  const parent = useRef<HTMLDivElement>(null);

  useEffect(() => { setPicked(new Set()); }, [routeId]);

  const locate = () => {
    if (!navigator.geolocation) { toast.error('Location is unavailable on this phone'); return; }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (p) => { setLoc({ lat: p.coords.latitude, lng: p.coords.longitude }); setLocating(false); if (radius == null) setRadius(1); },
      (e) => { setLocating(false); toast.error(`Location unavailable: ${e.message}`); },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 30000 });
  };

  const rows = stops.data?.rows ?? [];
  const areas = useMemo(() => {
    const m = new Map<string, number>();
    rows.forEach((r) => m.set(r.area || '(no area)', (m.get(r.area || '(no area)') || 0) + 1));
    return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }, [rows]);

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase(); const digits = needle.replace(/\D/g, '');
    const out: (MasterStop & { dist: number | null })[] = [];
    for (const r of rows) {
      if (area !== 'all' && (r.area || '(no area)') !== area) continue;
      if (type !== 'all' && r.stop_reason !== type) continue;
      if (status === 'pending' && (isDone(r.status) || r.status === 'skipped')) continue;
      if (status === 'visited' && !isDone(r.status)) continue;
      if (status === 'skipped' && r.status !== 'skipped') continue;
      if (gpsOnly === 'needs' && hasGps(r)) continue;
      if (needle) {
        const hay = `${r.store_name || ''} ${r.address || ''} ${r.zip || ''}`.toLowerCase();
        const phoneHit = digits.length >= 3 && (r.phone || '').replace(/\D/g, '').includes(digits);
        if (!hay.includes(needle) && !phoneHit) continue;
      }
      const dist = loc && hasGps(r) ? milesBetween(loc, { lat: r.lat!, lng: r.lng! }) : null;
      if (loc && radius != null && (dist == null || dist > radius)) continue;
      out.push({ ...r, dist });
    }
    if (loc) out.sort((a, b) => (a.dist ?? Infinity) - (b.dist ?? Infinity));
    else out.sort((a, b) => `${a.area || '~'} ${a.address || ''}`.localeCompare(`${b.area || '~'} ${b.address || ''}`));
    return out;
  }, [rows, q, area, type, status, gpsOnly, loc, radius]);

  const virt = useVirtualizer({ count: filtered.length, getScrollElement: () => parent.current, estimateSize: () => 112, overscan: 8 });
  const needsGps = useMemo(() => rows.filter((r) => !hasGps(r)).length, [rows]);
  const toggle = (id: string) => setPicked((cur) => { const n = new Set(cur); if (n.has(id)) n.delete(id); else if (n.size >= 150) toast.error('Up to 150 stops per day route'); else n.add(id); return n; });
  const pickNearest = () => { const ids = filtered.filter((r) => !isDone(r.status)).slice(0, Math.min(150, pickN)).map((r) => r.stop_id); setPicked(new Set(ids)); toast.success(`Picked ${ids.length} stops${loc ? ' closest to you' : ''}`); };
  const pickedStops = useMemo(() => rows.filter((r) => picked.has(r.stop_id)), [rows, picked]);

  return (
    <AmbassadorLayout title="All my stores" subtitle={list ? `${list.name.split(' - ')[0]} · ${list.stops.toLocaleString()} stops` : 'Master list'} backPath="/ambassador/routes">
      <div className="p-3 space-y-3 min-w-0 pb-40">
        {lists.error && <p className="text-destructive text-sm">Could not load your lists: {(lists.error as Error).message}</p>}
        {(lists.data?.length ?? 0) > 1 && (
          <Select value={routeId || ''} onValueChange={(id) => navigate(`/ambassador/master/${id}`)}>
            <SelectTrigger className="h-11" aria-label="Master list"><SelectValue placeholder="Pick a list" /></SelectTrigger>
            <SelectContent>{lists.data!.map((l) => <SelectItem key={l.route_id} value={l.route_id}>{l.name.split(' - ')[0]} · {Number(l.stops).toLocaleString()}</SelectItem>)}</SelectContent>
          </Select>
        )}
        {lists.data && !lists.data.length && <p className="py-8 text-center text-muted-foreground">No store list is assigned to you yet.</p>}
        {stops.data?.cached && <p className="flex items-center gap-2 text-sm rounded-md border border-warning/40 bg-warning/15 p-2"><WifiOff className="h-4 w-4" />No signal — showing the list saved on this phone.</p>}
        {stops.error && <p className="text-destructive text-sm">Could not load stops: {(stops.error as Error).message}</p>}

        <div className="relative"><Search className="absolute left-3 top-3.5 h-4 w-4 text-muted-foreground" /><Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, address or phone" className="h-11 pl-9" /></div>
        <div className="flex gap-2 overflow-x-auto pb-1 -mx-3 px-3">
          <button className={chip(type === 'all')} onClick={() => setType('all')}>All types</button>
          {STOP_TYPES.map((t) => <button key={t.id} className={chip(type === t.id)} onClick={() => setType(t.id)}>{t.label}</button>)}
        </div>
        <div className="flex gap-2 overflow-x-auto pb-1 -mx-3 px-3">
          {(['pending', 'visited', 'skipped', 'all'] as Status[]).map((s) => <button key={s} className={chip(status === s)} onClick={() => setStatus(s)}>{s === 'pending' ? 'To do' : s === 'all' ? 'Any status' : s[0].toUpperCase() + s.slice(1)}</button>)}
          <button className={chip(gpsOnly === 'needs')} onClick={() => setGpsOnly(gpsOnly === 'needs' ? 'all' : 'needs')}>Needs GPS ({needsGps.toLocaleString()})</button>
        </div>
        <div className="grid grid-cols-[1fr_auto] gap-2">
          <Select value={area} onValueChange={setArea}>
            <SelectTrigger className="h-11" aria-label="Neighborhood"><SelectValue /></SelectTrigger>
            <SelectContent><SelectItem value="all">All neighborhoods</SelectItem>{areas.map(([a, n]) => <SelectItem key={a} value={a}>{a} ({n})</SelectItem>)}</SelectContent>
          </Select>
          <Button className="h-11" variant={loc ? 'default' : 'outline'} onClick={locate} disabled={locating}>{locating ? <Loader2 className="h-4 w-4 animate-spin" /> : <LocateFixed className="h-4 w-4" />}Near me</Button>
        </div>
        {loc && (
          <div className="flex gap-2 overflow-x-auto pb-1 -mx-3 px-3">
            {[0.5, 1, 2, 5].map((r) => <button key={r} className={chip(radius === r)} onClick={() => setRadius(r)}>{r} mi</button>)}
            <button className={chip(radius == null)} onClick={() => setRadius(null)}>Any distance</button>
          </div>
        )}
        <p className="text-sm text-muted-foreground">{stops.isLoading ? 'Loading stores…' : `${filtered.length.toLocaleString()} stores${loc && radius != null ? ` within ${radius} mi` : ''}`}{picked.size ? ` · ${picked.size} picked` : ''}</p>

        {stops.isLoading ? <div className="space-y-2">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-24" />)}</div> : (
          <div ref={parent} className="h-[calc(100dvh-22rem)] min-h-[360px] overflow-y-auto rounded-lg border" data-testid="master-list">
            <div style={{ height: virt.getTotalSize(), position: 'relative' }}>
              {virt.getVirtualItems().map((v) => {
                const r = filtered[v.index]; const on = picked.has(r.stop_id);
                return (
                  <div key={r.stop_id} data-index={v.index} ref={virt.measureElement} className="absolute left-0 right-0 border-b p-2" style={{ transform: `translateY(${v.start}px)` }}>
                    <div className="flex gap-2">
                      <button aria-label={on ? 'Remove from route' : 'Add to route'} onClick={() => toggle(r.stop_id)} className={`h-11 w-11 shrink-0 rounded-lg border-2 flex items-center justify-center ${on ? 'bg-primary border-primary text-primary-foreground' : 'border-muted-foreground/40'}`}>{on && <Check className="h-5 w-5" />}</button>
                      <button className="min-w-0 flex-1 text-left" onClick={() => toggle(r.stop_id)}>
                        <p className="font-medium leading-tight break-words">{r.store_name || 'Store'}</p>
                        <p className="text-xs text-muted-foreground break-words">{r.address || 'No address'}{r.area ? ` · ${r.area}` : ''}</p>
                        <div className="mt-1 flex flex-wrap gap-1">
                          <Badge variant="secondary" className="text-[11px]">{stopTypeLabel(r.stop_reason)}</Badge>
                          {r.shared && <Badge variant="outline" className="text-[11px]">Shared</Badge>}
                          {isDone(r.status) && <Badge className="text-[11px]">Visited</Badge>}
                          {r.status === 'skipped' && <Badge variant="outline" className="text-[11px]">Skipped</Badge>}
                          {!hasGps(r) && <Badge variant="outline" className="text-[11px] border-warning text-warning">Needs GPS</Badge>}
                          {r.dist != null && <Badge variant="outline" className="text-[11px]">{r.dist.toFixed(2)} mi</Badge>}
                          {r.last_visit_at && <span className="text-[11px] text-muted-foreground">Seen {new Date(r.last_visit_at).toLocaleDateString()}</span>}
                        </div>
                      </button>
                      <div className="flex flex-col gap-1">
                        {r.phone && <Button asChild size="icon" variant="outline" className="h-11 w-11"><a href={`tel:${r.phone}`} aria-label={`Call ${r.store_name}`}><Phone className="h-4 w-4" /></a></Button>}
                        {r.store_id && <Button size="icon" variant="ghost" className="h-9 w-11" aria-label="Open store" onClick={() => navigate(`/ambassador/stores/${r.store_id}`)}><Store className="h-4 w-4" /></Button>}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      <div className="fixed bottom-0 left-0 right-0 z-40 border-t bg-background p-3 space-y-2 shadow-lg">
        <div className="grid grid-cols-[5rem_1fr] gap-2">
          <Input type="number" min={1} max={150} value={pickN} onChange={(e) => setPickN(Math.max(1, Math.min(150, Number(e.target.value) || 1)))} className="h-12" aria-label="How many stops" />
          <Button variant="secondary" className="h-12" onClick={pickNearest} disabled={!filtered.length}>Pick {loc ? 'nearest' : 'first'} {pickN}</Button>
        </div>
        <div className="grid grid-cols-[auto_1fr] gap-2">
          <Button variant="outline" className="h-12" onClick={() => setPicked(new Set())} disabled={!picked.size}>Clear</Button>
          <Button className="h-12" onClick={() => setBuilding(true)} disabled={!picked.size}><RouteIcon className="h-4 w-4" />Build today's route ({picked.size})</Button>
        </div>
      </div>
      {routeId && list && <DayRouteBuilder open={building} onOpenChange={setBuilding} masterRouteId={routeId} masterName={list.name} stops={pickedStops} location={loc} />}
    </AmbassadorLayout>
  );
}
