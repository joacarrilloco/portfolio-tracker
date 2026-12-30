import { rebuyWarnings } from '../../core/tax.ts';
import type { Store } from '../../state.ts';
import { card, download, h, select, table, tile } from '../dom.ts';
import { change, longDate, money, quantity } from '../format.ts';

let year = '', ledgerAsset = '';
const cad = (v: number) => money(v, true);

export function taxView(store: Store): HTMLElement {
  const { taxReport: report, today, portfolio, prices } = store;
  const years = [...new Set([today.slice(0, 4), ...report.dispositions.map(d => d.date.slice(0, 4))])].sort().reverse();
  if (!years.includes(year)) year = years[0]!;
  const sales = report.dispositions.filter(d => d.date.startsWith(year));
  const sum = (f: (d: (typeof sales)[number]) => number) => sales.reduce((t, d) => t + f(d), 0);
  const net = sum(d => d.gain), denied = sum(d => d.denied);

  const assets = [...new Set(report.entries.map(e => e.asset))].sort();
  if (!assets.includes(ledgerAsset)) ledgerAsset = assets.includes('RETAIL') ? 'RETAIL' : assets[0] ?? '';
  const entries = report.entries.filter(e => e.asset === ledgerAsset);

  const reason = (d: (typeof sales)[number]) => d.reason === 'superficial' ? h('span', { class: 'badge' }, '⚠ Superficial loss') : d.reason ? h('span', { class: 'badge' }, '⚠ Moved to registered account') : '';
  const exportCsv = () => download(`capital-gains-${year}.csv`, [
    ['Date', 'Asset', 'Quantity', 'Proceeds CAD', 'ACB CAD', 'Gain or loss CAD', 'Denied loss CAD', 'Reportable CAD', 'Description'],
    ...sales.map(d => [d.date, d.asset, d.quantity, d.proceeds.toFixed(2), d.cost.toFixed(2), d.rawGain.toFixed(2), d.denied.toFixed(2), d.gain.toFixed(2), d.transaction.description]),
  ]);

  return h('div', null,
    h('div', { class: 'controls' }, select('Tax year', years.map((y): [string, string] => [y, y]), year, v => { year = v; store.notify(); }),
      h('button', { type: 'button', onClick: exportCsv, disabled: !sales.length }, 'Download CSV')),
    h('div', { class: 'tiles' },
      tile(`Net capital gain ${year} (CAD)`, change(net), `${sales.length} ${sales.length === 1 ? 'disposition' : 'dispositions'}`),
      tile('Proceeds', money(sum(d => d.proceeds)), 'Received from sales'),
      tile('Adjusted cost base', money(sum(d => d.cost)), 'Average cost of what was sold'),
      tile('Denied losses', money(denied), denied > 0.5 ? 'Bought back within 30 days' : 'None this year')),
    ...rebuyWarnings(report, today).map(w => h('p', { class: 'warning' }, h('strong', null, 'Superficial-loss rule: '),
      `this portfolio sold ${w.asset} at a loss on ${longDate(w.soldOn)}. Buying it back before ${longDate(w.safeFrom)}, in any account, would cancel that tax loss.`)),
    card(`Sales in ${year}`, 'Taxable accounts only, in CAD at the exchange rate of each day. Simplified, and not tax advice.',
      sales.length ? table([{ label: 'Date' }, { label: 'Asset' }, { label: 'Quantity', numeric: true }, { label: 'Proceeds', numeric: true }, { label: 'ACB', numeric: true }, { label: 'Gain or loss', numeric: true }, { label: 'Denied', numeric: true }, { label: 'Reportable', numeric: true }, { label: '' }],
        sales.map(d => [d.date, d.asset, quantity(d.quantity), cad(d.proceeds), cad(d.cost), change(d.rawGain, cad), d.denied ? cad(d.denied) : '', change(d.gain, cad), reason(d)]),
        ['Total', '', '', cad(sum(d => d.proceeds)), cad(sum(d => d.cost)), change(sum(d => d.rawGain), cad), cad(denied), change(net, cad), '']) : h('p', null, 'Nothing was sold this year.')),
    card('Adjusted cost base ledger', 'One average cost per asset across all taxable accounts. A denied loss raises the cost of the units bought back.',
      h('div', { class: 'controls' }, select('Asset', assets.map((a): [string, string] => [a, `${a} · ${prices.asset(a).name}`]), ledgerAsset, v => { ledgerAsset = v; store.notify(); })),
      table([{ label: 'Date' }, { label: 'Transaction' }, { label: 'Account' }, { label: 'Change', numeric: true }, { label: 'Units held', numeric: true }, { label: 'Total ACB', numeric: true }, { label: 'ACB per unit', numeric: true }],
        entries.toReversed().map(e => {
          const leg = e.change < 0 ? e.transaction.from : e.transaction.to;
          return [e.date, e.transaction.description, portfolio.accounts.find(a => a.id === leg?.account)?.name ?? '', change(e.change, quantity), quantity(e.quantity), cad(e.acb), e.quantity ? cad(e.acb / e.quantity) : ''];
        }))));
}
