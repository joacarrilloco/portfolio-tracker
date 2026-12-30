import { isValidDate } from './dates.ts';
import { balances } from './ledger.ts';
import type { Leg, Portfolio, Transaction } from './types.ts';

/** Returns what is wrong with a transaction, in words for the person entering it, or null. */
export function validateTransaction(t: Transaction, p: Portfolio, today: string): string | null {
  if (!isValidDate(t.date)) return 'Enter a valid date.';
  if (t.date > today) return 'The date cannot be in the future.';
  if (!t.from && !t.to) return 'Choose at least one account.';
  const accounts = new Set(p.accounts.map(a => a.id)), kinds = new Map(p.assets.map(a => [a.id, a.kind]));
  for (const leg of [t.from, t.to].filter((l): l is Leg => !!l)) {
    if (!accounts.has(leg.account)) return 'Choose an account from the list.';
    if (!kinds.has(leg.asset)) return 'Choose an asset from the list.';
    if (!Number.isFinite(leg.quantity) || leg.quantity <= 0) return 'Quantities must be greater than zero.';
  }
  if (t.from && t.to && t.from.account === t.to.account && t.from.asset === t.to.asset) return 'Both sides are the same account and asset.';
  if (t.from && kinds.get(t.from.asset) !== 'cash') {
    const { account, asset, quantity } = t.from;
    const others = { ...p, transactions: p.transactions.filter(o => o.id !== t.id) };
    const held = balances(others, t.date).find(b => b.account === account && b.asset === asset)?.quantity ?? 0;
    if (quantity > held + 1e-9) return `That account only held ${+held.toFixed(6)} ${asset} on ${t.date}.`;
  }
  return null;
}
