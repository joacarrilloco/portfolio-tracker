import { fromMs } from '../../src/core/dates.ts';
import { DEMO_ASSETS, type Quotes, type RateObservation } from '../../src/demo/market.ts';

const FROM = '2022-12-20'; // a little before the demo starts, to cover New Year's Day
const TIMEOUT_MS = 8_000;
const YAHOO_SYMBOL: Record<string, string> = { XIC: 'XIC.TO', XEF: 'XEF.TO', ZAG: 'ZAG.TO', FBTC: 'FBTC.TO', BTC: 'BTC-USD' };
// FXUSDCAD: daily average exchange rate. V39079: target for the overnight rate.
const RATES_URL = `https://www.bankofcanada.ca/valet/observations/FXUSDCAD,V39079/json?start_date=${FROM}`;

async function getJson(url: string, fetcher: typeof fetch): Promise<unknown> {
  const response = await fetcher(url, { signal: AbortSignal.timeout(TIMEOUT_MS), headers: { 'User-Agent': 'Mozilla/5.0' } });
  if (!response.ok) throw new Error(`${new URL(url).hostname} answered ${response.status}`);
  return response.json();
}

interface YahooChart {
  chart: { result: [{
    meta: { currency: string; gmtoffset?: number };
    timestamp: number[];
    indicators: { quote: [{ close: (number | null)[] }] };
    events?: { dividends?: Record<string, { date: number; amount: number }> };
  }] };
}

/** Closes and dividends are both adjusted for splits by Yahoo, so they match each other. */
export function parseQuotes(json: YahooChart, currency: string): Quotes {
  const { meta, timestamp, indicators, events } = json.chart.result[0];
  if (meta.currency !== currency) throw new Error(`Expected prices in ${currency}, got ${meta.currency}`);
  const localDate = (seconds: number) => fromMs((seconds + (meta.gmtoffset ?? 0)) * 1000);
  const closes = new Map<string, number>();
  timestamp.forEach((t, i) => {
    const close = indicators.quote[0].close[i];
    if (close && close > 0) closes.set(localDate(t), +close.toPrecision(7));
  });
  return { closes, dividends: Object.values(events?.dividends ?? {}).map(d => ({ date: localDate(d.date), amount: d.amount })) };
}

export async function fetchQuotes(now: Date, fetcher: typeof fetch): Promise<Record<string, Quotes>> {
  const period = `period1=${Date.parse(FROM) / 1000}&period2=${Math.floor(now.getTime() / 1000)}`;
  return Object.fromEntries(await Promise.all(DEMO_ASSETS.filter(a => a.kind !== 'cash').map(async a => {
    const url = `https://query1.finance.yahoo.com/v8/finance/chart/${YAHOO_SYMBOL[a.id] ?? a.id}?${period}&interval=1d&events=div`;
    return [a.id, parseQuotes((await getJson(url, fetcher)) as YahooChart, a.currency)] as const;
  })));
}

interface ValetResponse { observations: { d: string; FXUSDCAD?: { v: string }; V39079?: { v: string } }[] }

export function parseRates(json: ValetResponse): RateObservation[] {
  const number = (x?: { v: string }) => (x?.v && Number.isFinite(+x.v) ? +x.v : undefined);
  return json.observations.map(o => ({ date: o.d, usdcad: number(o.FXUSDCAD), policyRate: number(o.V39079) }));
}

export const fetchRates = async (fetcher: typeof fetch): Promise<RateObservation[]> =>
  parseRates((await getJson(RATES_URL, fetcher)) as ValetResponse);
