import { addDays, isWeekend } from '../src/core/dates.ts';
import { DEMO_ASSETS, type Quotes, type RateObservation } from '../src/demo/market.ts';
import { normal, seeded } from './random.ts';

const FIRST = '2022-12-20';

/** Repeatable made-up prices, so tests never touch the network. NKE falls, everything else drifts up. */
export function fakeQuotes(end: string): Record<string, Quotes> {
  return Object.fromEntries(DEMO_ASSETS.filter(a => a.kind !== 'cash').map(({ id }) => {
    const random = seeded(id), closes = new Map<string, number>();
    let price = 100;
    for (let d = FIRST; d <= end; d = addDays(d, 1)) {
      price *= Math.exp((id === 'NKE' ? -0.0012 : 0.0003) + (id === 'NKE' ? 0.002 : 0.008) * normal(random));
      if (id === 'BTC' || !isWeekend(d)) closes.set(d, price);
    }
    return [id, { closes, dividends: [...closes.keys()].filter(d => id !== 'BTC' && /-(03|06|09|12)-2[0-9]$/.test(d)).filter((d, i, all) => all[i - 1]?.slice(0, 7) !== d.slice(0, 7)).map(date => ({ date, amount: 0.5 })) }];
  }));
}
export const fakeRates: RateObservation[] = [{ date: '2022-12-30', usdcad: 1.3, policyRate: 4.25 }, { date: '2023-01-03', usdcad: 1.4 }];
