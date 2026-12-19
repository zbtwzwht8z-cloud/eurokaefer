// The tools Claude gets through /mcp. Read-only, same planner as the website.

import type { Coord, Offer } from './types';
import { getOfferFeed } from './movacar';
import { fuelCost, hopKm, plan, waitDays, type Option } from './planner';
import { COUNTRY_NAMES, countryName, HOMETOWNS, otherNames } from './places';

const DAY = 86_400_000;
const TTL = 10 * 60_000;

let cached: { at: number; offers: Offer[] } | null = null;
async function liveOffers(now: number): Promise<{ at: number; offers: Offer[] }> {
  if (!cached || now - cached.at > TTL) cached = { at: now, offers: (await getOfferFeed()).offers };
  return cached;
}

/** A problem the caller can fix; its message goes back to Claude. */
class Ask extends Error {}

const fold = (s: string) => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().trim();
const isoDay = (t: number) => new Date(t).toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' });

type Args = Record<string, unknown>;
const text = (a: Args, k: string) => (typeof a[k] === 'string' ? (a[k] as string).trim() : '');
const num = (a: Args, k: string) => (typeof a[k] === 'number' && Number.isFinite(a[k]) ? (a[k] as number) : undefined);

function day(a: Args, k: string): string {
  const v = text(a, k);
  if (v && (!/^\d{4}-\d{2}-\d{2}$/.test(v) || Number.isNaN(Date.parse(v)))) throw new Ask(`${k} must be a date like 2027-01-15.`);
  return v;
}

function places(offers: Offer[]): Map<string, { name: string; coord: Coord }> {
  const m = new Map<string, { name: string; coord: Coord }>();
  const add = (key: string, name: string, coord: Coord) => { if (!m.has(fold(key))) m.set(fold(key), { name, coord }); };
  for (const o of offers) add(o.originName, o.originName, o.origin);
  for (const o of offers) add(o.destName, o.destName, o.dest);
  for (const [n, c] of HOMETOWNS) { add(n, n, c); for (const other of otherNames(n)) add(other, n, c); }
  // Local names last ("München" → Munich), so they never hide a real place.
  for (const o of offers) { add(o.originTown, o.originName, o.origin); add(o.destTown, o.destName, o.dest); }
  return m;
}

function countryCode(v: string): string | undefined {
  return Object.keys(COUNTRY_NAMES).find(c => fold(c) === fold(v) || fold(COUNTRY_NAMES[c]) === fold(v));
}

function describe(o: Option) {
  return {
    vans_price_eur: o.price,
    estimated_fuel_eur: Math.round(fuelCost(o.km)),
    total_km: Math.round(o.km),
    leave_between: [isoDay(o.from[0]), isoDay(o.until[0])],
    pickup_km_from_home: Math.round(o.pickupKm),
    vans: o.offers.map((v, i) => ({
      from: v.originName, to: v.destName,
      pickup_between: [isoDay(o.from[i]), isoDay(o.until[i])],
      ...(i > 0 ? { km_from_last_dropoff: Math.round(hopKm(o, i)), days_to_wait: Math.floor(waitDays(o, i)) } : {}),
      ...van(v),
    })),
  };
}

function van(v: Offer) {
  return {
    vehicle: v.model, company: v.brand, sleeps: v.sleeps, seats: v.seats, min_driver_age: v.minAge,
    price_eur: v.priceEur, distance_km: Math.round(v.distanceKm), included_km: v.freeKm,
    extra_km_eur: v.extraKmCents ? v.extraKmCents / 100 : undefined,
    days_to_deliver: Math.max(1, Math.round(v.periodHours / 24)),
    pickup_address: [v.originStreet, v.originTown].filter(Boolean).join(', '),
    dropoff_address: [v.destStreet, v.destTown].filter(Boolean).join(', '),
    movacar_reference: v.refkey,
  };
}

const BOOKING = 'Not bookable here. On movacar.com, search the pickup town and match movacar_reference. With several vans, each is its own booking: book all of them before leaving.';

export const TOOLS = [
  {
    name: 'find_trips',
    title: 'Find trips',
    description: 'Find ways to travel between places by driving rental vans or cars that need relocating (often €1 plus fuel), live from Movacar. Combines up to 3 vehicles when no single one goes there. Returns destination cities, easiest first, each with its best options and a link to show the user. Use this for any "how do I get from A to B" or "where could I go" question.',
    inputSchema: {
      type: 'object',
      properties: {
        from: { type: 'string', description: 'Where the traveller lives, e.g. "Bochum"' },
        from_lat: { type: 'number', description: 'Latitude of `from`. Give both coordinates whenever the place is a small town.' },
        from_lng: { type: 'number', description: 'Longitude of `from`' },
        to: { type: 'string', description: 'A city, a country in English ("Italy"), or "anywhere"' },
        round_trip: { type: 'boolean', description: 'Come back near home again' },
        leave_from: { type: 'string', description: 'Earliest departure, YYYY-MM-DD' },
        leave_until: { type: 'string', description: 'Latest departure, YYYY-MM-DD' },
        pickup_within_km: { type: 'number', description: 'How far from home the first pickup may be. Default 200; raise to 400 if little is found.' },
        one_van_only: { type: 'boolean', description: 'No changing vehicles on the way (one-way trips)' },
        one_euro_only: { type: 'boolean', description: 'Only €1 vehicles' },
        campers_only: { type: 'boolean', description: 'Only vehicles you can sleep in' },
        max_cities: { type: 'integer', description: 'Cities to return, 1 to 30. Default 10.' },
      },
      required: ['from', 'to'],
    },
    annotations: { readOnlyHint: true, openWorldHint: true },
  },
  {
    name: 'search_offers',
    title: 'Search single offers',
    description: 'Search the raw list of single vehicles that need relocating, e.g. "every VW California leaving Munich" or "what goes to Spain". Does not combine vehicles or consider where the traveller lives; use find_trips for planning.',
    inputSchema: {
      type: 'object',
      properties: {
        from: { type: 'string', description: 'Pickup city or country in English' },
        to: { type: 'string', description: 'Drop-off city or country in English' },
        vehicle: { type: 'string', description: 'Words in the vehicle or company name, e.g. "California"' },
        max_price_eur: { type: 'number' },
        min_sleeps: { type: 'number' },
        pickup_from: { type: 'string', description: 'Pickup possible on or after, YYYY-MM-DD' },
        pickup_until: { type: 'string', description: 'Pickup possible on or before, YYYY-MM-DD' },
        limit: { type: 'integer', description: '1 to 50. Default 20.' },
      },
    },
    annotations: { readOnlyHint: true, openWorldHint: true },
  },
];

const clamp = (v: number | undefined, lo: number, hi: number, def: number) => Math.min(hi, Math.max(lo, Math.round(v ?? def)));

async function findTrips(a: Args, site: string) {
  const now = Date.now();
  const { offers, at } = await liveOffers(now);
  const known = places(offers);

  const lat = num(a, 'from_lat'), lng = num(a, 'from_lng');
  const from = known.get(fold(text(a, 'from')));
  const home: Coord | undefined = lat !== undefined && lng !== undefined ? [lat, lng] : from?.coord;
  if (!home) throw new Ask(`I don't know where "${text(a, 'from')}" is. Call again with from_lat and from_lng.`);

  const wish = text(a, 'to');
  const code = countryCode(wish);
  const to = !wish || fold(wish) === 'anywhere' ? 'any' : code ? `country:${code}` : known.get(fold(wish))?.name;
  if (!to) throw new Ask(`No vehicle goes to "${wish}" right now. Try its country, or "anywhere".`);

  const start = day(a, 'leave_from'), end = day(a, 'leave_until');
  const within = clamp(num(a, 'pickup_within_km'), 10, 1000, 200);
  const round = a.round_trip === true, oneVan = a.one_van_only === true, eur1 = a.one_euro_only === true, campers = a.campers_only === true;
  const cities = plan(offers, {
    home, to, round, within, oneVan, eur1, campers, nowMs: now,
    ...(start ? { earliest: Date.parse(`${start}T00:00:00+01:00`) } : {}),
    ...(end ? { latest: Date.parse(`${end}T00:00:00+01:00`) + DAY } : {}),
  });

  const link = (trip: string) => {
    const p = new URLSearchParams({ from: from?.name ?? `here:${home[0].toFixed(2)},${home[1].toFixed(2)}`, to });
    if (round) p.set('back', '1');
    p.set('trip', trip);
    return `${site}/?${p}`;
  };
  const show = clamp(num(a, 'max_cities'), 1, 30, 10);
  return {
    offers_updated: new Date(at).toISOString(),
    cities_found: cities.length,
    ...(cities.length ? {} : { hint: 'Nothing matches. Try pickup_within_km 400, wider dates, fewer restrictions, or "anywhere".' }),
    cities: cities.slice(0, show).map(c => ({
      city: c.name, country: countryName(c.country),
      options: c.options.slice(0, show > 10 ? 1 : 3).map(o => ({ ...describe(o), link: link(o.id) })),
    })),
    booking: BOOKING,
  };
}

async function searchOffers(a: Args) {
  const now = Date.now();
  const { offers, at } = await liveOffers(now);
  const known = places(offers);
  const matcher = (v: string) => {
    if (!v) return () => true;
    const code = countryCode(v), name = known.get(fold(v))?.name;
    if (!code && !name) throw new Ask(`Nothing leaves from or goes to "${v}" right now. Try the country or a bigger city nearby.`);
    return (city: string, country: string) => (code ? country === code : city === name);
  };
  const from = matcher(text(a, 'from')), to = matcher(text(a, 'to'));
  const words = fold(text(a, 'vehicle')).split(/\s+/).filter(Boolean);
  const start = day(a, 'pickup_from'), end = day(a, 'pickup_until');
  const maxPrice = num(a, 'max_price_eur') ?? Infinity, sleeps = num(a, 'min_sleeps') ?? 0;
  const hits = offers.filter(o =>
    Date.parse(o.endUtc) >= now && from(o.originName, o.originCountry) && to(o.destName, o.destCountry)
    && o.priceEur <= maxPrice && (o.sleeps ?? 0) >= sleeps
    && (!start || isoDay(Date.parse(o.endUtc)) >= start) && (!end || isoDay(Date.parse(o.startUtc)) <= end)
    && words.every(w => fold(`${o.model} ${o.brand ?? ''}`).includes(w)),
  ).sort((x, y) => x.priceEur - y.priceEur || x.startUtc.localeCompare(y.startUtc));
  return {
    offers_updated: new Date(at).toISOString(),
    offers_found: hits.length,
    offers: hits.slice(0, clamp(num(a, 'limit'), 1, 50, 20)).map(o => ({
      from: o.originName, to: o.destName, to_country: countryName(o.destCountry),
      pickup_between: [isoDay(Math.max(now, Date.parse(o.startUtc))), isoDay(Date.parse(o.endUtc))], ...van(o),
    })),
    booking: BOOKING,
  };
}

/** Run a tool. null = no such tool. Problems come back as isError results. */
export async function callTool(name: string, args: Args, site: string) {
  if (!TOOLS.some(t => t.name === name)) return null;
  try {
    const out = name === 'find_trips' ? await findTrips(args, site) : await searchOffers(args);
    return { content: [{ type: 'text', text: JSON.stringify(out) }] };
  } catch (e) {
    if (!(e instanceof Ask)) console.error('mcp tool failed', name, e);
    return { isError: true, content: [{ type: 'text', text: e instanceof Ask ? e.message : 'Movacar isn’t answering right now. Try again in a few minutes.' }] };
  }
}
