import { today } from '../../src/core/dates.ts';
import { buildSnapshot } from '../../src/demo/snapshot.ts';
import { fetchQuotes, fetchRates } from './sources.ts';

const FRESH_MS = 60 * 60_000;
const RETRY_MS = 5 * 60_000;

/**
 * Serves one shared JSON snapshot from memory, so upstream services are asked at
 * most once an hour per instance, however many visitors arrive at once.
 * During an outage the last good snapshot is served.
 */
export function createSnapshotService(fetcher: typeof fetch = fetch, now: () => Date = () => new Date(), warn: (message: string) => void = () => {}) {
  let cached: { body: string; expires: number } | undefined;
  let inFlight: Promise<string> | undefined;

  const refresh = async (): Promise<string> => {
    const time = now();
    try {
      const [quotes, rates] = await Promise.all([fetchQuotes(time, fetcher), fetchRates(fetcher)]);
      cached = { body: JSON.stringify(buildSnapshot(today(time), quotes, rates)), expires: time.getTime() + FRESH_MS };
    } catch (error) {
      warn(`Could not refresh market data: ${error instanceof Error ? error.message : String(error)}`);
      if (!cached) throw error;
      cached.expires = time.getTime() + RETRY_MS;
    }
    return cached.body;
  };

  return async (): Promise<string> => {
    if (cached && cached.expires > now().getTime()) return cached.body;
    inFlight ??= refresh().finally(() => { inFlight = undefined; });
    return inFlight;
  };
}
