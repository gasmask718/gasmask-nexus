// Stop result buttons (max 2 taps). Every action goes through route_stop_action with a client id,
// so it queues on the phone without signal and replays safely when signal returns.
import { useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Camera, CalendarClock, Check, Loader2, MapPin, SkipForward, Undo2, UserX, Ban, DoorClosed, ShoppingCart, ThumbsDown, StickyNote } from 'lucide-react';
import { toast } from 'sonner';
import { submitAction } from '@/lib/routes/offlineQueue';
import type { Position } from '@/lib/routes/nearMe';
import type { RouteStop } from '@/hooks/useAmbassadorRoutes';

const addDays = (n: number) => { const d = new Date(); d.setDate(d.getDate() + n); return d.toLocaleDateString('en-CA'); };
const nextMonday = () => { const d = new Date(); d.setDate(d.getDate() + (((8 - d.getDay()) % 7) || 7)); return d.toLocaleDateString('en-CA'); };
const syncsChingSiblings = (name: string) => /^Ching MASTER -|^Ching 50 Day /.test(name);

export function StopActions({ stop, routeName, getLocation }: { stop: RouteStop; routeName: string; getLocation: () => Promise<Position | null> }) {
  const qc = useQueryClient();
  const [busy, setBusy] = useState<string | null>(null);
  const [followUp, setFollowUp] = useState(false);
  const [noteOpen, setNoteOpen] = useState(false);
  const [note, setNote] = useState('');
  const photo = useRef<HTMLInputElement>(null);

  const run = async (outcome: string, extra: { follow?: string | null; photoPath?: string | null; note?: string | null } = {}) => {
    setBusy(outcome);
    try {
      const pos = outcome === 'undo' ? null : await getLocation();
      const res = await submitAction({ p_stop_id: stop.id, p_outcome: outcome, p_note: extra.note ?? null, p_follow_up: extra.follow ?? null, p_lat: pos?.lat ?? null, p_lng: pos?.lng ?? null, p_photo_path: extra.photoPath ?? null });
      if (res.queued) toast.message('Saved on this phone — it will send when signal returns');
      else {
        if (res.data?.locked_to_you) toast.success('Store secured to you');
        else toast.success('Saved');
        // Ching's MASTER + 50-day routes share stores; keep the existing sibling completion in step.
        if (['ordered', 'follow_up', 'not_interested', 'no_tobacco', 'closed', 'boss_not_in'].includes(outcome) && syncsChingSiblings(routeName)) {
          await supabase.rpc('field_route_stop_outcome', { p_stop_id: stop.id, p_outcome: 'completed', p_lat: pos?.lat ?? null, p_lng: pos?.lng ?? null } as any);
        }
      }
      void qc.invalidateQueries({ queryKey: ['ambassador-routes'] });
      void qc.invalidateQueries({ queryKey: ['route-master-stops'] });
      setFollowUp(false); setNoteOpen(false); setNote('');
    } catch (e: any) {
      toast.error(`Not saved: ${e?.message || e}`);
    } finally { setBusy(null); }
  };

  const checkInWithPhoto = async (file: File) => {
    if (!stop.store_id) return;
    if (!navigator.onLine) { toast.error('No signal — photo not uploaded. Checking in without it.'); await run('checkin'); return; }
    setBusy('photo');
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error('Sign in required');
      const path = `${user.id}/${stop.store_id}/${crypto.randomUUID()}.jpg`;
      const { error } = await supabase.storage.from('field-visit-photos').upload(path, file, { contentType: file.type || 'image/jpeg' });
      if (error) throw new Error(`Photo did not save: ${error.message}`);
      await run('checkin', { photoPath: path });
    } catch (e: any) { toast.error(e?.message || String(e)); setBusy(null); }
  };

  const B = ({ id, label, icon: Icon, variant = 'outline', onClick }: { id: string; label: string; icon: any; variant?: any; onClick: () => void }) => (
    <Button variant={variant} className="h-12 px-2 gap-1 text-sm" disabled={!!busy} onClick={onClick}>
      {busy === id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Icon className="h-4 w-4 shrink-0" />}<span className="truncate">{label}</span>
    </Button>
  );

  return (
    <div className="space-y-2 rounded-lg border p-2" data-testid="stop-actions">
      <div className="grid grid-cols-2 gap-2">
        <B id="checkin" label="Check in" icon={MapPin} variant="default" onClick={() => void run('checkin')} />
        <B id="photo" label="Check in + photo" icon={Camera} onClick={() => photo.current?.click()} />
      </div>
      <input ref={photo} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void checkInWithPhoto(f); }} />
      <div className="grid grid-cols-3 gap-2">
        <B id="ordered" label="Ordered" icon={ShoppingCart} variant="default" onClick={() => void run('ordered')} />
        <B id="follow_up" label="Follow-up" icon={CalendarClock} onClick={() => setFollowUp((v) => !v)} />
        <B id="boss_not_in" label="Boss not in" icon={UserX} onClick={() => void run('boss_not_in')} />
        <B id="not_interested" label="Not interested" icon={ThumbsDown} onClick={() => void run('not_interested')} />
        <B id="no_tobacco" label="No tobacco" icon={Ban} onClick={() => void run('no_tobacco')} />
        <B id="closed" label="Closed" icon={DoorClosed} onClick={() => { if (window.confirm('Mark this store closed for good?')) void run('closed'); }} />
      </div>
      {followUp && (
        <div className="grid grid-cols-3 gap-2" aria-label="Come back when">
          <Button className="h-11" variant="secondary" onClick={() => void run('follow_up', { follow: addDays(1) })}>Tomorrow</Button>
          <Button className="h-11" variant="secondary" onClick={() => void run('follow_up', { follow: addDays(2) })}>In 2 days</Button>
          <Button className="h-11" variant="secondary" onClick={() => void run('follow_up', { follow: nextMonday() })}>Next Mon</Button>
          <Input type="date" className="h-11 col-span-3" aria-label="Pick a date" min={addDays(0)} onChange={(e) => e.target.value && void run('follow_up', { follow: e.target.value })} />
        </div>
      )}
      {noteOpen ? (
        <div className="grid grid-cols-[1fr_auto] gap-2">
          <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Quick note" className="h-11" autoFocus />
          <Button className="h-11" disabled={!note.trim() || !!busy} onClick={() => void run('note', { note })}><Check className="h-4 w-4" />Save</Button>
        </div>
      ) : null}
      <div className="grid grid-cols-3 gap-2">
        <B id="note" label="Note" icon={StickyNote} onClick={() => setNoteOpen((v) => !v)} />
        <B id="skipped" label="Skip" icon={SkipForward} onClick={() => void run('skipped')} />
        <B id="undo" label="Undo" icon={Undo2} onClick={() => void run('undo')} />
      </div>
    </div>
  );
}
