import { describe, expect, it, vi } from 'vitest';
import { createSnapshotService, parseRates } from '../api/src/snapshot.ts';
import { balances } from '../src/core/ledger.ts';
import { PriceBook } from '../src/core/prices.ts';
import { taxReport } from '../src/core/tax.ts';
import { DEMO_ASSETS } from '../src/demo/market.ts';
import { buildSnapshot } from '../src/demo/snapshot.ts';

const END = '2026-12-29';
const observations = [
  { d: '2022-12-30', FXUSDCAD: { v: '1.30' }, V39079: { v: '4.25' } },
  { d: '2023-01-03', FXUSDCAD: { v: '1.40' } },
];
const rates = parseRates({ observations }), full = buildSnapshot(END, rates);

describe('demo data', () => {
  it.each(['2025-06-30', '2025-06-17', '2025-12-11'])('keeps ids and history when days are added after %s', date => {
    const earlier = buildSnapshot(date, rates), later = new Map(full.portfolio.transactions.map(t => [t.id, t]));
    for (const [id, closes] of Object.entries(earlier.market.closes)) expect(full.market.closes[id]!.slice(0, closes.length)).toEqual(closes);
    for (const t of earlier.portfolio.transactions) expect(later.get(t.id)).toEqual(t);
  });

  it('has a price every day for every asset', () => {
    for (const a of DEMO_ASSETS) if (a.kind !== 'cash') {
      expect(full.market.closes[a.id]).toHaveLength(full.market.days);
      expect(full.market.closes[a.id]!.every(p => p > 0)).toBe(true);
    }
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

  it('carries official rates over days without one, starting before the demo does', () => {
    const { market } = buildSnapshot('2023-01-05', rates);
    expect(market.usdcad).toEqual([1.3, 1.3, 1.4, 1.4, 1.4]);
    expect(market.policyRate).toEqual([4.25, 4.25, 4.25, 4.25, 4.25]);
  });
});

describe('snapshot service', () => {
  const upstream = () => vi.fn<typeof fetch>(async () => Response.json({ observations }));

  it('asks upstream once for many visitors, then again after an hour', async () => {
    let time = '2023-02-01T17:00:00Z';
    const fetcher = upstream(), service = createSnapshotService(fetcher, () => new Date(time));
    await Promise.all([service(), service(), service()]);
    await service();
    expect(fetcher).toHaveBeenCalledTimes(1);
    time = '2023-02-01T18:00:01Z';
    await service();
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it('keeps the last good rates during an outage', async () => {
    let time = '2023-02-01T12:00:00Z';
    const fetcher = upstream(), service = createSnapshotService(fetcher, () => new Date(time));
    await service();
    time = '2023-02-01T18:00:00Z';
    fetcher.mockRejectedValue(new Error('offline'));
    const { market } = JSON.parse(await service());
    expect(market.liveRates).toBe(true);
    expect(market.usdcad.at(-1)).toBe(1.4);
  });

  it.each([['an error', new Response('', { status: 500 })], ['nonsense', Response.json({ observations: [] })]])('still works, and says so, when the first answer is %s', async (_, response) => {
    const warn = vi.fn(), service = createSnapshotService(async () => response, () => new Date('2023-02-01T12:00:00Z'), warn);
    expect(JSON.parse(await service()).market.liveRates).toBe(false);
    expect(warn).toHaveBeenCalledOnce();
  });
});
