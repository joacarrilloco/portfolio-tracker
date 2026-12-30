import { addDays } from './dates.ts';
import { byDate, isRegistered } from './ledger.ts';
import type { PriceBook } from './prices.ts';
import type { Leg, Portfolio, Transaction } from './types.ts';

/**
 * Canadian capital-gains bookkeeping, always in CAD.
 *
 * Every unit of an asset in taxable accounts shares one average cost, the
 * adjusted cost base (ACB). Registered accounts (TFSA, FHSA, RRSP) are outside
 * that pool, but buying in them can still trigger the superficial-loss rule.
 *
 * Simplified model for a demo. Not tax advice.
 */
export interface Pool { quantity: number; acb: number }

export interface Disposition {
  transaction: Transaction;
  asset: string;
  date: string;
  quantity: number;
  proceeds: number;
  cost: number;
  /** Gain or loss before the superficial-loss rule. */
  rawGain: number;
  /** Part of a loss that cannot be claimed (a positive number). */
  denied: number;
  /** What goes on the tax return: rawGain + denied. */
  gain: number;
  reason?: 'superficial' | 'registered-transfer';
}

export interface LedgerEntry {
  transaction: Transaction;
  date: string;
  asset: string;
  change: number;
  quantity: number;
  acb: number;
  disposition?: Disposition;
}

export interface TaxReport { pools: Map<string, Pool>; dispositions: Disposition[]; entries: LedgerEntry[] }

const WINDOW = 30;
const EPS = 1e-9;

export function taxReport(p: Portfolio, prices: PriceBook, until = '9999-12-31'): TaxReport {
  const registered = new Set(p.accounts.filter(isRegistered).map(a => a.id));
  const txs = byDate(p.transactions).filter(t => t.date <= until);
  const pools = new Map<string, Pool>(), pending = new Map<string, number>();
  const dispositions: Disposition[] = [], entries: LedgerEntry[] = [];

  const pool = (asset: string): Pool => {
    let x = pools.get(asset);
    if (!x) pools.set(asset, (x = { quantity: 0, acb: 0 }));
    return x;
  };
  const isInvestment = (leg?: Leg): leg is Leg => !!leg && !prices.isCash(leg.asset);
  const marketValue = (leg: Leg, date: string) => leg.quantity * prices.price(leg.asset, date, 'CAD');

  const acquire = (t: Transaction, leg: Leg, cost: number) => {
    const x = pool(leg.asset);
    x.quantity += leg.quantity;
    x.acb += cost + (pending.get(leg.asset) ?? 0);
    pending.delete(leg.asset);
    entries.push({ transaction: t, date: t.date, asset: leg.asset, change: leg.quantity, ...x });
  };

  /**
   * A loss is superficial when the same asset is bought within 30 days before or
   * after the sale, in any account, and is still held 30 days after it.
   * Returns the units affected and which share of them sits in taxable accounts.
   */
  const superficialUnits = (t: Transaction, leg: Leg): { units: number; taxableShare: number } => {
    const first = addDays(t.date, -WINDOW), last = addDays(t.date, WINDOW);
    let taxable = 0, sheltered = 0, held = 0;
    for (const o of txs) {
      if (o.date > last) break;
      if (o.from?.asset === leg.asset) held -= o.from.quantity;
      if (o.to?.asset !== leg.asset) continue;
      held += o.to.quantity;
      if (o.date < first || o.from?.asset === leg.asset) continue; // too old, or only moved between accounts
      if (registered.has(o.to.account)) sheltered += o.to.quantity; else taxable += o.to.quantity;
    }
    const bought = taxable + sheltered;
    return { units: Math.max(0, Math.min(leg.quantity, bought, held)), taxableShare: bought ? taxable / bought : 0 };
  };

  const dispose = (t: Transaction, leg: Leg, proceeds: number, toRegistered = false) => {
    const x = pool(leg.asset);
    const cost = x.quantity > EPS ? x.acb * Math.min(1, leg.quantity / x.quantity) : 0;
    x.quantity -= leg.quantity;
    x.acb -= cost;
    if (Math.abs(x.quantity) < EPS) Object.assign(x, { quantity: 0, acb: 0 });

    const rawGain = proceeds - cost;
    const d: Disposition = { transaction: t, asset: leg.asset, date: t.date, quantity: leg.quantity, proceeds, cost, rawGain, denied: 0, gain: rawGain };
    if (rawGain < 0 && toRegistered) {
      Object.assign(d, { denied: -rawGain, gain: 0, reason: 'registered-transfer' });
    } else if (rawGain < 0) {
      const { units, taxableShare } = superficialUnits(t, leg);
      if (units > EPS) {
        d.denied = -rawGain * (units / leg.quantity);
        d.gain = rawGain + d.denied;
        d.reason = 'superficial';
        // The denied loss is not gone: it raises the cost of the replacement units.
        // If they were bought in a registered account, it is lost for good.
        const carried = d.denied * taxableShare;
        if (x.quantity > EPS) x.acb += carried;
        else if (carried > 0) pending.set(leg.asset, (pending.get(leg.asset) ?? 0) + carried);
      }
    }
    dispositions.push(d);
    entries.push({ transaction: t, date: t.date, asset: leg.asset, change: -leg.quantity, ...x, disposition: d });
  };

  for (const t of txs) {
    const from = isInvestment(t.from) ? t.from : undefined, to = isInvestment(t.to) ? t.to : undefined;
    const fromTaxable = !!from && !registered.has(from.account), toTaxable = !!to && !registered.has(to.account);

    if (from && to && from.asset === to.asset) {
      if (fromTaxable && toTaxable) {
        // Moving between your own accounts is not a sale; only a fee paid in kind is.
        const fee = from.quantity - to.quantity;
        if (fee > EPS) dispose(t, { ...from, quantity: fee }, marketValue({ ...from, quantity: fee }, t.date));
      } else if (fromTaxable) dispose(t, from, marketValue(from, t.date), true);
      else if (toTaxable) acquire(t, to, marketValue(to, t.date));
      continue;
    }
    // In a swap both sides are worth what was received.
    if (fromTaxable) dispose(t, from!, t.to ? marketValue(t.to, t.date) : marketValue(from!, t.date));
    if (toTaxable) acquire(t, to!, t.from && !from ? marketValue(t.from, t.date) : marketValue(to!, t.date));
  }
  return { pools, dispositions, entries };
}

export interface RebuyWarning { asset: string; soldOn: string; safeFrom: string }

/** Assets sold at a loss recently: buying them back too soon would cancel the loss. */
export function rebuyWarnings(report: TaxReport, date: string): RebuyWarning[] {
  const latest = new Map<string, RebuyWarning>();
  for (const d of report.dispositions) {
    const safeFrom = addDays(d.date, WINDOW + 1);
    if (d.gain > -1 || d.date > date || safeFrom <= date) continue;
    latest.set(d.asset, { asset: d.asset, soldOn: d.date, safeFrom });
  }
  return [...latest.values()];
}
