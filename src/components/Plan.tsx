'use client';
import { useState, type ReactNode } from 'react';
import { ArrowLeft, ExternalLink } from 'lucide-react';
import type { Coord } from '@/lib/types';
import { fuelCost, hopKm, waitDays, type Option } from '@/lib/planner';
import { days, fmtDrive, fmtEur, fmtKm, fmtRange, fmtWeekday } from '@/lib/format';
import { lengthText, pickupText, vansText } from './Results';

type Props = {
  option: Option;
  home: Coord | null;
  round: boolean;
  others: Option[];
  onOpen: (o: Option) => void;
  onBack: () => void;
  saved: boolean;
  onSave: () => void;
};

const transit = (from: Coord, to: Coord) =>
  `https://www.google.com/maps/dir/?api=1&origin=${from.join(',')}&destination=${to.join(',')}&travelmode=transit`;

export default function Plan({ option: o, home, round, others, onOpen, onBack, saved, onSave }: Props) {
  const first = o.offers[0], last = o.offers[o.offers.length - 1];
  const many = o.offers.length > 1;
  const fuel = Math.round(fuelCost(o.km) / 10) * 10;
  const minAge = Math.max(...o.offers.map(x => x.minAge ?? 0));
  const [shared, setShared] = useState(false);

  async function share() {
    try {
      if (navigator.share && window.matchMedia('(pointer: coarse)').matches) await navigator.share({ url: window.location.href });
      else { await navigator.clipboard.writeText(window.location.href); setShared(true); setTimeout(() => setShared(false), 1800); }
    } catch { /* dismissed */ }
  }

  let n = 0;
  return (
    <article className="plan">
      <div className="plan-bar">
        <button className="text-btn" onClick={onBack}><ArrowLeft size={18} strokeWidth={1.5} aria-hidden />Back</button>
        <span>
          <button className="text-btn" onClick={onSave} aria-pressed={saved}>{saved ? 'Saved' : 'Save'}</button>
          <button className="text-btn" onClick={share}>{shared ? 'Link copied' : 'Share'}</button>
        </span>
      </div>

      <h1>{first.originName} to {many && round ? o.offers.slice(0, -1).map(x => x.destName).join(', ') + ' and back' : last.destName}</h1>
      <p className="plan-sum">
        <b>{fmtEur(o.price)}</b> for {many ? `${o.offers.length} vans` : 'the van'}, plus about <b>{fmtEur(fuel)}</b> for fuel.{' '}
        {fmtKm(o.km)} in total.{minAge > 18 && ` Drivers must be at least ${minAge}.`}
      </p>

      <ol className="steps">
        {home && o.pickupKm >= 12 && (
          <Step n={++n} title={`Get to ${first.originName}`}>
            <p>It’s about {fmtKm(Math.round(o.pickupKm / 5) * 5)} from you. <a href={transit(home, first.origin)} target="_blank" rel="noreferrer">Find a train</a></p>
          </Step>
        )}
        {o.offers.map((v, i) => {
          const hop = hopKm(o, i), wait = Math.floor(waitDays(o, i));
          const over = Math.round(v.distanceKm - v.freeKm);
          return (
            <Step key={v.id} n={++n} title={i === 0 ? `Pick up the van in ${v.originName}` : `Change to the next van in ${v.originName}`}>
              {i > 0 && (hop > 3 || wait > 0) && (
                <p className="heads-up">
                  {hop > 3 && <>The next pickup is {fmtKm(hop)} from where you drop the last van. <a href={transit(o.offers[i - 1].dest, v.origin)} target="_blank" rel="noreferrer">Directions</a> </>}
                  {wait > 0 && <>You’ll have at least {days(wait)} in between before it’s available.</>}
                </p>
              )}
              <p><b>{fmtRange(o.from[i], o.until[i], fmtWeekday)}</b>{v.originStreet && <>, {v.originStreet}{v.originTown !== v.originName && `, ${v.originTown}`}</>}</p>
              <div className="van">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {v.imageUrl && <img src={v.imageUrl} alt="" loading="lazy" referrerPolicy="no-referrer" />}
                <div>
                  <span className="van-name">{v.model}</span>
                  <span>{[v.brand, v.sleeps ? `sleeps ${v.sleeps}` : v.seats && `${v.seats} seats`].filter(Boolean).join(', ')}</span>
                </div>
                <span className="van-price">{fmtEur(v.priceEur)}</span>
              </div>
              <p>
                Drive to <b>{v.destName}</b>: {fmtKm(v.distanceKm)}, {fmtDrive(v.distanceKm)}. You have {days(Math.max(1, Math.round(v.periodHours / 24)))} to bring it
                {v.destStreet ? ` to ${v.destStreet}${v.destTown !== v.destName ? `, ${v.destTown}` : ''}` : ' there'}.
                {over > 0 && v.extraKmCents ? ` Only ${fmtKm(v.freeKm)} are included, so expect about ${fmtEur(Math.round(over * v.extraKmCents / 100))} extra.` : ''}
              </p>
              <Ref code={v.refkey} />
            </Step>
          );
        })}
        {round && o.backKm >= 12 && home && (
          <Step n={++n} title="Get home">
            <p>{last.destName} is about {fmtKm(Math.round(o.backKm / 5) * 5)} from home. <a href={transit(last.dest, home)} target="_blank" rel="noreferrer">Find a train</a></p>
          </Step>
        )}
      </ol>

      <div className="book">
        <a className="btn" href="https://movacar.com/de-DE/home" target="_blank" rel="noreferrer">Book on Movacar<ExternalLink size={16} strokeWidth={1.5} aria-hidden /></a>
        <p>Search {first.originName === first.originTown ? '' : `${first.originTown} (`}{first.originName}{first.originName === first.originTown ? '' : ')'} there and pick the van with the same reference number.{many && ' Book every van before you leave: each one is its own booking.'}</p>
      </div>

      {others.length > 0 && (
        <section className="others">
          <h2>Other ways to do it</h2>
          <ul className="cities">
            {others.map(x => (
              <li key={x.id}>
                <button className="city" onClick={() => onOpen(x)}>
                  <span className="city-main">
                    <span className="other-name">{pickupText(x)}</span>
                    <span>{vansText(x)}</span>
                    <span>Leave {fmtRange(x.from[0], x.until[0])}, {lengthText(x)}</span>
                  </span>
                  <span className="city-price">{fmtEur(x.price)}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </article>
  );
}

function Step({ n, title, children }: { n: number; title: string; children: ReactNode }) {
  return (
    <li className="step">
      <span className="step-n" aria-hidden>{n}</span>
      <h2>{title}</h2>
      {children}
    </li>
  );
}

function Ref({ code }: { code: string }) {
  const [ok, setOk] = useState(false);
  return (
    <button
      className="ref"
      onClick={async () => { try { await navigator.clipboard.writeText(code); setOk(true); setTimeout(() => setOk(false), 1500); } catch { /* blocked */ } }}
    >{ok ? 'Copied' : <>Reference <code>{code}</code></>}</button>
  );
}
