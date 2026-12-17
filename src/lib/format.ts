// Display formatting, pinned to Europe/Berlin so server and browser agree.

const TZ = 'Europe/Berlin';
const DAY = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: TZ });
const WDAY = new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: TZ });
const NUM = new Intl.NumberFormat('en-GB');

export const fmtDay = (t: number) => DAY.format(t);
export const fmtWeekday = (t: number) => WDAY.format(t);
export const fmtKm = (km: number) => `${NUM.format(Math.round(km))} km`;
export const fmtEur = (eur: number) => `€${Number.isInteger(eur) ? NUM.format(eur) : eur.toFixed(2)}`;
export const days = (n: number) => `${n} ${n === 1 ? 'day' : 'days'}`;

/** "18 Dec" or "18 to 22 Dec" or "30 Dec to 3 Jan" */
export function fmtRange(from: number, to: number, f = fmtDay): string {
  const a = f(from), b = f(to);
  if (a === b) return a;
  const [da, ma] = a.split(' '), [, mb] = b.split(' ');
  return f === fmtDay && ma === mb ? `${da} to ${b}` : `${a} to ${b}`;
}

/** Rough hours behind the wheel, "about 9 h". */
export const fmtDrive = (km: number) => `about ${Math.max(1, Math.round(km / 85))} h`;

export function fmtAgo(iso: string, nowMs: number): string {
  const m = Math.max(0, Math.round((nowMs - Date.parse(iso)) / 60_000));
  return m < 2 ? 'just now' : m < 60 ? `${m} min ago` : m < 2880 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} days ago`;
}
