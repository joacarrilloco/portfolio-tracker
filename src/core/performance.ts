import { daysBetween, isWeekend } from './dates.ts';
import type { DailySeries } from './ledger.ts';

const TRADING_DAYS = 252;

const mean = (xs: number[]): number => xs.reduce((t, x) => t + x, 0) / (xs.length || 1);

function covariance(xs: number[], ys: number[]): number {
  const mx = mean(xs), my = mean(ys);
  return xs.reduce((t, x, i) => t + (x - mx) * (ys[i]! - my), 0) / Math.max(1, xs.length - 1);
}
const stdev = (xs: number[]): number => Math.sqrt(covariance(xs, xs));

export interface CashFlow { day: number; amount: number }

/**
 * Money-weighted return: the annual rate r that solves  Σ amount / (1+r)^(day/365) = 0.
 * Newton's method first, bisection when it does not converge. Null when no rate exists.
 */
export function xirr(flows: CashFlow[]): number | null {
  if (!flows.some(f => f.amount > 0) || !flows.some(f => f.amount < 0)) return null;
  const scale = Math.max(...flows.map(f => Math.abs(f.amount)));
  const npv = (r: number) => flows.reduce((t, f) => t + f.amount / scale / (1 + r) ** (f.day / 365), 0);
  const slope = (r: number) => flows.reduce((t, f) => t - ((f.day / 365) * f.amount) / scale / (1 + r) ** (f.day / 365 + 1), 0);

  let r = 0.1;
  for (let i = 0; i < 50; i++) {
    const step = npv(r) / slope(r);
    if (!Number.isFinite(step) || r - step <= -0.99) break;
    r -= step;
    if (Math.abs(step) < 1e-10) return r;
  }
  let lo = -0.99, hi = 10;
  if (npv(lo) * npv(hi) > 0) return null;
  for (let i = 0; i < 200 && hi - lo > 1e-10; i++) {
    const mid = (lo + hi) / 2;
    if (npv(lo) * npv(mid) <= 0) hi = mid; else lo = mid;
  }
  return (lo + hi) / 2;
}

/** Daily returns with contributions removed. A day's flow is assumed to arrive at the close. */
export function dailyReturns(s: DailySeries): number[] {
  // A return on a nearly empty account says nothing, so those days count as zero.
  const floor = Math.max(1, 0.001 * Math.max(s.opening, ...s.values));
  return s.values.map((v, i) => {
    const previous = i ? s.values[i - 1]! : s.opening;
    return previous > floor ? (v - previous - s.flows[i]!) / previous : 0;
  });
}

export interface Drawdown { depth: number; from: string | null; to: string | null }

/** Deepest fall from a previous high. `index` is a growth index that starts at 1. */
export function maxDrawdown(index: number[], dates: string[], openingDate: string): Drawdown {
  let peak = 1, peakDate = openingDate;
  const worst: Drawdown = { depth: 0, from: null, to: null };
  index.forEach((v, i) => {
    if (v > peak) { peak = v; peakDate = dates[i]!; }
    if (v / peak - 1 < worst.depth) Object.assign(worst, { depth: v / peak - 1, from: peakDate, to: dates[i]! });
  });
  return worst;
}

export interface RiskStats {
  /** Time-weighted return over the whole period. */
  twr: number;
  /** Per year; null for periods under a year, where annualizing exaggerates. */
  annualized: number | null;
  volatility: number;
  sharpe: number | null;
  drawdown: Drawdown;
  /** Growth of 1, one value per day. */
  index: number[];
}

export interface Performance {
  portfolio: RiskStats;
  benchmark: RiskStats;
  xirr: number | null;
  beta: number | null;
  correlation: number | null;
  riskFree: number;
  contributions: number;
  finalValue: number;
  /** Final value had every contribution bought the benchmark on the same day. */
  benchmarkValue: number;
}

const grow = (returns: number[]): number[] => {
  let level = 1;
  return returns.map(r => (level *= 1 + r));
};

/** Folds weekend moves (crypto trades every day) into the next weekday, to line up with stock markets. */
function toTradingDays(returns: number[], dates: string[]): number[] {
  const out: number[] = [];
  let level = 1;
  returns.forEach((r, i) => {
    level *= 1 + r;
    if (isWeekend(dates[i]!)) return;
    out.push(level - 1);
    level = 1;
  });
  return out;
}

export function performance(s: DailySeries, benchmarkPrice: (date: string) => number, policyRate: (date: string) => number): Performance {
  if (!s.dates.length) throw new Error('Empty period');
  const prices = [benchmarkPrice(s.openingDate), ...s.dates.map(benchmarkPrice)];
  const rp = dailyReturns(s), rb = s.dates.map((_, i) => prices[i + 1]! / prices[i]! - 1);

  const weekdays = s.dates.filter(d => !isWeekend(d));
  const riskFreeSteps = weekdays.map((d, i) => (policyRate(d) * daysBetween(weekdays[i - 1] ?? s.openingDate, d)) / 365);
  const tp = toTradingDays(rp, s.dates), tb = toTradingDays(rb, s.dates);

  const stats = (daily: number[], trading: number[]): RiskStats => {
    const index = grow(daily), twr = index.at(-1)! - 1, sd = stdev(trading), days = s.dates.length;
    return {
      twr,
      annualized: days >= 365 ? (1 + twr) ** (365 / days) - 1 : null,
      volatility: sd * Math.sqrt(TRADING_DAYS),
      sharpe: sd > 1e-12 ? (mean(trading.map((r, i) => r - riskFreeSteps[i]!)) / sd) * Math.sqrt(TRADING_DAYS) : null,
      drawdown: maxDrawdown(index, s.dates, s.openingDate),
      index,
    };
  };

  const finalValue = s.values.at(-1)!, cov = covariance(tp, tb), sp = stdev(tp), sb = stdev(tb);
  const units = s.flows.reduce((u, f, i) => u + f / prices[i + 1]!, s.opening / prices[0]!);
  return {
    portfolio: stats(rp, tp),
    benchmark: stats(rb, tb),
    xirr: xirr([
      { day: 0, amount: -s.opening },
      ...s.flows.map((f, i) => ({ day: i + 1, amount: -f })).filter(f => f.amount !== 0),
      { day: s.dates.length, amount: finalValue },
    ]),
    beta: sb > 1e-12 ? cov / sb ** 2 : null,
    correlation: sb > 1e-12 && sp > 1e-12 ? cov / (sb * sp) : null,
    riskFree: mean(weekdays.map(policyRate)),
    contributions: s.flows.reduce((t, f) => t + f, 0),
    finalValue,
    benchmarkValue: units * prices.at(-1)!,
  };
}
