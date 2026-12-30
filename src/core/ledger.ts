import { addDays, monthEnd } from './dates.ts';
import type { PriceBook } from './prices.ts';
import type { Account, AccountKind, Currency, Leg, Portfolio, Scope, Transaction } from './types.ts';

const REGISTERED: AccountKind[] = ['TFSA', 'FHSA', 'RRSP'];

export const isRegistered = (a: Account): boolean => REGISTERED.includes(a.kind);

export function inScope(account: Account, scope: Scope): boolean {
  switch (scope) {
    case 'all': return true;
    case 'registered': return isRegistered(account);
    case 'taxable': return !isRegistered(account);
  }
}

/** Accounts in a scope, as a fast membership test. */
export function scopeFilter(p: Portfolio, scope: Scope): (accountId: string) => boolean {
  const ids = new Set(p.accounts.filter(a => inScope(a, scope)).map(a => a.id));
  return id => ids.has(id);
}

/** Stable sort: same-day transactions keep the order they were entered in. */
export const byDate = (txs: Transaction[]): Transaction[] =>
  [...txs].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));

export interface Balance { account: string; asset: string; quantity: number }

export function balances(p: Portfolio, date: string): Balance[] {
  const out = new Map<string, Balance>();
  const post = (leg: Leg | undefined, sign: 1 | -1) => {
    if (!leg) return;
    const key = `${leg.account}|${leg.asset}`;
    const b = out.get(key) ?? { account: leg.account, asset: leg.asset, quantity: 0 };
    b.quantity += sign * leg.quantity;
    out.set(key, b);
  };
  for (const t of p.transactions) {
    if (t.date > date) continue;
    post(t.from, -1);
    post(t.to, 1);
  }
  return [...out.values()].filter(b => Math.abs(b.quantity) > 1e-9);
}

/** Total quantity of each asset held in a scope. */
export function holdings(p: Portfolio, date: string, scope: Scope): Map<string, number> {
  const ok = scopeFilter(p, scope), out = new Map<string, number>();
  for (const b of balances(p, date)) if (ok(b.account)) out.set(b.asset, (out.get(b.asset) ?? 0) + b.quantity);
  for (const [id, q] of out) if (Math.abs(q) < 1e-9) out.delete(id);
  return out;
}

/**
 * Money crossing the edge of a scope: positive in, negative out.
 * - Trades and transfers inside the scope are not flows.
 * - Dividends and interest are not flows either: they are part of the return.
 */
export function externalFlow(t: Transaction, ok: (account: string) => boolean, prices: PriceBook, currency: Currency): number {
  const value = (leg: Leg) => leg.quantity * prices.price(leg.asset, t.date, currency);
  const from = t.from && ok(t.from.account) ? t.from : undefined;
  const to = t.to && ok(t.to.account) ? t.to : undefined;
  if (from && to) return 0;
  if (to) return t.type === 'dividend' && !t.from ? 0 : value(to);
  if (from) return -value(from);
  return 0;
}

export interface DailySeries {
  /** The day before the first one, whose close is the opening value. */
  openingDate: string;
  opening: number;
  dates: string[];
  values: number[];
  flows: number[];
}

/** Closing value and external flows of a scope for every calendar day in a range. */
export function dailySeries(p: Portfolio, prices: PriceBook, start: string, end: string, scope: Scope, currency: Currency): DailySeries {
  const ok = scopeFilter(p, scope), txs = byDate(p.transactions), held = new Map<string, number>();
  let next = 0;
  const advance = (date: string): number => {
    let flow = 0;
    for (; next < txs.length && txs[next]!.date <= date; next++) {
      const t = txs[next]!;
      if (t.from && ok(t.from.account)) held.set(t.from.asset, (held.get(t.from.asset) ?? 0) - t.from.quantity);
      if (t.to && ok(t.to.account)) held.set(t.to.asset, (held.get(t.to.asset) ?? 0) + t.to.quantity);
      if (t.date >= start) flow += externalFlow(t, ok, prices, currency);
    }
    return flow;
  };
  const value = (date: string): number => {
    let total = 0;
    for (const [asset, q] of held) if (Math.abs(q) > 1e-9) total += q * prices.price(asset, date, currency);
    return total;
  };
  const openingDate = addDays(start, -1);
  advance(openingDate);
  const out: DailySeries = { openingDate, opening: value(openingDate), dates: [], values: [], flows: [] };
  for (let d = start; d <= end; d = addDays(d, 1)) {
    out.flows.push(advance(d));
    out.dates.push(d);
    out.values.push(value(d));
  }
  return out;
}

export interface MonthRow { month: string; date: string; opening: number; contributions: number; market: number; closing: number }

/** Splits each month's change into what you added and what the market did. */
export function monthlyBreakdown(s: DailySeries): MonthRow[] {
  const rows: MonthRow[] = [];
  let opening = s.opening, contributions = 0;
  s.dates.forEach((date, i) => {
    contributions += s.flows[i]!;
    if (date !== monthEnd(date) && i !== s.dates.length - 1) return;
    const closing = s.values[i]!;
    rows.push({ month: date.slice(0, 7), date, opening, contributions, market: closing - opening - contributions, closing });
    opening = closing;
    contributions = 0;
  });
  return rows;
}
