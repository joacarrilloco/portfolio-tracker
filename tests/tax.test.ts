import { describe, expect, it } from 'vitest';
import { rebuyWarnings, taxReport } from '../src/core/tax.ts';
import { book, day, market, portfolio, tx } from './helpers.ts';

const prices = book(market(400));
const buy = (d: number, qty: number, cad: number, account = 'broker') => tx(day(d), 'buy', [account, 'CAD', cad], [account, 'ABC', qty]);
const sell = (d: number, qty: number, cad: number, account = 'broker') => tx(day(d), 'sell', [account, 'ABC', qty], [account, 'CAD', cad]);

describe('adjusted cost base', () => {
  it('averages cost across purchases and accounts', () => {
    const r = taxReport(portfolio(buy(0, 100, 1000), buy(1, 100, 2000, 'broker2'), sell(60, 50, 1000)), prices);
    expect(r.dispositions[0]).toMatchObject({ cost: 750, proceeds: 1000, gain: 250, denied: 0 });
    expect(r.pools.get('ABC')).toEqual({ quantity: 150, acb: 2250 });
  });

  it('converts each side at its own day\'s exchange rate', () => {
    const fx = book(market(100, {}, i => (i < 50 ? 1.2 : 1.5)));
    const r = taxReport(portfolio(
      tx(day(0), 'buy', ['broker', 'USD', 100], ['broker', 'XYZ', 1]),
      tx(day(60), 'sell', ['broker', 'XYZ', 1], ['broker', 'USD', 100])), fx);
    expect(r.dispositions[0]!.gain).toBeCloseTo(30); // no gain in USD, 30 in CAD
  });

  it('keeps registered accounts out of the pool', () => {
    const r = taxReport(portfolio(buy(0, 10, 100, 'tfsa'), sell(50, 10, 500, 'tfsa')), prices);
    expect(r.dispositions).toHaveLength(0);
    expect(r.pools.size).toBe(0);
  });

  it('does not treat a move between taxable accounts as a sale', () => {
    const r = taxReport(portfolio(buy(0, 10, 100), tx(day(5), 'transfer', ['broker', 'ABC', 10], ['broker2', 'ABC', 10])), prices);
    expect(r.dispositions).toHaveLength(0);
    expect(r.pools.get('ABC')).toEqual({ quantity: 10, acb: 100 });
  });

  it('uses market value as the cost of shares received as income', () => {
    const r = taxReport(portfolio(tx(day(0), 'income', null, ['broker', 'XYZ', 2])), prices);
    expect(r.pools.get('XYZ')!.acb).toBeCloseTo(250);
  });

  it('taxes gains but denies losses when moving assets into a registered account', () => {
    const move = tx(day(50), 'transfer', ['broker', 'ABC', 10], ['tfsa', 'ABC', 10]); // worth 100
    expect(taxReport(portfolio(buy(0, 10, 60), move), prices).dispositions[0]).toMatchObject({ gain: 40, denied: 0 });
    expect(taxReport(portfolio(buy(0, 10, 150), move), prices).dispositions[0]).toMatchObject({ gain: 0, denied: 50, reason: 'registered-transfer' });
  });
});

describe('superficial losses', () => {
  it('allows a loss when nothing is bought back', () => {
    const r = taxReport(portfolio(buy(0, 100, 1000), sell(60, 100, 600)), prices);
    expect(r.dispositions[0]).toMatchObject({ gain: -400, denied: 0 });
  });

  it('denies the loss and adds it to the cost of the replacement', () => {
    const r = taxReport(portfolio(buy(0, 100, 1000), sell(60, 100, 600), buy(75, 100, 650)), prices);
    expect(r.dispositions[0]).toMatchObject({ rawGain: -400, denied: 400, gain: 0, reason: 'superficial' });
    expect(r.pools.get('ABC')).toEqual({ quantity: 100, acb: 1050 });
  });

  it('denies only the part that was replaced', () => {
    const r = taxReport(portfolio(buy(0, 100, 1000), sell(60, 100, 600), buy(75, 25, 160)), prices);
    expect(r.dispositions[0]).toMatchObject({ denied: 100, gain: -300 });
  });

  it('loses the loss for good when the replacement is in a TFSA', () => {
    const r = taxReport(portfolio(buy(0, 100, 1000), sell(60, 100, 600), buy(75, 100, 650, 'tfsa')), prices);
    expect(r.dispositions[0]).toMatchObject({ denied: 400, gain: 0 });
    expect(r.pools.get('ABC')).toEqual({ quantity: 0, acb: 0 });
  });

  it('counts day 30 but not day 31', () => {
    const at = (d: number) => taxReport(portfolio(buy(0, 10, 100), sell(60, 10, 50), buy(d, 10, 50)), prices).dispositions[0]!.denied;
    expect(at(90)).toBe(50);
    expect(at(91)).toBe(0);
  });

  it('looks back 30 days too', () => {
    const r = taxReport(portfolio(buy(0, 100, 1000), buy(50, 100, 600), sell(60, 100, 600)), prices);
    expect(r.dispositions[0]).toMatchObject({ rawGain: -200, denied: 200 });
    expect(r.pools.get('ABC')).toEqual({ quantity: 100, acb: 1000 });
  });

  it('does not apply when everything bought in the window was sold', () => {
    const r = taxReport(portfolio(buy(50, 100, 1000), sell(60, 100, 600)), prices);
    expect(r.dispositions[0]).toMatchObject({ gain: -400, denied: 0 });
  });

  it('warns until it is safe to buy again', () => {
    const r = taxReport(portfolio(buy(0, 100, 1000), sell(60, 100, 600)), prices);
    expect(rebuyWarnings(r, day(61))).toEqual([{ asset: 'ABC', soldOn: day(60), safeFrom: day(91) }]);
    expect(rebuyWarnings(r, day(91))).toEqual([]);
  });
});
