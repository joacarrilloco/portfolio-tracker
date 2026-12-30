import { today } from '../../src/core/dates.ts';
import type { RateObservation } from '../../src/demo/market.ts';
import { buildSnapshot } from '../../src/demo/snapshot.ts';

// FXUSDCAD: daily average exchange rate. V39079: target for the overnight rate.
// Starts a little before the demo does, to cover New Year's Day.
const RATES_URL = 'https://www.bankofcanada.ca/valet/observations/FXUSDCAD,V39079/json?start_date=2022-12-20';
const TIMEOUT_MS = 6_000;
const FRESH_MS = 60 * 60_000;
const RETRY_MS = 5 * 60_000;

interface ValetResponse { observations: { d: string; FXUSDCAD?: { v: string }; V39079?: { v: string } }[] }

export function parseRates(json: ValetResponse): RateObservation[] {
  const number = (x?: { v: string }) => (x?.v && Number.isFinite(+x.v) ? +x.v : undefined);
  return json.observations.map(o => ({ date: o.d, usdcad: number(o.FXUSDCAD), policyRate: number(o.V39079) }));
}

async function fetchRates(fetcher: typeof fetch): Promise<RateObservation[]> {
  const response = await fetcher(RATES_URL, { signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!response.ok) throw new Error(`the Bank of Canada answered ${response.status}`);
  return parseRates((await response.json()) as ValetResponse);
}

/**
 * Serves one shared JSON snapshot from memory, so the Bank of Canada is asked at
 * most once an hour per instance, however many visitors arrive at once.
 * During an outage the last good rates are used, or placeholders if there are none.
 */
export function createSnapshotService(fetcher: typeof fetch = fetch, now: () => Date = () => new Date(), warn: (message: string) => void = () => {}) {
  let cached: { body: string; date: string; expires: number } | undefined;
  let rates: RateObservation[] | null = null;
  let inFlight: Promise<string> | undefined;

  const refresh = async (): Promise<string> => {
    const time = now(), date = today(time);
    let lifetime = FRESH_MS, body: string;
    try {
      const latest = await fetchRates(fetcher);
      body = JSON.stringify(buildSnapshot(date, latest));
      rates = latest;
    } catch (error) {
      warn(`Could not refresh exchange rates: ${error instanceof Error ? error.message : String(error)}`);
      body = JSON.stringify(buildSnapshot(date, rates));
      lifetime = RETRY_MS;
    }
    cached = { body, date, expires: time.getTime() + lifetime };
    return body;
  };

  return async (): Promise<string> => {
    if (cached && cached.expires > now().getTime() && cached.date === today(now())) return cached.body;
    inFlight ??= refresh().finally(() => { inFlight = undefined; });
    return inFlight;
  };
}
