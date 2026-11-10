import { describe, expect, it } from 'vitest';
import { optimizeRoute, evaluate, parseClock } from '@/lib/routes/optimize';
import { googleRouteChunks } from '@/lib/routes/navLinks';

const P = (id: string, lat: number | null, lng: number | null, extra: object = {}) => ({ id, lat, lng, ...extra });

describe('day route optimizer', () => {
  it('visits stops along a line in order from the start, with stops missing GPS last', () => {
    const r = optimizeRoute([P('c', 40.03, -73.9), P('x', null, null, { area: 'Bronx' }), P('a', 40.01, -73.9), P('b', 40.02, -73.9)], { start: { lat: 40.0, lng: -73.9 } });
    expect(r.order.map((s) => s.id)).toEqual(['a', 'b', 'c', 'x']);
    expect(r.noGps.map((s) => s.id)).toEqual(['x']);
  });
  it('keeps a stop pinned first even when it is the farthest', () => {
    const r = optimizeRoute([P('a', 40.01, -73.9), P('far', 40.2, -73.9, { pinned: 'first' }), P('b', 40.02, -73.9)], { start: { lat: 40.0, lng: -73.9 } });
    expect(r.order[0].id).toBe('far');
  });
  it('keeps a stop pinned last at the end', () => {
    const r = optimizeRoute([P('near', 40.001, -73.9, { pinned: 'last' }), P('a', 40.05, -73.9), P('b', 40.06, -73.9)], { start: { lat: 40.0, lng: -73.9 } });
    expect(r.order[r.order.length - 1].id).toBe('near');
  });
  it('moves a "boss only before 9:30am" stop to the front so it is not late', () => {
    const stops = [P('a', 40.01, -73.9), P('b', 40.02, -73.9), P('boss', 40.03, -73.9, { windowEnd: 9 * 60 + 30 })];
    const r = optimizeRoute(stops, { start: { lat: 40.0, lng: -73.9 }, serviceMinutes: 20, startMinute: 9 * 60 });
    expect(r.late).toEqual([]);
    expect(r.order[0].id).toBe('boss');
  });
  it('waits for an "after 6pm" window instead of arriving early', () => {
    const ev = evaluate([P('late', 40.0, -73.9, { windowStart: 18 * 60 })], { start: { lat: 40.0, lng: -73.9 }, startMinute: 9 * 60 });
    expect(ev.arrivals.late).toBe(18 * 60);
  });
  it('adds the drive back when return-to-start is on', () => {
    const one = [P('a', 40.1, -73.9)];
    const there = evaluate(one, { start: { lat: 40.0, lng: -73.9 } }).miles;
    const back = evaluate(one, { start: { lat: 40.0, lng: -73.9 }, returnToStart: true }).miles;
    expect(back).toBeCloseTo(there * 2, 5);
  });
  it('reads clock times', () => { expect(parseClock('10:30')).toBe(630); expect(parseClock('')).toBeNull(); });
});

describe('whole-route Google Maps links', () => {
  it('splits 20 stops into parts of at most 10 points, each part continuing from the last', () => {
    const stops = Array.from({ length: 20 }, (_, i) => ({ lat: 40 + i / 100, lng: -73.9 }));
    const urls = googleRouteChunks(stops, { lat: 39.99, lng: -73.9 });
    expect(urls.length).toBe(3);
    for (const u of urls) {
      const q = new URL(u).searchParams;
      const points = 1 + (q.get('origin') ? 1 : 0) + (q.get('waypoints')?.split('|').length ?? 0);
      expect(points).toBeLessThanOrEqual(10);
    }
    expect(new URL(urls[1]).searchParams.get('origin')).toBe(new URL(urls[0]).searchParams.get('destination'));
  });
});
