import { describe, expect, it, vi } from 'vitest';
import { createSnapshotService } from '../api/src/snapshot.ts';
import { parseQuotes, parseRates } from '../api/src/sources.ts';
import { balances } from '../src/core/ledger.ts';
import { PriceBook } from '../src/core/prices.ts';
import { taxReport } from '../src/core/tax.ts';
import { DEMO_ASSETS } from '../src/demo/market.ts';
import { buildSnapshot } from '../src/demo/snapshot.ts';
import { fakeQuotes, fakeRates } from './fake-market.ts';

const END = '2026-12-29';
const quotes = fakeQuotes(END), full = buildSnapshot(END, quotes, fakeRates);

describe('demo portfolio', () => {
  it.each(['2025-06-30', '2025-06-17', '2025-12-11'])('keeps ids and history when days are added after %s', date => {
    const later = new Map(full.portfolio.transactions.map(t => [t.id, t]));
    for (const t of buildSnapshot(date, quotes, fakeRates).portfolio.transactions) expect(later.get(t.id)).toEqual(t);
  });

  it('never spends money or sells assets it does not have', () => {
    for (const date of ['2023-06-30', '2024-06-11', '2024-06-30', '2024-12-31', '2025-12-31', END]) {
      for (const b of balances(full.portfolio, date)) expect(b.quantity, `${b.account} ${b.asset} ${date}`).toBeGreaterThan(-0.01);
    }
  });

  it('shows both a superficial loss and an allowed one', () => {
    const { dispositions } = taxReport(full.portfolio, new PriceBook(full.market, full.portfolio.assets));
    expect(dispositions.some(d => d.reason === 'superficial' && d.denied > 1)).toBe(true);
    expect(dispositions.some(d => d.gain < -1)).toBe(true);
  });

  it('uses unique transaction ids and known accounts', () => {
    const { transactions, accounts } = full.portfolio, known = new Set(accounts.map(a => a.id));
    expect(new Set(transactions.map(t => t.id)).size).toBe(transactions.length);
    for (const t of transactions) for (const leg of [t.from, t.to]) if (leg) expect(known.has(leg.account)).toBe(true);
  });
});

describe('market data', () => {
  it('carries values over days without one, starting from the last one before the demo', () => {
    const { market } = buildSnapshot('2023-01-05', quotes, fakeRates);
    expect(market.usdcad).toEqual([1.3, 1.3, 1.4, 1.4, 1.4]);
    expect(market.policyRate).toEqual([4.25, 4.25, 4.25, 4.25, 4.25]);
  });

  it('refuses to invent prices that are missing', () => {
    expect(() => buildSnapshot(END, { ...quotes, VOO: { closes: new Map(), dividends: [] } }, fakeRates)).toThrow(/VOO/);
  });

  const chart = { chart: { result: [{
    meta: { currency: 'USD', gmtoffset: -18000 }, timestamp: [1672756200, 1672842600],
    indicators: { quote: [{ close: [350, null] }] }, events: { dividends: { a: { date: 1672842600, amount: 1.5 } } },
  }] } } as Parameters<typeof parseQuotes>[0];
  it('reads quotes by exchange date and skips gaps', () => {
    expect(parseQuotes(chart, 'USD')).toEqual({ closes: new Map([['2023-01-03', 350]]), dividends: [{ date: '2023-01-04', amount: 1.5 }] });
  });
  it('rejects quotes in an unexpected currency', () => expect(() => parseQuotes(chart, 'CAD')).toThrow(/CAD/));
  it('reads Bank of Canada observations', () => {
    expect(parseRates({ observations: [{ d: '2023-01-03', FXUSDCAD: { v: '1.36' } }] })).toEqual([{ date: '2023-01-03', usdcad: 1.36, policyRate: undefined }]);
  });
});

describe('snapshot service', () => {
  const upstream = () => vi.fn<typeof fetch>(async input => {
    const url = new URL(String(input));
    if (url.hostname === 'www.bankofcanada.ca') return Response.json({ observations: [{ d: '2022-12-30', FXUSDCAD: { v: '1.3' }, V39079: { v: '4.25' } }] });
    const symbol = url.pathname.split('/').at(-1)!, currency = symbol.endsWith('.TO') ? 'CAD' : 'USD';
    return Response.json({ chart: { result: [{ meta: { currency }, timestamp: [1672410600], indicators: { quote: [{ close: [100] }] } }] } });
  });
  const requests = DEMO_ASSETS.filter(a => a.kind !== 'cash').length + 1;

  it('asks upstream once for many visitors, then again after an hour', async () => {
    let time = '2023-02-01T17:00:00Z';
    const fetcher = upstream(), service = createSnapshotService(fetcher, () => new Date(time));
    await Promise.all([service(), service(), service()]);
    await service();
    expect(fetcher).toHaveBeenCalledTimes(requests);
    time = '2023-02-01T18:00:01Z';
    await service();
    expect(fetcher).toHaveBeenCalledTimes(2 * requests);
  });

  it('serves the last good snapshot during an outage', async () => {
    let time = '2023-02-01T12:00:00Z';
    const fetcher = upstream(), warn = vi.fn(), service = createSnapshotService(fetcher, () => new Date(time), warn);
    const good = await service();
    time = '2023-02-01T18:00:00Z';
    fetcher.mockRejectedValue(new Error('offline'));
    expect(await service()).toBe(good);
    expect(warn).toHaveBeenCalledOnce();
  });

  it('fails openly when there has never been any data', async () => {
    await expect(createSnapshotService(async () => new Response('', { status: 429 }))()).rejects.toThrow(/429/);
  });
});
