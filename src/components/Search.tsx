'use client';
import { useMemo, useState } from 'react';
import { ArrowUpDown, LocateFixed } from 'lucide-react';
import type { Offer } from '@/lib/types';
import { countryName, HOMETOWNS, otherNames } from '@/lib/places';
import PlaceInput, { type PlaceOption } from './PlaceInput';

export type Ask = {
  from: string;            // place name, or "here:lat,lng"
  to: string;              // '' = not chosen, 'any', 'country:IT', place name
  round: boolean;
  day: string;             // '' = any time, else yyyy-mm-dd
  within: number;
  oneVan: boolean;
  eur1: boolean;
  campers: boolean;
};

export const DEFAULT_ASK: Ask = {
  from: '', to: '', round: false, day: '', within: 200, oneVan: false, eur1: false, campers: false,
};

type Props = { ask: Ask; offers: Offer[]; today: string; onChange: (patch: Partial<Ask>) => void };

const QUICK: Array<[string, string]> = [
  ['any', 'Anywhere'], ['country:IT', 'Italy'], ['country:FR', 'France'], ['country:ES', 'Spain'], ['country:AT', 'Austria'],
];

export function toLabel(to: string): string {
  return to === 'any' ? 'anywhere' : to.startsWith('country:') ? countryName(to.slice(8)) : to;
}
export const fromLabel = (from: string) => (from.startsWith('here:') ? 'your location' : from);

export default function Search({ ask, offers, today, onChange }: Props) {
  const [locating, setLocating] = useState<'idle' | 'busy' | 'failed'>('idle');

  const fromOptions = useMemo<PlaceOption[]>(() => {
    const towns = new Map<string, Set<string>>(HOMETOWNS.map(([n]) => [n, new Set(otherNames(n))]));
    for (const o of offers) {
      if (!towns.has(o.originName)) towns.set(o.originName, new Set());
      towns.get(o.originName)!.add(o.originTown);
      if (!towns.has(o.destName)) towns.set(o.destName, new Set([o.destTown]));
    }
    const list = [...towns].sort((a, b) => a[0].localeCompare(b[0])).map(([n, t]) => ({ value: n, label: n, search: [...t].join(' ') }));
    return ask.from.startsWith('here:') ? [{ value: ask.from, label: 'Your location' }, ...list] : list;
  }, [offers, ask.from]);

  const toOptions = useMemo<PlaceOption[]>(() => {
    const countries = new Map<string, number>();
    const cities = new Map<string, { country: string; towns: Set<string> }>();
    for (const o of offers) {
      countries.set(o.destCountry, (countries.get(o.destCountry) ?? 0) + 1);
      if (!cities.has(o.destName)) cities.set(o.destName, { country: o.destCountry, towns: new Set() });
      cities.get(o.destName)!.towns.add(o.destTown);
    }
    return [
      { value: 'any', label: 'Anywhere', group: 'Countries' },
      ...[...countries].sort((a, b) => b[1] - a[1]).map(([c]) => ({ value: `country:${c}`, label: countryName(c), group: 'Countries' })),
      ...[...cities].sort((a, b) => a[0].localeCompare(b[0])).map(([n, c]) => ({
        value: n, label: n, hint: countryName(c.country), group: 'Cities', search: [...c.towns, countryName(c.country)].join(' '),
      })),
    ];
  }, [offers]);

  function locate() {
    if (!navigator.geolocation) { setLocating('failed'); return; }
    setLocating('busy');
    navigator.geolocation.getCurrentPosition(
      p => { setLocating('idle'); onChange({ from: `here:${p.coords.latitude.toFixed(2)},${p.coords.longitude.toFixed(2)}` }); },
      () => setLocating('failed'),
      { timeout: 10_000 },
    );
  }

  const isCity = (v: string) => toOptions.some(o => o.group === 'Cities' && o.value === v);
  const canSwap = isCity(ask.to) && isCity(ask.from);

  return (
    <form className="search" role="search" onSubmit={e => e.preventDefault()}>
      <div className="seg" role="radiogroup" aria-label="Trip type">
        {([[false, 'One way'], [true, 'There and back']] as const).map(([v, label]) => (
          <button key={label} type="button" role="radio" aria-checked={ask.round === v} className={ask.round === v ? 'is-on' : undefined} onClick={() => onChange({ round: v })}>{label}</button>
        ))}
      </div>

      <div className="fields">
        <div className="field-row">
          <PlaceInput label="From" value={ask.from} placeholder="Where do you live?" options={fromOptions} onChange={from => onChange({ from })} />
          <button type="button" className="field-btn" onClick={locate} aria-label="Use my location" title="Use my location">
            <LocateFixed size={18} strokeWidth={1.5} />
          </button>
        </div>
        <div className="field-row">
          <PlaceInput label="To" value={ask.to} placeholder="City or country" options={toOptions} onChange={to => onChange({ to })} />
          {canSwap && (
            <button type="button" className="field-btn" onClick={() => onChange({ from: ask.to, to: ask.from })} aria-label="Swap from and to" title="Swap">
              <ArrowUpDown size={18} strokeWidth={1.5} />
            </button>
          )}
        </div>
        <div className="field-row">
          <div className="field">
            <label className="field-label" htmlFor="day">Leaving</label>
            <select id="day" value={ask.day ? 'day' : ''} onChange={e => onChange({ day: e.target.value ? today : '' })}>
              <option value="">Any time</option>
              <option value="day">Around a date</option>
            </select>
          </div>
          {ask.day && <input className="day-input" type="date" aria-label="Leaving around" min={today} value={ask.day} onChange={e => onChange({ day: e.target.value })} />}
        </div>
      </div>
      {locating === 'busy' && <p className="hint">Finding you…</p>}
      {locating === 'failed' && <p className="hint">Couldn’t get your location. Type your city instead.</p>}

      {!ask.to && (
        <div className="quick">
          {QUICK.filter(([v]) => toOptions.some(o => o.value === v)).map(([v, label]) => (
            <button key={v} type="button" className="chip" onClick={() => onChange({ to: v })}>{label}</button>
          ))}
        </div>
      )}
    </form>
  );
}
