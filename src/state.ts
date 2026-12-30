import { averageCost } from './core/cost.ts';
import { PriceBook } from './core/prices.ts';
import { taxReport, type TaxReport } from './core/tax.ts';
import type { Currency, Portfolio, Scope, Transaction } from './core/types.ts';
import type { Snapshot } from './demo/snapshot.ts';

/** Visitor edits, kept apart from the demo data so new demo days still show up. */
interface Edits { transactions: Record<string, Transaction | null> }

const EDITS_KEY = 'portfolio-tracker.edits.v3';
const PREFS_KEY = 'portfolio-tracker.prefs.v3';

function load<T extends object>(key: string, fallback: T): T {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(key) ?? 'null');
    return value && typeof value === 'object' ? { ...fallback, ...value } : fallback;
  } catch { return fallback; }
}
function save(key: string, value: unknown): void {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* private mode or full: keep working in memory */ }
}

export class Store {
  readonly prices: PriceBook;
  readonly today: string;
  readonly liveRates: boolean;
  portfolio: Portfolio;
  prefs: { currency: Currency; scope: Scope; benchmark: string };
  private readonly base: Portfolio;
  private edits: Edits;
  private tax?: TaxReport;
  private listeners: (() => void)[] = [];

  constructor(snapshot: Snapshot) {
    this.base = snapshot.portfolio;
    this.today = snapshot.generatedOn;
    this.liveRates = snapshot.market.liveRates;
    this.prices = new PriceBook(snapshot.market, snapshot.portfolio.assets);
    this.edits = load<Edits>(EDITS_KEY, { transactions: {} });
    this.prefs = load(PREFS_KEY, { currency: 'CAD', scope: 'all', benchmark: 'US500' });
    this.portfolio = this.merge();
  }

  private merge(): Portfolio {
    const { transactions } = this.edits, seen = new Set<string>();
    const merged = this.base.transactions.flatMap(t => {
      seen.add(t.id);
      const edit = transactions[t.id];
      return edit === null ? [] : [edit ?? t];
    });
    for (const [id, t] of Object.entries(transactions)) if (t && !seen.has(id)) merged.push(t);
    return { ...this.base, transactions: merged };
  }

  private commit(): void {
    save(EDITS_KEY, this.edits);
    this.portfolio = this.merge();
    this.tax = undefined;
    this.notify();
  }

  get edited(): boolean { return Object.keys(this.edits.transactions).length > 0; }
  get taxReport(): TaxReport { return (this.tax ??= taxReport(this.portfolio, this.prices)); }
  costs(): Map<string, number> { return averageCost(this.portfolio, this.prices, this.today, this.prefs.scope, this.prefs.currency); }

  saveTransaction(t: Transaction): void { this.edits.transactions[t.id] = t; this.commit(); }
  deleteTransaction(id: string): void {
    if (this.base.transactions.some(t => t.id === id)) this.edits.transactions[id] = null;
    else delete this.edits.transactions[id];
    this.commit();
  }
  reset(): void { this.edits = { transactions: {} }; this.commit(); }
  setPrefs(prefs: Partial<Store['prefs']>): void { Object.assign(this.prefs, prefs); save(PREFS_KEY, this.prefs); this.notify(); }

  onChange(f: () => void): void { this.listeners.push(f); }
  notify(): void { this.listeners.forEach(f => f()); }
}
