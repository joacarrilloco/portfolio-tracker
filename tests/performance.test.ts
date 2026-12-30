import { describe, expect, it } from 'vitest';
import { dailySeries, monthlyBreakdown } from '../src/core/ledger.ts';
import { maxDrawdown, performance, xirr } from '../src/core/performance.ts';
import { book, day, market, portfolio, tx } from './helpers.ts';

describe('xirr', () => {
  it('matches a known case', () => {
    // Example from the Excel XIRR documentation: 37.3362535%
    const days = [0, 60, 303, 411, 456], amounts = [-10000, 2750, 4250, 3250, 2750];
    expect(xirr(days.map((d, i) => ({ day: d, amount: amounts[i]! })))).toBeCloseTo(0.373362535, 6);
  });
  it('handles heavy losses', () => {
    expect(xirr([{ day: 0, amount: -1000 }, { day: 365, amount: 50 }])).toBeCloseTo(-0.95, 6);
  });
  it('has no answer when money only goes one way', () => {
    expect(xirr([{ day: 0, amount: -1 }, { day: 10, amount: -1 }])).toBeNull();
  });
});

describe('time-weighted return', () => {
  // ABC rises 10% on day 10 and gives it back on day 20.
  const prices = book(market(31, { ABC: i => (i >= 10 && i < 20 ? 11 : 10) }));
  const run = (...txs: Parameters<typeof portfolio>) =>
    performance(dailySeries(portfolio(...txs), prices, day(1), day(30), 'all', 'CAD'), d => prices.price('ABC', d, 'CAD'), () => 0);
  const opening = tx(day(0), 'income', null, ['broker', 'ABC', 100]);

  it('ignores the timing of contributions, unlike XIRR', () => {
    const badTiming = [tx(day(15), 'transfer', null, ['broker', 'CAD', 5000]), tx(day(15), 'buy', ['broker', 'CAD', 5000], ['broker', 'ABC', 5000 / 11])];
    const p = run(opening, ...badTiming);
    expect(p.portfolio.twr).toBeCloseTo(0);
    expect(p.contributions).toBe(5000);
    expect(p.xirr).toBeLessThan(-0.1);
  });

  it('tracks a benchmark it is fully invested in', () => {
    const p = run(opening);
    expect(p.beta).toBeCloseTo(1);
    expect(p.correlation).toBeCloseTo(1);
    expect(p.benchmarkValue).toBeCloseTo(p.finalValue);
    expect(p.portfolio.drawdown.depth).toBeCloseTo(10 / 11 - 1);
  });

  it('counts dividends as return and deposits as contributions', () => {
    const p = run(opening, tx(day(5), 'dividend', null, ['broker', 'CAD', 100], { source: 'ABC' }));
    expect(p.contributions).toBe(0);
    expect(p.portfolio.twr).toBeCloseTo(0.1);
  });
});

it('reinvests dividends in the benchmark', () => {
  const prices = book({ ...market(10), dividends: { ABC: [{ date: day(3), amount: 1 }, { date: day(6), amount: 1 }] } });
  expect(prices.totalReturn('ABC', day(2), 'CAD')).toBeCloseTo(10);
  expect(prices.totalReturn('ABC', day(9), 'CAD')).toBeCloseTo(12.1);
  expect(prices.totalReturn('ABC', day(9), 'USD')).toBeCloseTo(12.1 / 1.25);
});

it('measures drawdown from the highest point so far', () => {
  expect(maxDrawdown([1.2, 0.9, 1.5, 1.35], ['a', 'b', 'c', 'd'], 'z')).toEqual({ depth: 0.9 / 1.2 - 1, from: 'a', to: 'b' });
});

it('splits monthly change into contributions and market without losing a cent', () => {
  const prices = book(market(59, { ABC: i => 10 + i }));
  const p = portfolio(tx(day(3), 'income', null, ['broker', 'ABC', 5]), tx(day(40), 'transfer', null, ['broker', 'CAD', 70]));
  const rows = monthlyBreakdown(dailySeries(p, prices, day(0), day(58), 'all', 'CAD'));
  expect(rows.map(r => r.month)).toEqual(['2025-01', '2025-02']);
  expect(rows[0]).toMatchObject({ opening: 0, contributions: 65, market: 135, closing: 200 });
  expect(rows[1]).toMatchObject({ opening: 200, contributions: 70, market: 140, closing: 410 });
});
