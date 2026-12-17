// The trip planner: "I'm in Bochum, get me to Italy" → a short list of
// cities, each with its best way to get there and a few alternatives.
//
// It searches outward from the traveller's home, one van at a time
// (breadth-first), so simple trips are always found before complicated ones
// and nothing is lost to a search budget. The old engine built every route
// in Europe depth-first and buried one-van trips under six-van chains.
//
// Model
// - An offer has a pickup window and `periodHours` to hand the van back.
// - You can change vans when the next pickup is within HOP_KM of where you
//   dropped the last one, and not before you could have driven there.
// - "Effort" ranks like a person would: money, getting to the pickup,
//   changing vans, waiting around and detours all count, in rough euros.

import type { Coord, Offer } from './types';
import { haversineKm } from './geo';

export type Query = {
  home: Coord;
  to: string;              // 'any' | 'country:IT' | a place name
  round: boolean;          // there and back
  within: number;          // how far you'd travel to pick up a van (km)
  earliest?: number;       // departure window (epoch ms)
  latest?: number;
  oneVan: boolean;         // no changing vans
  eur1: boolean;
  campers: boolean;
  nowMs: number;
};

export type Option = {
  id: string;              // offer ids joined with "~", used in share links
  offers: Offer[];
  from: number[];          // earliest pickup per van (epoch ms)
  until: number[];         // latest pickup per van (epoch ms)
  price: number;
  km: number;
  pickupKm: number;        // home → first pickup
  backKm: number;          // last drop-off → home
  minDays: number;
  effort: number;
};

export type City = {
  name: string;
  country: string;
  coord: Coord;
  options: Option[];       // best first
};

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const HOP_KM = 60;
const KM_PER_DAY = 600;    // a relaxed driving day
const ROAD = 1.25;         // straight line → road distance, roughly
const MIN_TRIP_KM = 120;   // "anywhere" shouldn't suggest the next town
const PER_ROUTE = 4;       // date variants kept per route while searching
const PER_CITY = 5;
const MAX_EXTRA = 180;     // don't list options this much more hassle than the best
const FUEL_PER_KM = 0.19;  // van, ~11 l/100 km

export const fuelCost = (km: number) => km * FUEL_PER_KM;
const driveMs = (o: Offer) => (o.distanceKm / KM_PER_DAY) * DAY;
// Earliest you can pick up the next van after picking up this one.
const gapMs = (o: Offer) => Math.max(DAY, driveMs(o) + 4 * HOUR);

type Times = { from: number[]; until: number[] };

/** Pickup windows for a sequence of vans, or null if the dates don't work. */
function schedule(offers: Offer[], earliest: number, latest: number): Times | null {
  const n = offers.length;
  const from: number[] = [], until: number[] = new Array(n);
  for (let i = 0; i < n; i++) {
    from[i] = Math.max(Date.parse(offers[i].startUtc), i ? from[i - 1] + gapMs(offers[i - 1]) : earliest);
  }
  for (let i = n - 1; i >= 0; i--) {
    until[i] = Math.min(Date.parse(offers[i].endUtc), i < n - 1 ? until[i + 1] - gapMs(offers[i]) : Infinity);
  }
  until[0] = Math.min(until[0], latest);
  for (let i = 0; i < n; i++) if (from[i] > until[i]) return null;
  return { from, until };
}

/** Unavoidable waiting days before van i, leaving as late as possible. */
export function waitDays(o: Option, i: number): number {
  if (i === 0) return 0;
  return Math.max(0, (o.from[i] - (o.until[i - 1] + gapMs(o.offers[i - 1]))) / DAY);
}

export function hopKm(o: Option, i: number): number {
  return i === 0 ? 0 : haversineKm(o.offers[i - 1].dest, o.offers[i].origin);
}

function toOption(offers: Offer[], home: Coord, t: Times): Option {
  const n = offers.length, last = offers[n - 1];
  let start = t.from[n - 1];
  for (let i = n - 2; i >= 0; i--) start = Math.min(t.until[i], start - gapMs(offers[i]));
  const opt: Option = {
    id: offers.map(o => o.id).join('~'),
    offers, from: t.from, until: t.until,
    price: offers.reduce((s, o) => s + o.priceEur, 0),
    km: offers.reduce((s, o) => s + o.distanceKm, 0),
    pickupKm: haversineKm(home, offers[0].origin) * ROAD,
    backKm: haversineKm(last.dest, home) * ROAD,
    minDays: (t.from[n - 1] + driveMs(last) - start) / DAY,
    effort: 0,
  };
  let hops = 0, wait = 0, excess = 0;
  offers.forEach((o, i) => {
    hops += hopKm(opt, i);
    wait += waitDays(opt, i);
    excess += Math.max(0, o.distanceKm - o.freeKm) * ((o.extraKmCents ?? 0) / 100);
  });
  opt.effort = opt.price + excess + opt.pickupKm * 0.2 + (n - 1) * 40 + hops * 0.4 + wait * 10
    + fuelCost(opt.km);
  return opt;
}

/** Rebuild a shared trip from its id; null once any van is gone. */
export function optionById(id: string, offers: Offer[], home: Coord | null, nowMs: number): Option | null {
  const list = id.split('~').map(x => offers.find(o => o.id === x));
  if (!list.length || list.some(o => !o)) return null;
  const vans = list as Offer[];
  const t = schedule(vans, nowMs, Infinity);
  return t && toOption(vans, home ?? vans[0].origin, t);
}

/** Same deal, same dates → one entry (ten identical vans are one choice). */
function distinct(offers: Offer[]): Offer[] {
  const seen = new Map<string, Offer>();
  for (const o of offers) {
    const k = `${o.originName}|${o.destName}|${o.startUtc}|${o.endUtc}|${o.priceEur}|${o.periodHours}|${(o.sleeps ?? 0) > 0}`;
    const cur = seen.get(k);
    if (!cur || o.freeKm > cur.freeKm) seen.set(k, o);
  }
  return [...seen.values()];
}

export function plan(all: Offer[], q: Query): City[] {
  const earliest = Math.max(q.nowMs, q.earliest ?? 0);
  const latest = q.latest ?? Infinity;
  const pool = distinct(all).filter(o =>
    (!q.eur1 || o.priceEur <= 1) && (!q.campers || (o.sleeps ?? 0) > 0) && Date.parse(o.endUtc) >= earliest);

  const country = q.to.startsWith('country:') ? q.to.slice(8) : '';
  const wanted = (o: Offer) => (q.to === 'any' ? true : country ? o.destCountry === country : o.destName === q.to);
  const homeRadius = Math.max(q.within, 60);
  const endsHome = (o: Offer) => haversineKm(o.dest, q.home) * ROAD <= homeRadius;
  const finishes = (path: Offer[]) => {
    const last = path[path.length - 1];
    return q.round ? path.length > 1 && endsHome(last) && path.slice(0, -1).some(wanted) : wanted(last);
  };
  const maxVans = q.oneVan && !q.round ? 1 : 3;

  // Offers leaving from around a place, looked up once per drop-off.
  const around = new Map<string, Offer[]>();
  const nextFrom = (o: Offer) => {
    const k = o.dest.join();
    let list = around.get(k);
    if (!list) around.set(k, (list = pool.filter(x => haversineKm(o.dest, x.origin) <= HOP_KM)));
    return list;
  };

  let level: Offer[][] = pool
    .filter(o => haversineKm(o.origin, q.home) * ROAD <= q.within)
    .map(o => [o]);
  const found: Option[] = [];

  for (let vans = 1; level.length; vans++) {
    const kept: Offer[][] = [];
    const perRoute = new Map<string, number>();
    for (const path of level) {
      const t = schedule(path, earliest, latest);
      if (!t) continue;
      const route = path.map(o => `${o.originName}>${o.destName}`).join('|');
      const n = perRoute.get(route) ?? 0;
      if (n >= PER_ROUTE) continue;
      perRoute.set(route, n + 1);
      kept.push(path);
      if (finishes(path)) found.push(toOption(path, q.home, t));
    }
    if (vans >= maxVans) break;
    level = [];
    for (const path of kept) {
      // Already in Italy? Don't leave again to come back in elsewhere.
      if (!q.round && q.to !== 'any' && finishes(path)) continue;
      const driven = path.reduce((s, o) => s + o.distanceKm, 0);
      for (const o of nextFrom(path[path.length - 1])) {
        // Don't drive back to somewhere this trip has already been.
        if (path.some(p => haversineKm(p.origin, o.dest) < HOP_KM && !(q.round && p === path[0]))) continue;
        if (haversineKm(o.origin, o.dest) < 25) continue;
        // One way shouldn't zigzag: at most about twice the direct distance.
        if (!q.round && driven + o.distanceKm > haversineKm(q.home, o.dest) * ROAD * 1.8 + 250) continue;
        const next = [...path, o];
        if (vans + 1 === maxVans && !finishes(next)) continue; // can't end well any more
        level.push(next);
      }
    }
  }

  // ── Group by the city you're going to ─────────────────────────────────────
  const cities = new Map<string, City>();
  for (const opt of found) {
    // There and back: the destination is the farthest matching stop.
    const stops = q.round ? opt.offers.slice(0, -1).filter(wanted) : [opt.offers[opt.offers.length - 1]];
    const stop = stops.reduce((a, b) => (haversineKm(b.dest, q.home) > haversineKm(a.dest, q.home) ? b : a));
    if (q.to === 'any' && haversineKm(stop.dest, q.home) < MIN_TRIP_KM) continue;
    let c = cities.get(stop.destName);
    if (!c) cities.set(stop.destName, (c = { name: stop.destName, country: stop.destCountry, coord: stop.dest, options: [] }));
    c.options.push(opt);
  }
  for (const c of cities.values()) c.options = pickBest(c.options);

  // Cities are ranked by hassle, not by distance: fuel is left out so far
  // places aren't punished for being far.
  // With no destination in mind, a proper trip beats the next big town.
  const rank = (c: City) => c.options[0].effort - fuelCost(c.options[0].km)
    - (q.to === 'any' ? Math.min(haversineKm(c.coord, q.home), 1200) * 0.08 : 0);
  return [...cities.values()].sort((a, b) => rank(a) - rank(b));
}

/** Best few options: no repeats, nothing that's worse in every way. */
function pickBest(options: Option[]): Option[] {
  options.sort((a, b) => a.effort - b.effort);
  const out: Option[] = [];
  for (const o of options) {
    if (o.effort > options[0].effort + MAX_EXTRA) break;
    const beaten = out.some(b =>
      b.price <= o.price && b.offers.length <= o.offers.length && b.pickupKm <= o.pickupKm + 15
      && Math.abs(b.from[0] - o.from[0]) < 3 * DAY && b.until[0] >= o.until[0] - DAY);
    if (!beaten) out.push(o);
    if (out.length >= PER_CITY) break;
  }
  return out;
}
