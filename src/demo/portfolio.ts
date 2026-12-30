import { addDays, isWeekend } from '../core/dates.ts';
import { balances } from '../core/ledger.ts';
import { PriceBook } from '../core/prices.ts';
import type { Account, Leg, MarketData, Portfolio, Transaction } from '../core/types.ts';
import { DEMO_ASSETS } from './market.ts';

const ACCOUNTS: Account[] = [
  { id: 'brokerage', name: 'Non-registered', institution: 'Brokerage', kind: 'brokerage' },
  { id: 'tfsa', name: 'TFSA', institution: 'Brokerage', kind: 'TFSA' },
  { id: 'fhsa', name: 'FHSA', institution: 'Brokerage', kind: 'FHSA' },
  { id: 'rrsp', name: 'RRSP', institution: 'Brokerage', kind: 'RRSP' },
  { id: 'crypto', name: 'Crypto account', institution: 'Crypto', kind: 'crypto' },
];

const round = (x: number, digits: number): number => +x.toFixed(digits);
const nextWeekday = (date: string): string => {
  while (isWeekend(date)) date = addDays(date, 1);
  return date;
};

/** Invests on behalf of an invented person, at real prices, from the start of the market data to its end. */
export function buildPortfolio(market: MarketData): Portfolio {
  const portfolio: Portfolio = { assets: DEMO_ASSETS, accounts: ACCOUNTS, transactions: [] };
  const txs = portfolio.transactions, prices = new PriceBook(market, DEMO_ASSETS), end = prices.end, used = new Map<string, number>();

  const add = (t: Omit<Transaction, 'id'>): void => {
    if (t.date > end) return;
    // Ids describe the transaction, so a visitor's edits still match when new days are added.
    const key = [t.date, t.type, t.from?.account, t.from?.asset, t.to?.account, t.to?.asset, t.source].filter(Boolean).join(':');
    const n = (used.get(key) ?? 0) + 1;
    used.set(key, n);
    txs.push({ id: n > 1 ? `${key}:${n}` : key, ...t });
  };
  const cash = (account: string, quantity: number): Leg => ({ account, asset: 'CAD', quantity: round(quantity, 2) });
  const worth = (asset: string, quantity: number, date: string): number => quantity * prices.price(asset, date, 'CAD');
  const held = (date: string, account: string, asset: string): number =>
    balances(portfolio, date).find(b => b.account === account && b.asset === asset)?.quantity ?? 0;

  const contribute = (date: string, account: string, cad: number, description: string): void =>
    add({ date, type: 'transfer', description, to: cash(account, cad) });
  const buy = (date: string, account: string, asset: string, cad: number, description = `Buy ${asset}`): void =>
    add({ date, type: 'buy', description, from: cash(account, cad), to: { account, asset, quantity: round(cad / prices.price(asset, date, 'CAD'), asset === 'BTC' ? 6 : 3) } });
  const sell = (date: string, account: string, asset: string, quantity: number, description: string): void =>
    add({ date, type: 'sell', description, from: { account, asset, quantity }, to: cash(account, worth(asset, quantity, date)) });

  let nikeCost = 0;
  const buyNike = (date: string, cad: number, description?: string): void => {
    buy(date, 'brokerage', 'NKE', cad, description);
    nikeCost += cad;
  };
  /** Sells every Nike share if that makes a loss, and returns the proceeds. */
  const sellNikeAtLoss = (date: string, description: string): number => {
    if (date > end) return 0;
    const quantity = held(date, 'brokerage', 'NKE'), proceeds = worth('NKE', quantity, date);
    if (quantity <= 0 || proceeds >= nikeCost) return 0;
    sell(date, 'brokerage', 'NKE', quantity, description);
    nikeCost = 0;
    return proceeds;
  };

  contribute('2023-01-03', 'brokerage', 4000, 'First deposit');
  buy('2023-01-04', 'brokerage', 'XIC', 2000);
  buyNike('2023-01-04', 1000);
  buy('2023-01-04', 'brokerage', 'AAPL', 700);
  buy('2023-01-04', 'brokerage', 'NVDA', 300);

  for (let y = +market.start.slice(0, 4); `${y}-01-01` <= end; y++) {
    for (let m = 1; m <= 12; m++) {
      const month = `${y}-${String(m).padStart(2, '0')}`, day = (d: number) => `${month}-${String(d).padStart(2, '0')}`;
      if (day(1) > end) break;

      const invest = nextWeekday(day(16));
      contribute(invest, 'tfsa', 550, 'TFSA contribution');
      buy(invest, 'tfsa', 'VOO', 350);
      buy(invest, 'tfsa', 'XEF', 200);
      contribute(invest, 'fhsa', 600, 'FHSA contribution');
      buy(invest, 'fhsa', 'XIC', 350);
      buy(invest, 'fhsa', 'ZAG', 250);
      contribute(invest, 'rrsp', 400, 'RRSP contribution');
      buy(invest, 'rrsp', 'VOO', 400);
      contribute(invest, 'brokerage', 700, 'Monthly deposit');
      buy(invest, 'brokerage', m % 3 === 0 ? 'FBTC' : m % 3 === 1 ? 'XIC' : 'AAPL', 700);
      contribute(day(18), 'crypto', 150, 'Crypto deposit');
      buy(day(18), 'crypto', 'BTC', 150);

      // Tax planning: one mistake that breaks the 30-day rule, and yearly loss selling that respects it.
      if (m === 2 && y > 2023) {
        const date = nextWeekday(day(6));
        contribute(date, 'brokerage', 900, 'Extra deposit');
        buyNike(date, 900);
      }
      if (y === 2024 && m === 6) {
        const proceeds = sellNikeAtLoss(nextWeekday(day(11)), 'Sell NKE at a loss');
        if (proceeds) buyNike(nextWeekday(day(25)), round(proceeds, 2), 'Buy NKE back too soon');
      }
      if (m === 11) {
        const date = nextWeekday(day(12)), quantity = round(held(date, 'brokerage', 'NVDA') / 4, 3);
        if (date <= end && quantity > 0) {
          sell(date, 'brokerage', 'NVDA', quantity, 'Trim NVDA');
          buy(date, 'brokerage', 'VOO', worth('NVDA', quantity, date), 'Diversify into VOO');
        }
      }
      if (m === 12) {
        const date = nextWeekday(day(10)), proceeds = sellNikeAtLoss(date, 'Tax-loss selling');
        if (proceeds) buy(date, 'brokerage', 'XIC', proceeds, 'Stay invested through XIC');
      }

      // Dividends go to whoever held the shares the day before the ex-dividend date.
      for (const [asset, list] of Object.entries(market.dividends)) for (const d of list) {
        if (!d.date.startsWith(month)) continue;
        for (const b of balances(portfolio, addDays(d.date, -1))) {
          const paid = b.quantity * d.amount * (prices.price(asset, d.date, 'CAD') / prices.native(asset, d.date));
          if (b.asset === asset && paid >= 0.01) add({ date: d.date, type: 'dividend', source: asset, description: `${asset} dividend`, to: cash(b.account, paid) });
        }
      }
    }
  }
  return portfolio;
}
