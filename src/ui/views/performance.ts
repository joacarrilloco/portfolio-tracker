import { addDays } from '../../core/dates.ts';
import { dailySeries } from '../../core/ledger.ts';
import { performance, type RiskStats } from '../../core/performance.ts';
import type { Store } from '../../state.ts';
import { lineChart } from '../charts.ts';
import { card, h, select, table, tile } from '../dom.ts';
import { change, decimal, longDate, money, percent } from '../format.ts';

const BENCHMARKS = ['US500', 'NAS100', 'CANADA', 'WORLD'];
let period = 'all';

const metric = (meaning: string, detail: string) => h('span', null, meaning, h('span', { class: 'detail' }, detail));

export function performanceView(store: Store): HTMLElement {
  const { portfolio, prices, today, prefs: { currency, scope, benchmark } } = store;
  const years = Array.from({ length: +today.slice(0, 4) - 2022 }, (_, i) => String(+today.slice(0, 4) - i));
  const start = period === 'all' ? addDays(prices.start, 4) : period === '12m' ? addDays(today, -364) : period === '2023' ? addDays(prices.start, 4) : `${period}-01-01`;
  const end = /^\d/.test(period) && period !== '12m' && `${period}-12-31` < today ? `${period}-12-31` : today;

  const series = dailySeries(portfolio, prices, start, end, scope, currency);
  const p = performance(series, d => prices.totalReturn(benchmark, d, currency), d => prices.policyRate(d));
  const difference = p.finalValue - p.benchmarkValue;
  const row = (label: string, f: (s: RiskStats) => Node | string) => [label, f(p.portfolio), f(p.benchmark)];

  return h('div', null,
    h('div', { class: 'controls' },
      select('Period', [['all', 'Since the start'], ['12m', 'Last 12 months'], ...years.map((y): [string, string] => [y, y])], period, v => { period = v; store.notify(); }),
      select('Benchmark', portfolio.assets.filter(a => BENCHMARKS.includes(a.id)).map((a): [string, string] => [a.id, `${a.id} · ${a.name}`]), benchmark, v => store.setPrefs({ benchmark: v }))),
    h('div', { class: 'tiles three' },
      tile('Time-weighted return (TWR)', change(p.portfolio.twr, percent), metric('How good the investments were, ignoring when money was added.',
        `${p.portfolio.annualized === null ? '' : `${percent(p.portfolio.annualized, true)} per year · `}${benchmark} ${percent(p.benchmark.twr, true)}`)),
      tile('Money-weighted return (XIRR)', change(p.xirr, percent), metric('Yearly return on the actual money, including when it was added.', 'Per year')),
      tile('Sharpe ratio', decimal(p.portfolio.sharpe), metric('Return earned for each unit of risk. Higher is better.', `${benchmark} ${decimal(p.benchmark.sharpe)} · risk-free rate ${percent(p.riskFree)}`)),
      tile('Volatility', percent(p.portfolio.volatility), metric('How much the value swings in a typical year.', `${benchmark} ${percent(p.benchmark.volatility)}`)),
      tile('Deepest fall', percent(p.portfolio.drawdown.depth), metric('The worst drop from a previous high.',
        `${benchmark} ${percent(p.benchmark.drawdown.depth)}${p.portfolio.drawdown.from ? ` · ${longDate(p.portfolio.drawdown.from)} to ${longDate(p.portfolio.drawdown.to!)}` : ''}`)),
      tile('Beta', decimal(p.beta), metric(`How much it tends to move when ${benchmark} moves 1%.`, `Correlation ${decimal(p.correlation)}`))),
    card('Growth of $100', `Contributions removed, so the lines compare investment results only (${currency}).`,
      lineChart('Growth of $100', series.dates, [
        { name: 'Portfolio', color: 'var(--series-1)', values: p.portfolio.index.map(v => v * 100) },
        { name: benchmark, color: 'var(--series-2)', values: p.benchmark.index.map(v => v * 100) },
      ], v => money(v, true), v => money(v))),
    card(`Compared with ${benchmark}`, null,
      h('p', null, `If every contribution had bought ${benchmark} on the same day, the result would be `, h('strong', null, money(p.benchmarkValue)), ` instead of ${money(p.finalValue)}: a difference of `, change(difference), '.'),
      table([{ label: '' }, { label: 'Portfolio', numeric: true }, { label: benchmark, numeric: true }], [
        row('Time-weighted return', s => change(s.twr, percent)),
        row('Per year', s => change(s.annualized, percent)),
        row('Volatility', s => percent(s.volatility)),
        row('Sharpe ratio', s => decimal(s.sharpe)),
        row('Deepest fall', s => percent(s.drawdown.depth)),
        ['Beta', decimal(p.beta), '1.00'],
        ['Correlation', decimal(p.correlation), '1.00'],
      ]),
      h('details', null, h('summary', null, 'How these are calculated'), h('ul', { class: 'note' },
        h('li', null, 'Daily return = (value today − value yesterday − contributions today) ÷ value yesterday. Dividends and interest are return, not contributions.'),
        h('li', null, 'The benchmark includes its dividends, reinvested on the day they are paid, so the comparison is fair.'),
        h('li', null, 'Time-weighted return compounds the daily returns. Money-weighted return (XIRR) solves for the one rate that explains every deposit and withdrawal.'),
        h('li', null, 'Volatility and Sharpe use weekday returns, annualized over 252 trading days. Weekend crypto moves count on the next weekday.'),
        h('li', null, 'The risk-free rate is the Bank of Canada policy rate on each day.')))));
}
