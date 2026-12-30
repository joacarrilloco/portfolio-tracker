import { addDays, daysBetween } from '../core/dates.ts';
import type { Asset, Dividend, MarketData } from '../core/types.ts';

export const DEMO_START = '2023-01-01';

export const DEMO_ASSETS: Asset[] = [
  { id: 'CAD', name: 'Canadian dollar', kind: 'cash', currency: 'CAD', group: 'Cash' },
  { id: 'USD', name: 'US dollar', kind: 'cash', currency: 'USD', group: 'Cash' },
  { id: 'VOO', name: 'Vanguard S&P 500 ETF', kind: 'equity', currency: 'USD', group: 'US equity' },
  { id: 'QQQ', name: 'Invesco QQQ (Nasdaq-100)', kind: 'equity', currency: 'USD', group: 'US equity' },
  { id: 'NKE', name: 'Nike', kind: 'equity', currency: 'USD', group: 'US equity' },
  { id: 'XIC', name: 'iShares Canadian market ETF', kind: 'equity', currency: 'CAD', group: 'Canadian equity' },
  { id: 'XEF', name: 'iShares international ETF', kind: 'equity', currency: 'CAD', group: 'International equity' },
  { id: 'ZAG', name: 'BMO Canadian bond ETF', kind: 'equity', currency: 'CAD', group: 'Fixed income' },
  { id: 'AAPL', name: 'Apple', kind: 'equity', currency: 'USD', group: 'Technology' },
  { id: 'NVDA', name: 'NVIDIA', kind: 'equity', currency: 'USD', group: 'Technology' },
  { id: 'BTC', name: 'Bitcoin', kind: 'crypto', currency: 'USD', group: 'Crypto' },
  { id: 'FBTC', name: 'Fidelity Bitcoin ETF', kind: 'equity', currency: 'CAD', group: 'Crypto' },
];

export interface Quotes { closes: Map<string, number>; dividends: Dividend[] }
export interface RateObservation { date: string; usdcad?: number; policyRate?: number }

/** Spreads trading-day values over every calendar day, carrying the last one forward. */
function everyDay(name: string, days: number, known: Map<string, number>): number[] {
  const first = [...known.keys()].sort()[0];
  if (first === undefined || first > addDays(DEMO_START, 7)) throw new Error(`No ${name} data at the start of the demo`);
  // Observations from just before the start cover New Year's Day.
  let last = known.get(first)!;
  for (let d = first; d < DEMO_START; d = addDays(d, 1)) last = known.get(d) ?? last;
  return Array.from({ length: days }, (_, i) => (last = known.get(addDays(DEMO_START, i)) ?? last));
}

export function buildMarket(end: string, quotes: Record<string, Quotes>, rates: RateObservation[]): MarketData {
  const days = daysBetween(DEMO_START, end) + 1;
  if (days < 1) throw new Error(`The demo starts on ${DEMO_START}`);
  const closes: MarketData['closes'] = {}, dividends: MarketData['dividends'] = {};
  for (const { id, kind } of DEMO_ASSETS) {
    if (kind === 'cash') continue;
    const q = quotes[id];
    if (!q) throw new Error(`No quotes for ${id}`);
    closes[id] = everyDay(id, days, q.closes);
    dividends[id] = q.dividends.filter(d => d.date >= DEMO_START && d.date <= end).sort((a, b) => (a.date < b.date ? -1 : 1));
  }
  const rate = (pick: (r: RateObservation) => number | undefined) =>
    new Map(rates.flatMap(r => { const v = pick(r); return v === undefined ? [] : [[r.date, v] as const]; }));
  return {
    start: DEMO_START, days, closes, dividends,
    usdcad: everyDay('exchange rate', days, rate(r => r.usdcad)),
    policyRate: everyDay('policy rate', days, rate(r => r.policyRate)),
  };
}
