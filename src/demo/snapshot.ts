import type { MarketData, Portfolio } from '../core/types.ts';
import { buildMarket, type Quotes, type RateObservation } from './market.ts';
import { buildPortfolio } from './portfolio.ts';

export interface Snapshot { generatedOn: string; market: MarketData; portfolio: Portfolio }

export function buildSnapshot(date: string, quotes: Record<string, Quotes>, rates: RateObservation[]): Snapshot {
  const market = buildMarket(date, quotes, rates);
  return { generatedOn: date, market, portfolio: buildPortfolio(market) };
}
