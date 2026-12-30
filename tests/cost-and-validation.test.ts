import { describe, expect, it } from 'vitest';
import { averageCost } from '../src/core/cost.ts';
import { validateTransaction } from '../src/core/validate.ts';
import { ticks } from '../src/ui/charts.ts';
import { book, day, market, portfolio, tx } from './helpers.ts';

describe('average cost', () => {
  const prices = book(market(100));
  const buy = tx(day(0), 'buy', ['broker', 'CAD', 80], ['broker', 'ABC', 10]);
  const cost = (scope: 'all' | 'taxable' | 'registered', ...txs: Parameters<typeof portfolio>) => averageCost(portfolio(...txs), prices, day(90), scope, 'CAD').get('ABC');

  it('drops in proportion to what is sold', () => {
    expect(cost('taxable', buy, tx(day(5), 'sell', ['broker', 'ABC', 4], ['broker', 'CAD', 90]))).toBeCloseTo(48);
  });
  it('survives a move inside the scope and restarts at market value across scopes', () => {
    const move = tx(day(5), 'transfer', ['broker', 'ABC', 10], ['tfsa', 'ABC', 10]);
    expect(cost('all', buy, move)).toBe(80);
    expect(cost('taxable', buy, move)).toBeUndefined();
    expect(cost('registered', buy, move)).toBe(100);
  });
});

describe('transaction validation', () => {
  const p = portfolio(tx(day(0), 'income', null, ['broker', 'ABC', 10]));
  const check = (t: ReturnType<typeof tx>) => validateTransaction(t, p, day(20));
  it('accepts a normal sale', () => expect(check(tx(day(5), 'sell', ['broker', 'ABC', 10], ['broker', 'CAD', 50]))).toBeNull());
  it.each([
    ['impossible dates', tx('2025-02-31', 'income', null, ['broker', 'CAD', 1]), /valid date/],
    ['future dates', tx(day(21), 'income', null, ['broker', 'CAD', 1]), /future/],
    ['no accounts', tx(day(5), 'income', null, null), /at least one/],
    ['missing quantities', tx(day(5), 'income', null, ['broker', 'CAD', NaN]), /greater than zero/],
    ['unknown assets', tx(day(5), 'income', null, ['broker', 'NOPE', 1]), /asset/],
    ['selling more than is held', tx(day(5), 'sell', ['broker', 'ABC', 11], ['broker', 'CAD', 50]), /only held 10 ABC/],
  ])('rejects %s', (_, t, message) => expect(check(t)).toMatch(message));
});

it('picks round axis steps that cover the data', () => {
  expect(ticks(0, 97)).toEqual([0, 20, 40, 60, 80, 100]);
  expect(ticks(88, 163)[0]).toBeLessThanOrEqual(88);
  expect(ticks(5, 5).length).toBeGreaterThan(1);
});
