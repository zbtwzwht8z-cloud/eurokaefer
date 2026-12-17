'use client';
import { ChevronRight } from 'lucide-react';
import type { City, Option } from '@/lib/planner';
import { countryName } from '@/lib/places';
import { days, fmtEur, fmtKm, fmtRange } from '@/lib/format';
import { fromLabel, toLabel, type Ask } from './Search';

type Props = {
  ask: Ask;
  cities: City[];
  onOpen: (o: Option) => void;
  onHover: (name: string | null) => void;
  onChange: (patch: Partial<Ask>) => void;
};

/** "Pick up in Bochum, where you are" / "Pick up in Marburg, 160 km away" */
export function pickupText(o: Option): string {
  const name = o.offers[0].originName;
  return o.pickupKm < 12 ? `Starts in ${name}` : `Starts in ${name}, ${fmtKm(Math.round(o.pickupKm / 5) * 5)} from you`;
}

export function vansText(o: Option): string {
  const n = o.offers.length;
  if (n === 1) return 'One van all the way';
  const at = o.offers.slice(0, -1).map(x => x.destName);
  return `Change vans in ${at.join(' and ')}`;
}

export function lengthText(o: Option): string {
  if (o.offers.length === 1) return `${days(Math.max(1, Math.floor(o.offers[0].periodHours / 24)))} to get there`;
  return `takes at least ${days(Math.max(1, Math.ceil(o.minDays)))}`;
}

export default function Results({ ask, cities, onOpen, onHover, onChange }: Props) {
  const heading = ask.round
    ? `${cap(fromLabel(ask.from))} to ${toLabel(ask.to)} and back`
    : `${cap(fromLabel(ask.from))} to ${toLabel(ask.to)}`;

  return (
    <section className="results" aria-live="polite">
      <header className="results-head">
        <h1>{heading}</h1>
        <p>{cities.length === 0 ? 'Nothing right now' : cities.length === 1 ? 'Here’s how you can get there' : `${cities.length} places you can get to`}</p>
      </header>

      <div className="filters">
        <label className="pick">
          <span className="sr">Pickup distance</span>
          <select value={ask.within} onChange={e => onChange({ within: Number(e.target.value) })}>
            <option value={50}>Pickup near me (50 km)</option>
            <option value={200}>Pickup up to 200 km away</option>
            <option value={400}>Pickup up to 400 km away</option>
          </select>
        </label>
        <Toggle on={ask.eur1} label="€1 vans only" onClick={() => onChange({ eur1: !ask.eur1 })} />
        {!ask.round && <Toggle on={ask.oneVan} label="No changing vans" onClick={() => onChange({ oneVan: !ask.oneVan })} />}
        <Toggle on={ask.campers} label="Campers only" onClick={() => onChange({ campers: !ask.campers })} />
      </div>

      {cities.length === 0 ? <Nothing ask={ask} onChange={onChange} /> : (
        <ul className="cities">
          {cities.map(c => {
            const o = c.options[0];
            return (
              <li key={c.name}>
                <button className="city" onClick={() => onOpen(o)} onMouseEnter={() => onHover(c.name)} onMouseLeave={() => onHover(null)} onFocus={() => onHover(c.name)} onBlur={() => onHover(null)}>
                  <span className="city-main">
                    <span className="city-name">{c.name}{ask.to.startsWith('country:') ? '' : <small>{countryName(c.country)}</small>}</span>
                    <span>{pickupText(o)}</span>
                    <span>{vansText(o)}</span>
                    <span>Leave {fmtRange(o.from[0], o.until[0])}, {lengthText(o)}</span>
                  </span>
                  <span className="city-price">{fmtEur(o.price)}</span>
                  <ChevronRight className="city-go" size={18} strokeWidth={1.5} aria-hidden />
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

function Toggle({ on, label, onClick }: { on: boolean; label: string; onClick: () => void }) {
  return <button type="button" className={'chip' + (on ? ' is-on' : '')} aria-pressed={on} onClick={onClick}>{label}</button>;
}

function Nothing({ ask, onChange }: { ask: Ask; onChange: (p: Partial<Ask>) => void }) {
  const tips: Array<[string, Partial<Ask>]> = [];
  if (ask.day) tips.push(['Leave any time', { day: '' }]);
  if (ask.eur1) tips.push(['Include vans over €1', { eur1: false }]);
  if (ask.oneVan) tips.push(['Allow changing vans', { oneVan: false }]);
  if (ask.campers) tips.push(['Include normal cars', { campers: false }]);
  if (ask.within < 400) tips.push([`Pick up to ${ask.within < 200 ? 200 : 400} km away`, { within: ask.within < 200 ? 200 : 400 }]);
  if (ask.round) tips.push(['Go one way instead', { round: false }]);
  if (ask.to !== 'any') tips.push(['See everywhere you can go', { to: 'any' }]);
  return (
    <div className="nothing">
      <p>No van is going that way at the moment. New ones appear every day. You could try:</p>
      <div className="quick">{tips.slice(0, 4).map(([l, p]) => <button key={l} className="chip" onClick={() => onChange(p)}>{l}</button>)}</div>
    </div>
  );
}
