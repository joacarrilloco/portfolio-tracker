import type { MarketData, Portfolio } from '../core/types.ts';
import { buildMarket, type RateObservation } from './market.ts';
import { buildPortfolio } from './portfolio.ts';

export interface Snapshot { generatedOn: string; market: MarketData; portfolio: Portfolio }

export function buildSnapshot(date: string, rates: RateObservation[] | null): Snapshot {
  const market = buildMarket(date, rates);
  return { generatedOn: date, market, portfolio: buildPortfolio(market) };
}
