import { byDate, scopeFilter } from './ledger.ts';
import type { PriceBook } from './prices.ts';
import type { Currency, Portfolio, Scope } from './types.ts';

/**
 * Average cost of what is held in a scope, valued on the day of each purchase.
 * This is the "am I up or down?" number; the tax rules live in tax.ts.
 */
export function averageCost(p: Portfolio, prices: PriceBook, date: string, scope: Scope, currency: Currency): Map<string, number> {
  const ok = scopeFilter(p, scope), pools = new Map<string, { quantity: number; cost: number }>();
  for (const t of byDate(p.transactions)) {
    if (t.date > date) break;
    const from = t.from && ok(t.from.account) && !prices.isCash(t.from.asset) ? t.from : undefined;
    const to = t.to && ok(t.to.account) && !prices.isCash(t.to.asset) ? t.to : undefined;
    if (from && to && from.asset === to.asset) { // moved within the scope: only a fee leaves, and its cost stays
      pools.get(from.asset)!.quantity -= from.quantity - to.quantity;
      continue;
    }
    if (from) {
      const x = pools.get(from.asset);
      if (x && x.quantity > 1e-9) {
        x.cost *= Math.max(0, 1 - from.quantity / x.quantity);
        x.quantity = Math.max(0, x.quantity - from.quantity);
      }
    }
    if (to) {
      const x = pools.get(to.asset) ?? { quantity: 0, cost: 0 };
      const paid = t.from && prices.isCash(t.from.asset) ? t.from : to;
      x.cost += paid.quantity * prices.price(paid.asset, t.date, currency);
      x.quantity += to.quantity;
      pools.set(to.asset, x);
    }
  }
  return new Map([...pools].filter(([, x]) => x.quantity > 1e-9).map(([id, x]) => [id, x.cost]));
}
