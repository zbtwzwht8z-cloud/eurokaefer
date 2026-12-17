// Run the planner on data/snapshot.json for real questions and check it.
// Usage: npm run snapshot && npm run engine:sanity
import { readFileSync } from 'node:fs';
import { plan, type Query } from '../src/lib/planner';
import type { Coord, Offer } from '../src/lib/types';

const snap = JSON.parse(readFileSync(new URL('../data/snapshot.json', import.meta.url), 'utf-8')) as { generated: string; offers: Offer[] };
const nowMs = Date.parse(snap.generated);
const base = { round: false, within: 200, oneVan: false, eur1: false, campers: false, nowMs };
const CITIES: Record<string, Coord> = { Bochum: [51.48, 7.22], Munich: [48.14, 11.58], Hamburg: [53.55, 9.99], Cologne: [50.94, 6.96] };
let bad = 0;
const fail = (m: string) => { console.error('✗', m); bad++; };

function ask(label: string, q: Query, show = 0) {
  const t = performance.now(), cities = plan(snap.offers, q);
  console.log(`${label}: ${cities.length} cities · ${Math.round(performance.now() - t)} ms`);
  for (const c of cities.slice(0, show)) {
    const o = c.options[0];
    console.log(`   ${c.name} €${o.price} · ${o.offers.map(x => x.originName).join(' → ')} → ${o.offers.at(-1)!.destName} · pickup ${Math.round(o.pickupKm)} km · ${o.minDays.toFixed(1)} d · ${c.options.length} options`);
  }
  for (const c of cities) for (const o of c.options) {
    if (o.offers.length > 3) fail(`${label}: more than 3 vans`);
    if (o.pickupKm > q.within + 1) fail(`${label}: pickup too far`);
    if (q.round && o.backKm > Math.max(q.within, 60) + 1) fail(`${label}: round trip doesn't come home`);
    if (o.from.some((f, i) => f > o.until[i] || f < nowMs)) fail(`${label}: impossible dates`);
    if (q.eur1 && o.offers.some(x => x.priceEur > 1)) fail(`${label}: paid van in €1 search`);
  }
  return cities;
}
for (const [name, home] of Object.entries(CITIES)) {
  ask(`${name} → Italy`, { ...base, home, to: 'country:IT' }, name === 'Bochum' ? 10 : 2);
  ask(`${name} → anywhere`, { ...base, home, to: 'any' }, name === 'Bochum' ? 6 : 0);
  ask(`${name} → anywhere and back`, { ...base, home, to: 'any', round: true }, name === 'Bochum' ? 6 : 0);
  ask(`${name} → Italy and back, 400 km`, { ...base, home, to: 'country:IT', round: true, within: 400 }, name === 'Bochum' ? 3 : 0);
}
// Every place with a live departure must lead somewhere.
for (const o of new Map(snap.offers.map(o => [o.originName, o])).values()) {
  if (!plan(snap.offers, { ...base, home: o.origin, to: o.destName, within: 50 }).length) fail(`${o.originName} → ${o.destName} finds nothing`);
}
if (snap.offers.some(o => !o.originCountry || !o.destCountry)) fail('offer without a country');
console.log(bad ? `\n✗ ${bad} problems` : '\n✓ all checks pass');
process.exit(bad ? 1 : 0);
