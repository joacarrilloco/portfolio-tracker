import { addDays, daysBetween, isWeekend } from '../core/dates.ts';
import type { Asset, Dividend, MarketData } from '../core/types.ts';
import { normal, seeded } from './random.ts';

export const DEMO_START = '2023-01-01';

/** Generic names on purpose: every price here is simulated, not a quote for a real security. */
export const DEMO_ASSETS: Asset[] = [
  { id: 'CAD', name: 'Canadian dollar', kind: 'cash', currency: 'CAD', group: 'Cash' },
  { id: 'USD', name: 'US dollar', kind: 'cash', currency: 'USD', group: 'Cash' },
  { id: 'US500', name: 'US 500 fund', kind: 'equity', currency: 'USD', group: 'US equity' },
  { id: 'NAS100', name: 'Nasdaq 100 fund', kind: 'equity', currency: 'USD', group: 'US equity' },
  { id: 'RETAIL', name: 'Retail company', kind: 'equity', currency: 'USD', group: 'US equity' },
  { id: 'CANADA', name: 'Canadian market fund', kind: 'equity', currency: 'CAD', group: 'Canadian equity' },
  { id: 'WORLD', name: 'International fund', kind: 'equity', currency: 'CAD', group: 'International equity' },
  { id: 'BONDS', name: 'Canadian bond fund', kind: 'equity', currency: 'CAD', group: 'Fixed income' },
  { id: 'TECH', name: 'Tech company', kind: 'equity', currency: 'USD', group: 'Technology' },
  { id: 'CHIPS', name: 'Chip company', kind: 'equity', currency: 'USD', group: 'Technology' },
  { id: 'BTC', name: 'Bitcoin (simulated)', kind: 'crypto', currency: 'USD', group: 'Crypto' },
  { id: 'BTCFUND', name: 'Bitcoin fund', kind: 'equity', currency: 'CAD', group: 'Crypto' },
];

/** Drift, noise and dividend yield are per year; beta is the exposure to a shared market factor. */
interface Model { price: number; drift: number; beta: number; noise: number; yield: number }
const MODELS: Record<string, Model> = {
  US500: { price: 350, drift: 0.12, beta: 1, noise: 0.02, yield: 0.013 },
  NAS100: { price: 265, drift: 0.14, beta: 1.2, noise: 0.06, yield: 0.006 },
  RETAIL: { price: 120, drift: -0.2, beta: 0.9, noise: 0.2, yield: 0.018 },
  CANADA: { price: 31, drift: 0.1, beta: 0.75, noise: 0.06, yield: 0.028 },
  WORLD: { price: 31, drift: 0.09, beta: 0.8, noise: 0.07, yield: 0.025 },
  BONDS: { price: 14, drift: 0.01, beta: 0.08, noise: 0.05, yield: 0.034 },
  TECH: { price: 126, drift: 0.14, beta: 1.2, noise: 0.18, yield: 0.005 },
  CHIPS: { price: 90, drift: 0.2, beta: 1.6, noise: 0.3, yield: 0 },
  BTC: { price: 20000, drift: 0.25, beta: 1.2, noise: 0.45, yield: 0 },
};
/** Picks one possible market. Chosen because its growth is close to the long-run average. */
const SEED = 'demo-539';
const FACTOR_VOLATILITY = 0.14;
const FUND_COINS = 0.0004; // bitcoin per fund unit
const FUND_FEE = 0.005; // per year

export interface RateObservation { date: string; usdcad?: number; policyRate?: number }

/** Used only if the Bank of Canada has never answered. The page says so when it happens. */
const PLACEHOLDER_RATES: RateObservation[] = [{ date: DEMO_START, usdcad: 1.37, policyRate: 3.5 }];

/** Spreads business-day values over every calendar day, carrying the last one forward. */
function everyDay(name: string, days: number, known: Map<string, number>): number[] {
  const first = [...known.keys()].sort()[0];
  if (first === undefined || first > addDays(DEMO_START, 7)) throw new Error(`No ${name} data at the start of the demo`);
  // Observations from just before the start cover New Year's Day.
  let last = known.get(first)!;
  for (let d = first; d < DEMO_START; d = addDays(d, 1)) last = known.get(d) ?? last;
  return Array.from({ length: days }, (_, i) => (last = known.get(addDays(DEMO_START, i)) ?? last));
}

/** Funds and companies pay quarterly, on the first weekday from the 20th. */
function quarterlyDividends(annualYield: number, closes: number[]): Dividend[] {
  const out: Dividend[] = [];
  closes.forEach((close, i) => {
    const date = addDays(DEMO_START, i), month = date.slice(0, 7);
    if (annualYield && /-(03|06|09|12)-2\d$/.test(date) && !isWeekend(date) && out.at(-1)?.date.slice(0, 7) !== month) {
      out.push({ date, amount: +((close * annualYield) / 4).toPrecision(4) });
    }
  });
  return out;
}

/**
 * Prices follow a seeded random walk that depends only on the asset and the day,
 * so they need no storage and history never changes as days are added.
 * Exchange and policy rates are real when `rates` has Bank of Canada observations.
 */
export function buildMarket(end: string, rates: RateObservation[] | null, seed = SEED): MarketData {
  const days = daysBetween(DEMO_START, end) + 1;
  if (days < 1) throw new Error(`The demo starts on ${DEMO_START}`);
  const observed = rates ?? PLACEHOLDER_RATES;
  const rate = (pick: (r: RateObservation) => number | undefined) =>
    new Map(observed.flatMap(r => { const v = pick(r); return v === undefined ? [] : [[r.date, v] as const]; }));
  const usdcad = everyDay('exchange rate', days, rate(r => r.usdcad)), policyRate = everyDay('policy rate', days, rate(r => r.policyRate));

  const factorRandom = seeded(`${seed}:market`);
  const factor = Array.from({ length: days }, () => normal(factorRandom));
  const closes: MarketData['closes'] = {}, dividends: MarketData['dividends'] = {};
  for (const [id, m] of Object.entries(MODELS)) {
    const crypto = id === 'BTC', perYear = crypto ? 365 : 252, random = seeded(`${seed}:${id}`);
    const exposure = m.beta * FACTOR_VOLATILITY, variance = exposure ** 2 + m.noise ** 2;
    let price = m.price;
    closes[id] = factor.map((f, i) => {
      const own = normal(random); // drawn even when markets are closed, so each day keeps its own number
      if (crypto || !isWeekend(addDays(DEMO_START, i))) {
        price *= Math.exp((m.drift - variance / 2) / perYear + (exposure * f + m.noise * own) / Math.sqrt(perYear));
      }
      return +price.toPrecision(7);
    });
    dividends[id] = quarterlyDividends(m.yield, closes[id]);
  }

  let fund = 0;
  closes.BTCFUND = closes.BTC!.map((coin, i) => {
    if (!i || !isWeekend(addDays(DEMO_START, i))) fund = coin * FUND_COINS * usdcad[i]! * (1 - FUND_FEE) ** (i / 365);
    return +fund.toPrecision(7);
  });

  return { start: DEMO_START, days, closes, dividends, usdcad, policyRate, liveRates: rates !== null };
}
