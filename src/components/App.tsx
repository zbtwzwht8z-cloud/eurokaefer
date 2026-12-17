'use client';
import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import type { Coord, OfferFeed } from '@/lib/types';
import { optionById, plan, type Option } from '@/lib/planner';
import { HOMETOWNS } from '@/lib/places';
import { fmtAgo } from '@/lib/format';
import { loadJSON, saveJSON } from '@/lib/storage';
import Search, { DEFAULT_ASK, type Ask } from './Search';
import Results from './Results';
import Plan from './Plan';

const RouteMap = dynamic(() => import('./RouteMap'), { ssr: false });

type Saved = { id: string; title: string; url: string };
const DAY = 86_400_000;

export default function App({ feed }: { feed: OfferFeed }) {
  const [ask, setAsk] = useState<Ask>(DEFAULT_ASK);
  const [tripId, setTripId] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.parse(feed.generated));
  const [hover, setHover] = useState<string | null>(null);
  const [saved, setSaved] = useState<Saved[]>([]);
  const panel = useRef<HTMLDivElement>(null);
  const listScroll = useRef(0);

  // ── URL ⇄ state. Opening a trip is a real history entry, so the phone's
  //    back button returns to the list. ────────────────────────────────────
  const readUrl = useCallback(() => {
    const p = new URLSearchParams(window.location.search);
    setAsk(p.size ? fromParams(p) : { ...DEFAULT_ASK, from: loadJSON<string>('ek:home') ?? '' });
    setTripId(p.get('trip'));
  }, []);

  /* eslint-disable react-hooks/set-state-in-effect -- the page is static, so browser state is only readable after hydration */
  useEffect(() => {
    readUrl();
    setSaved(loadJSON<Saved[]>('ek:trips') ?? []);
    setNowMs(Date.now());
    setReady(true);
    window.addEventListener('popstate', readUrl);
    return () => window.removeEventListener('popstate', readUrl);
  }, [readUrl]);
  /* eslint-enable react-hooks/set-state-in-effect */

  const go = useCallback((next: Ask, trip: string | null, push: boolean) => {
    const qs = toParams(next, trip).toString();
    window.history[push ? 'pushState' : 'replaceState'](null, '', qs ? `?${qs}` : window.location.pathname);
    setAsk(next);
    setTripId(trip);
  }, []);

  const change = useCallback((patch: Partial<Ask>) => {
    const next = { ...ask, ...patch };
    if (patch.from !== undefined) saveJSON('ek:home', patch.from);
    go(next, null, false);
  }, [ask, go]);

  // ── Answers ──────────────────────────────────────────────────────────────
  const coords = useMemo(() => {
    const m = new Map<string, Coord>(HOMETOWNS);
    for (const o of feed.offers) { m.set(o.originName, o.origin); if (!m.has(o.destName)) m.set(o.destName, o.dest); }
    return m;
  }, [feed.offers]);

  const home = useMemo<Coord | null>(() => {
    if (ask.from.startsWith('here:')) {
      const [a, b] = ask.from.slice(5).split(',').map(Number);
      return Number.isFinite(a) && Number.isFinite(b) ? [a, b] : null;
    }
    return coords.get(ask.from) ?? null;
  }, [ask.from, coords]);

  const q = useDeferredValue(ask);
  const cities = useMemo(() => {
    if (!home || !q.to) return [];
    const day = q.day ? Date.parse(`${q.day}T00:00:00+01:00`) : NaN;
    return plan(feed.offers, {
      home, to: q.to, round: q.round, within: q.within, oneVan: q.oneVan, eur1: q.eur1, campers: q.campers, nowMs,
      ...(Number.isFinite(day) ? { earliest: day - 2 * DAY, latest: day + 3 * DAY } : {}),
    });
  }, [feed.offers, home, q, nowMs]);

  const option = useMemo(() => (tripId ? optionById(tripId, feed.offers, home, nowMs) : null), [tripId, feed.offers, home, nowMs]);
  const others = useMemo(() => cities.find(c => c.options.some(o => o.id === tripId))?.options.filter(o => o.id !== tripId) ?? [], [cities, tripId]);

  const open = useCallback((o: Option) => {
    if (!tripId) listScroll.current = panel.current?.scrollTop || window.scrollY;
    go(ask, o.id, !tripId);
    setHover(null);
    requestAnimationFrame(() => { panel.current?.scrollTo(0, 0); if (window.matchMedia('(max-width: 860px)').matches) window.scrollTo(0, 0); });
  }, [ask, go, tripId]);

  const back = useCallback(() => {
    go(ask, null, false);
    requestAnimationFrame(() => { panel.current?.scrollTo(0, listScroll.current); if (window.matchMedia('(max-width: 860px)').matches) window.scrollTo(0, listScroll.current); });
  }, [ask, go]);

  function toggleSave() {
    if (!option) return;
    const title = `${option.offers[0].originName} to ${option.offers.map(o => o.destName).join(', ')}`;
    const next = saved.some(s => s.id === option.id) ? saved.filter(s => s.id !== option.id) : [{ id: option.id, title, url: window.location.search }, ...saved];
    setSaved(next);
    saveJSON('ek:trips', next);
  }

  const asked = !!home && !!ask.to;
  const inTrip = !!tripId && ready;

  return (
    <div className={'app' + (inTrip ? ' in-trip' : asked ? ' asked' : '')}>
      <div className="panel" ref={panel}>
        {/* Plain link: a fresh start, state included */}
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
        <a className="brand" href="/"><span aria-hidden>🚐</span> Eurokäfer</a>

        {inTrip ? (
          option ? (
            <Plan key={option.id} option={option} home={home} round={ask.round} others={others} onOpen={open} onBack={back} saved={saved.some(s => s.id === option.id)} onSave={toggleSave} />
          ) : (
            <div className="nothing">
              <h1>This trip is gone</h1>
              <p>Someone booked one of the vans, or its dates have passed.</p>
              <div className="quick"><button className="chip" onClick={back}>See what’s available now</button></div>
            </div>
          )
        ) : (
          <>
            {!asked && (
              <header className="intro">
                <h1>Drive a van across Europe for €1</h1>
                <p>Rental companies need their vans moved between cities. You drive one there, pay €1 or so plus fuel, and get a few days with it.</p>
              </header>
            )}
            <Search ask={ask} offers={feed.offers} today={new Date(nowMs).toISOString().slice(0, 10)} onChange={change} />
            {asked && <Results ask={ask} cities={cities} onOpen={open} onHover={setHover} onChange={change} />}
            {!asked && saved.length > 0 && (
              <section className="saved">
                <h2>Saved trips</h2>
                <ul>{saved.map(s => <li key={s.id}><a href={`/${s.url}`}>{s.title}</a></li>)}</ul>
              </section>
            )}
            <footer className="foot">
              {feed.error ? 'Movacar isn’t answering right now. Try again in a few minutes.' : `${feed.offers.length} vans from Movacar, updated ${ready ? fmtAgo(feed.generated, nowMs) : 'just now'}.`} Not affiliated with Movacar.
            </footer>
          </>
        )}
      </div>
      <div className="mapwrap">
        <RouteMap home={home} cities={inTrip ? [] : cities} option={inTrip ? option : null} hover={hover} onOpen={open} />
      </div>
    </div>
  );
}

function toParams(a: Ask, trip: string | null): URLSearchParams {
  const p = new URLSearchParams();
  if (a.from) p.set('from', a.from);
  if (a.to) p.set('to', a.to);
  if (a.round) p.set('back', '1');
  if (a.day) p.set('day', a.day);
  if (a.within !== DEFAULT_ASK.within) p.set('within', String(a.within));
  if (a.oneVan) p.set('onevan', '1');
  if (a.eur1) p.set('eur1', '1');
  if (a.campers) p.set('campers', '1');
  if (trip) p.set('trip', trip);
  return p;
}

function fromParams(p: URLSearchParams): Ask {
  const within = Number(p.get('within'));
  return {
    from: p.get('from') ?? '', to: p.get('to') ?? '', round: p.get('back') === '1',
    day: /^\d{4}-\d{2}-\d{2}$/.test(p.get('day') ?? '') ? p.get('day')! : '',
    within: [50, 200, 400].includes(within) ? within : DEFAULT_ASK.within,
    oneVan: p.get('onevan') === '1', eur1: p.get('eur1') === '1', campers: p.get('campers') === '1',
  };
}
