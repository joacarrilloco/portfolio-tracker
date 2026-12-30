import { addDays, daysBetween } from './dates.ts';
import type { Asset, Currency, MarketData } from './types.ts';

/** Constant-time price and exchange-rate lookups over daily market data. */
export class PriceBook {
  readonly start: string;
  readonly end: string;
  private readonly assets: Map<string, Asset>;

  private readonly market: MarketData;
  private readonly reinvested = new Map<string, number[]>();

  constructor(market: MarketData, assets: Asset[]) {
    this.market = market;
    if (market.days < 1) throw new Error('Market data is empty');
    this.start = market.start;
    this.end = addDays(market.start, market.days - 1);
    this.assets = new Map(assets.map(a => [a.id, a]));
  }

  /** Dates outside the data use the nearest known day. */
  private index(date: string): number {
    return Math.min(this.market.days - 1, Math.max(0, daysBetween(this.start, date)));
  }

  usdcad(date: string): number {
    return this.market.usdcad[this.index(date)]!;
  }

  /** Policy rate as a fraction, e.g. 0.0275. */
  policyRate(date: string): number {
    return this.market.policyRate[this.index(date)]! / 100;
  }

  asset(id: string): Asset {
    const asset = this.assets.get(id);
    if (!asset) throw new Error(`Unknown asset: ${id}`);
    return asset;
  }

  isCash(id: string): boolean {
    return this.asset(id).kind === 'cash';
  }

  /** Price of one unit in the asset's own quote currency. */
  native(id: string, date: string): number {
    if (this.isCash(id)) return 1;
    const series = this.market.closes[id];
    if (!series) throw new Error(`No prices for ${id}`);
    return series[this.index(date)]!;
  }

  /**
   * Price of one unit in `currency`, converted at that day's exchange rate,
   * so past values never move when today's rate does.
   */
  price(id: string, date: string, currency: Currency): number {
    const quoted = this.asset(id).currency;
    const value = this.native(id, date);
    if (quoted === currency) return value;
    return quoted === 'USD' ? value * this.usdcad(date) : value / this.usdcad(date);
  }

  /**
   * What one unit bought at the start is worth if every dividend bought more of it.
   * Benchmarks use this: the portfolio's own dividends count, so theirs must too.
   */
  totalReturn(id: string, date: string, currency: Currency): number {
    let units = this.reinvested.get(id);
    if (!units) {
      const paid = new Map<number, number>();
      for (const d of this.market.dividends[id] ?? []) paid.set(this.index(d.date), d.amount);
      let held = 1;
      units = Array.from({ length: this.market.days }, (_, i) => (held *= 1 + (paid.get(i) ?? 0) / this.market.closes[id]![i]!));
      this.reinvested.set(id, units);
    }
    return units[this.index(date)]! * this.price(id, date, currency);
  }
}
