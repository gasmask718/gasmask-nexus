// "Build today's route": optimize (nearest-neighbor + 2-opt), drag to reorder, pin first/last,
// time windows, service time, return-to-start. Saves a normal dated route linked to the master list.
import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { DndContext, closestCenter, PointerSensor, TouchSensor, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core';
import { SortableContext, arrayMove, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { supabase } from '@/integrations/supabase/client';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { GripVertical, Loader2, Wand2, Pin } from 'lucide-react';
import { toast } from 'sonner';
import { optimizeRoute, evaluate, parseClock, clock, type PlanStop } from '@/lib/routes/optimize';
import type { Position } from '@/lib/routes/nearMe';
import { hasGps, todayNY, type MasterStop } from '@/hooks/useMasterRoute';

const WINDOWS = [
  { id: 'none', label: 'Any time', start: null, end: null },
  { id: 'boss10', label: 'Boss in 10am–12pm', start: '10:00', end: '12:00' },
  { id: 'morning', label: 'Before 12pm', start: null, end: '12:00' },
  { id: 'afternoon', label: '12pm–5pm', start: '12:00', end: '17:00' },
  { id: 'after6', label: 'After 6pm', start: '18:00', end: null },
  { id: 'custom', label: 'Custom time…', start: null, end: null },
] as const;

interface Item extends PlanStop { stop: MasterStop; win: string; customStart: string; customEnd: string }
const toItem = (s: MasterStop): Item => ({ id: s.stop_id, lat: s.lat, lng: s.lng, area: s.area, address: s.address, pinned: null, windowStart: null, windowEnd: null, stop: s, win: 'none', customStart: '', customEnd: '' });
const windowOf = (it: Item) => {
  const w = WINDOWS.find((x) => x.id === it.win)!;
  const start = it.win === 'custom' ? it.customStart || null : w.start;
  const end = it.win === 'custom' ? it.customEnd || null : w.end;
  return { start, end, label: it.win === 'none' ? null : it.win === 'custom' ? `${start || ''}–${end || ''}` : w.label };
};

function Row({ it, index, arrival, late, onChange }: { it: Item; index: number; arrival?: number; late: boolean; onChange: (p: Partial<Item>) => void }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: it.id });
  return (
    <li ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition }} className={`rounded-lg border bg-card p-2 ${isDragging ? 'opacity-70 shadow-lg' : ''} ${late ? 'border-destructive' : ''}`}>
      <div className="flex items-start gap-2">
        <button type="button" aria-label="Drag to reorder" className="touch-none p-2 -m-1 text-muted-foreground" {...attributes} {...listeners}><GripVertical className="h-5 w-5" /></button>
        <div className="min-w-0 flex-1">
          <p className="font-medium break-words"><span className="text-muted-foreground mr-1">{index + 1}.</span>{it.stop.store_name || 'Store'}</p>
          <p className="text-xs text-muted-foreground break-words">{it.stop.address || 'No address'}</p>
          <div className="mt-1 flex flex-wrap gap-1 text-xs">
            {arrival != null && hasGps(it) && <Badge variant={late ? 'destructive' : 'secondary'}>{late ? 'Late · ' : ''}~{clock(arrival)}</Badge>}
            {!hasGps(it) && <Badge variant="outline">Needs GPS — goes at the end</Badge>}
          </div>
        </div>
      </div>
      <div className="mt-2 grid grid-cols-[auto_1fr] gap-2">
        <Button type="button" size="sm" variant={it.pinned ? 'default' : 'outline'} className="h-10" onClick={() => onChange({ pinned: it.pinned === null ? 'first' : it.pinned === 'first' ? 'last' : null })}>
          <Pin className="h-4 w-4" />{it.pinned === 'first' ? 'First' : it.pinned === 'last' ? 'Last' : 'Pin'}
        </Button>
        <Select value={it.win} onValueChange={(v) => onChange({ win: v })}>
          <SelectTrigger className="h-10" aria-label="Time window"><SelectValue /></SelectTrigger>
          <SelectContent>{WINDOWS.map((w) => <SelectItem key={w.id} value={w.id}>{w.label}</SelectItem>)}</SelectContent>
        </Select>
      </div>
      {it.win === 'custom' && (
        <div className="mt-2 grid grid-cols-2 gap-2">
          <Input type="time" aria-label="From" value={it.customStart} onChange={(e) => onChange({ customStart: e.target.value })} />
          <Input type="time" aria-label="Until" value={it.customEnd} onChange={(e) => onChange({ customEnd: e.target.value })} />
        </div>
      )}
    </li>
  );
}

export function DayRouteBuilder({ open, onOpenChange, masterRouteId, masterName, stops, location }: {
  open: boolean; onOpenChange: (v: boolean) => void; masterRouteId: string; masterName: string; stops: MasterStop[]; location: Position | null;
}) {
  const navigate = useNavigate(); const qc = useQueryClient();
  const [items, setItems] = useState<Item[]>(() => stops.map(toItem));
  const [date, setDate] = useState(todayNY());
  const [name, setName] = useState('');
  const [useGps, setUseGps] = useState(true);
  const [startAddress, setStartAddress] = useState('');
  const [returnToStart, setReturnToStart] = useState(false);
  const [service, setService] = useState(10);
  const [startTime, setStartTime] = useState('10:00');
  const [saving, setSaving] = useState(false);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }), useSensor(TouchSensor, { activationConstraint: { delay: 150, tolerance: 8 } }));

  // Reset when the picked set changes.
  const key = stops.map((s) => s.stop_id).join(',');
  const [lastKey, setLastKey] = useState(key);
  if (key !== lastKey) { setLastKey(key); setItems(stops.map(toItem)); }

  const start = useGps ? location : null;
  const planned = useMemo(() => items.map((it) => { const w = windowOf(it); return { ...it, windowStart: parseClock(w.start), windowEnd: parseClock(w.end) }; }), [items]);
  const opts = { start, returnToStart, serviceMinutes: service, startMinute: parseClock(startTime) ?? 600 };
  const ev = useMemo(() => evaluate(planned, opts), [planned, start, returnToStart, service, startTime]); // eslint-disable-line react-hooks/exhaustive-deps
  const lateSet = new Set(ev.late);

  const optimize = () => {
    const r = optimizeRoute(planned, opts);
    const byId = new Map(items.map((i) => [i.id, i]));
    setItems(r.order.map((s) => byId.get(s.id)!));
    toast.success(r.late.length ? `Optimized — ${r.late.length} stop(s) still can't make their time` : 'Route optimized');
  };
  const onDragEnd = (e: DragEndEvent) => {
    if (!e.over || e.active.id === e.over.id) return;
    setItems((cur) => arrayMove(cur, cur.findIndex((i) => i.id === e.active.id), cur.findIndex((i) => i.id === e.over!.id)));
  };
  const save = async () => {
    if (!items.length) return;
    setSaving(true);
    try {
      const p_stops = items.map((it) => { const w = windowOf(it); return { stop_id: it.id, window_start: w.start, window_end: w.end, window_label: w.label, pinned: it.pinned }; });
      const { data, error } = await (supabase as any).rpc('route_build_day', {
        p_master_route_id: masterRouteId, p_date: date, p_name: name || null, p_stops,
        p_start_address: startAddress || null, p_start_lat: start?.lat ?? null, p_start_lng: start?.lng ?? null,
        p_return_to_start: returnToStart, p_service_minutes: service, p_miles: Number(ev.miles.toFixed(2)), p_minutes: ev.minutes,
      });
      if (error) throw error;
      toast.success(`Route saved with ${items.length} stops`);
      void qc.invalidateQueries({ queryKey: ['ambassador-routes'] });
      onOpenChange(false);
      navigate(`/ambassador/routes?route=${data}`);
    } catch (e: any) {
      toast.error(`Route not saved: ${e?.message || e}`);
    } finally { setSaving(false); }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg w-[100vw] sm:w-full h-[100dvh] sm:h-[90vh] p-0 flex flex-col gap-0">
        <DialogHeader className="p-4 pb-2"><DialogTitle>Build route · {items.length} stops</DialogTitle></DialogHeader>
        <div className="flex-1 overflow-y-auto px-4 pb-4 space-y-4">
          <div className="grid grid-cols-2 gap-2">
            <div><Label>Date</Label><Input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="h-11" /></div>
            <div><Label>Start time</Label><Input type="time" value={startTime} onChange={(e) => setStartTime(e.target.value)} className="h-11" /></div>
            <div className="col-span-2"><Label>Route name (optional)</Label><Input value={name} onChange={(e) => setName(e.target.value)} placeholder={`${masterName.split(' - ')[0]} - ${date}`} className="h-11" /></div>
            <div><Label>Minutes per stop</Label><Input type="number" min={0} max={120} value={service} onChange={(e) => setService(Math.max(0, Number(e.target.value) || 0))} className="h-11" /></div>
            <div className="flex flex-col justify-end gap-2">
              <label className="flex items-center gap-2 text-sm"><Switch checked={returnToStart} onCheckedChange={setReturnToStart} />Come back to start</label>
            </div>
            <div className="col-span-2 space-y-2 rounded-lg border p-2">
              <label className="flex items-center gap-2 text-sm"><Switch checked={useGps} onCheckedChange={setUseGps} disabled={!location} />Start from my location{!location && ' (tap "Near me" first)'}</label>
              <Input value={startAddress} onChange={(e) => setStartAddress(e.target.value)} placeholder="Start address (saved on the route)" className="h-11" />
              <p className="text-xs text-muted-foreground">To start at a store on the list, pin it "First".</p>
            </div>
          </div>
          <div className="sticky top-0 z-10 bg-background py-2 space-y-2">
            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="rounded-lg border p-2"><div className="text-lg font-bold">{ev.miles.toFixed(1)}</div><div className="text-xs text-muted-foreground">miles</div></div>
              <div className="rounded-lg border p-2"><div className="text-lg font-bold">{Math.floor(ev.minutes / 60)}h {ev.minutes % 60}m</div><div className="text-xs text-muted-foreground">est. time</div></div>
              <div className={`rounded-lg border p-2 ${ev.late.length ? 'border-destructive text-destructive' : ''}`}><div className="text-lg font-bold">{ev.late.length}</div><div className="text-xs">late</div></div>
            </div>
            <Button className="w-full h-12" variant="secondary" onClick={optimize}><Wand2 className="h-4 w-4" />Optimize order</Button>
            <p className="text-xs text-muted-foreground">Straight-line miles at ~15 mph city driving — an estimate, not live traffic. Hold and drag ⋮⋮ to move a stop.</p>
          </div>
          <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
            <SortableContext items={items.map((i) => i.id)} strategy={verticalListSortingStrategy}>
              <ol className="space-y-2">
                {items.map((it, i) => <Row key={it.id} it={it} index={i} arrival={ev.arrivals[it.id]} late={lateSet.has(it.id)} onChange={(p) => setItems((cur) => cur.map((x) => (x.id === it.id ? { ...x, ...p } : x)))} />)}
              </ol>
            </SortableContext>
          </DndContext>
        </div>
        <div className="border-t p-3 grid grid-cols-2 gap-2">
          <Button variant="outline" className="h-12" onClick={() => onOpenChange(false)}>Back</Button>
          <Button className="h-12" onClick={() => void save()} disabled={saving || !items.length || items.length > 150}>{saving && <Loader2 className="h-4 w-4 animate-spin" />}Save route</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
