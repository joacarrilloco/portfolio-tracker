import { balances, isRegistered } from '../../core/ledger.ts';
import type { Store } from '../../state.ts';
import { card, h, table } from '../dom.ts';
import { change, money, quantity } from '../format.ts';

export function accountsView(store: Store): HTMLElement {
  const { portfolio, prices, today, prefs: { currency } } = store;
  const all = balances(portfolio, today).map(b => ({ ...b, value: b.quantity * prices.price(b.asset, today, currency) }));
  const institutions = [...new Set(portfolio.accounts.map(a => a.institution))];
  const total = all.reduce((t, b) => t + b.value, 0);
  return h('div', null, card('Accounts', `Every balance today, in ${currency}. Net worth: ${money(total)}.`, institutions.map(name => {
    const accounts = portfolio.accounts.filter(a => a.institution === name);
    return h('section', null, h('h3', null, name), table([{ label: 'Account' }, { label: 'Holdings' }, { label: 'Value', numeric: true }],
      accounts.map(a => {
        const own = all.filter(b => b.account === a.id).sort((x, y) => y.value - x.value), value = own.reduce((t, b) => t + b.value, 0);
        return [h('span', null, a.name, isRegistered(a) && h('span', { class: 'badge' }, 'Registered')),
          own.map(b => `${quantity(prices.isCash(b.asset) ? +b.quantity.toFixed(2) : b.quantity)} ${b.asset}`).join(' · '), value < 0 ? change(value) : money(value)];
      })));
  })));
}
