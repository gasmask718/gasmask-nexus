// Ambassador "ALL MY STORES" master lists. Rows come from route_master_stops (1,000 per page,
// fetched in parallel) and are cached on the phone so the list still opens without signal.
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';

const sb = supabase as any;

export interface MasterList { route_id: string; name: string; territory: string | null; stops: number; ambassador_name: string | null }
export interface MasterStop {
  stop_id: string; store_id: string | null; store_name: string | null; address: string | null; zip: string | null;
  area: string | null; phone: string | null; stop_reason: string | null; notes_to_worker: string | null; status: string | null;
  lat: number | null; lng: number | null; relationship_status: string | null; last_visit_at: string | null;
  shared: boolean; completed_at: string | null; planned_order: number | null;
}

const cacheKey = (id: string) => `gm-master-stops-v1:${id}`;
function readCache<T>(key: string): T | null { try { const v = localStorage.getItem(key); return v ? JSON.parse(v) : null; } catch { return null; } }
function writeCache(key: string, v: unknown) { try { localStorage.setItem(key, JSON.stringify(v)); } catch { /* phone storage full — list still works online */ } }

export function useMasterLists() {
  return useQuery({
    queryKey: ['route-master-list'],
    queryFn: async (): Promise<MasterList[]> => {
      try {
        const { data, error } = await sb.rpc('route_master_list');
        if (error) throw error;
        writeCache('gm-master-lists-v1', data);
        return data || [];
      } catch (e) {
        const cached = readCache<MasterList[]>('gm-master-lists-v1');
        if (cached && !navigator.onLine) return cached;
        throw e;
      }
    },
    staleTime: 5 * 60_000,
  });
}

export function useMasterStops(routeId: string | null, expected: number) {
  return useQuery({
    enabled: !!routeId,
    queryKey: ['route-master-stops', routeId],
    queryFn: async (): Promise<{ rows: MasterStop[]; cached: boolean }> => {
      try {
        const pages = Math.max(1, Math.ceil((expected || 1) / 1000));
        const results = await Promise.all(Array.from({ length: pages }, (_, i) =>
          sb.rpc('route_master_stops', { p_route_id: routeId, p_offset: i * 1000, p_limit: 1000 })));
        const rows: MasterStop[] = [];
        for (const r of results) { if (r.error) throw r.error; rows.push(...(r.data || [])); }
        // The count can grow after the list was loaded — keep paging until a short page.
        let offset = pages * 1000;
        while (rows.length === offset) {
          const { data, error } = await sb.rpc('route_master_stops', { p_route_id: routeId, p_offset: offset, p_limit: 1000 });
          if (error) throw error; rows.push(...(data || [])); offset += 1000;
          if (!data?.length) break;
        }
        const clean = rows.map((r) => ({ ...r, lat: r.lat == null ? null : Number(r.lat), lng: r.lng == null ? null : Number(r.lng) }));
        writeCache(cacheKey(routeId!), clean);
        return { rows: clean, cached: false };
      } catch (e) {
        const cached = readCache<MasterStop[]>(cacheKey(routeId!));
        if (cached) return { rows: cached, cached: true };
        throw e;
      }
    },
    staleTime: 2 * 60_000,
  });
}

export const STOP_TYPES = [
  { id: 'prospect', label: 'Prospect' },
  { id: 'follow_up', label: 'Follow-up' },
  { id: 'restock', label: 'Restock' },
  { id: 'inventory_check', label: 'Inventory check' },
] as const;

export const stopTypeLabel = (r: string | null) => STOP_TYPES.find((t) => t.id === r)?.label ?? (r || 'Stop');
export const isDone = (s: string | null) => ['completed', 'complete', 'visited'].includes(s || '');
export const hasGps = (s: { lat: number | null; lng: number | null }) =>
  s.lat != null && s.lng != null && Number.isFinite(s.lat) && Number.isFinite(s.lng) && !(s.lat === 0 && s.lng === 0);
export const todayNY = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(new Date());
