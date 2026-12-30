import { addDays } from '../src/core/dates.ts';
import { PriceBook } from '../src/core/prices.ts';
import type { Account, Asset, MarketData, Portfolio, Transaction } from '../src/core/types.ts';

export const assets: Asset[] = [
  { id: 'CAD', name: 'CAD', kind: 'cash', currency: 'CAD', group: 'Cash' },
  { id: 'USD', name: 'USD', kind: 'cash', currency: 'USD', group: 'Cash' },
  { id: 'ABC', name: 'ABC', kind: 'equity', currency: 'CAD', group: 'Stocks' },
  { id: 'XYZ', name: 'XYZ', kind: 'equity', currency: 'USD', group: 'Stocks' },
];
export const accounts: Account[] = [
  { id: 'broker', name: 'Broker', institution: 'B', kind: 'brokerage' },
  { id: 'broker2', name: 'Broker 2', institution: 'B', kind: 'brokerage' },
  { id: 'tfsa', name: 'TFSA', institution: 'B', kind: 'TFSA' },
];

export function market(days: number, closes: Record<string, (i: number) => number> = {}, usdcad: (i: number) => number = () => 1.25): MarketData {
  const series = (f: (i: number) => number) => Array.from({ length: days }, (_, i) => f(i));
  return {
    start: '2025-01-01', days,
    dividends: {}, liveRates: false,
    closes: { ABC: series(closes.ABC ?? (() => 10)), XYZ: series(closes.XYZ ?? (() => 100)) },
    usdcad: series(usdcad), policyRate: series(() => 0),
  };
}
export const book = (m: MarketData) => new PriceBook(m, assets);
export const day = (n: number) => addDays('2025-01-01', n);

let n = 0;
export const tx = (date: string, type: Transaction['type'], from: [string, string, number] | null, to: [string, string, number] | null, extra: Partial<Transaction> = {}): Transaction => ({
  id: `t${++n}`, date, type, description: type,
  ...(from ? { from: { account: from[0], asset: from[1], quantity: from[2] } } : {}),
  ...(to ? { to: { account: to[0], asset: to[1], quantity: to[2] } } : {}),
  ...extra,
});
export const portfolio = (...transactions: Transaction[]): Portfolio => ({ assets, accounts, transactions });
