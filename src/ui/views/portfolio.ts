import { dailySeries, holdings, monthlyBreakdown } from '../../core/ledger.ts';
import type { Store } from '../../state.ts';
import { lineChart, segmentedBar } from '../charts.ts';
import { card, h, swatch, table, tile } from '../dom.ts';
import { change, compactMoney, money, month, percent, quantity } from '../format.ts';

export function portfolioView(store: Store): HTMLElement {
  const { portfolio, prices, today, prefs: { currency, scope } } = store;
  const series = dailySeries(portfolio, prices, prices.start, today, scope, currency), months = monthlyBreakdown(series);
  const held = holdings(portfolio, today, scope), costs = store.costs();
  const total = series.values.at(-1)!, thisMonth = months.at(-1)!;

  const rows = [...held].map(([id, q]) => {
    const asset = prices.asset(id), value = q * prices.price(id, today, currency), cost = costs.get(id);
    return { asset, q, value, cost, gain: cost === undefined ? null : value - cost };
  }).sort((a, b) => b.value - a.value);
  const gain = rows.reduce((t, r) => t + (r.gain ?? 0), 0), cost = rows.reduce((t, r) => t + (r.cost ?? 0), 0);

  // Colours follow the group, not its rank, so filtering never repaints them. Cash comes last.
  const names = [...new Set(portfolio.assets.map(a => a.group))];
  const groups = [...names.filter(n => n !== 'Cash'), 'Cash'].map((name, i) => ({
    name, color: `var(--series-${i + 1})`, darkText: i === 3, value: rows.filter(r => r.asset.group === name).reduce((t, r) => t + r.value, 0),
  }));
  const colorOf = (group: string) => groups.find(g => g.name === group)!.color;

  let sum = series.opening;
  const contributed = series.flows.map(f => (sum += f));

  return h('div', null,
    h('div', { class: 'tiles' },
      tile(`Value (${currency})`, money(total), `As of ${today}`),
      tile('This month', change(total - thisMonth.opening), h('span', null, 'Contributions ', change(thisMonth.contributions), ' · Market ', change(thisMonth.market))),
      tile('Unrealized gain', change(gain), cost ? `${percent(gain / cost, true)} on cost` : 'No investments in this view'),
      tile('Market gain since 2023', change(total - contributed.at(-1)!), 'Everything above what was contributed')),
    card('Value over time', 'The gap between the lines is what the market added or took away.',
      lineChart('Portfolio value and net contributions', series.dates, [
        { name: 'Portfolio value', color: 'var(--series-1)', values: series.values },
        { name: 'Net contributions', color: 'var(--series-2)', values: contributed },
      ], v => money(v), compactMoney)),
    card('Allocation', 'A coin and the ETF that tracks it count as one group.',
      segmentedBar('Allocation', groups),
      table([{ label: 'Group' }, { label: 'Value', numeric: true }, { label: 'Share', numeric: true }],
        groups.filter(g => Math.abs(g.value) > 0.5).sort((a, b) => b.value - a.value).map(g => [h('span', null, swatch(g.color), g.name), money(g.value), percent(g.value / total)]))),
    card('Holdings', 'Cost is converted at the exchange rate of each purchase, not today\'s.',
      table([{ label: 'Asset' }, { label: 'Quantity', numeric: true }, { label: 'Price', numeric: true }, { label: 'Average cost', numeric: true }, { label: 'Value', numeric: true }, { label: 'Share', numeric: true }, { label: 'Unrealized gain', numeric: true }],
        rows.map(r => [
          h('span', { title: r.asset.name }, swatch(colorOf(r.asset.group)), r.asset.id, h('span', { class: 'note' }, ` ${r.asset.name}`)),
          quantity(r.q), money(prices.price(r.asset.id, today, currency), true),
          r.cost === undefined ? '—' : money(r.cost / r.q, true), money(r.value), percent(r.value / total),
          r.gain === null ? '—' : h('span', null, change(r.gain), ` (${percent(r.gain / r.cost!, true)})`),
        ]),
        ['Total', '', '', '', money(total), percent(1), change(gain)])),
    card('Month by month', 'Each month\'s change, split into what was added and what the market did.',
      h('details', null, h('summary', null, `Show ${months.length} months`),
        table([{ label: 'Month' }, { label: 'Opening', numeric: true }, { label: 'Contributions', numeric: true }, { label: 'Market', numeric: true }, { label: 'Closing', numeric: true }],
          months.toReversed().map(m => [month(m.month), money(m.opening), change(m.contributions), change(m.market), money(m.closing)])))));
}
