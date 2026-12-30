import './style.css';
import type { Currency, Scope } from './core/types.ts';
import type { Snapshot } from './demo/snapshot.ts';
import { Store } from './state.ts';
import { h, select } from './ui/dom.ts';
import { accountsView } from './ui/views/accounts.ts';
import { performanceView } from './ui/views/performance.ts';
import { portfolioView } from './ui/views/portfolio.ts';
import { taxView } from './ui/views/tax.ts';
import { transactionsView } from './ui/views/transactions.ts';

const VIEWS: Record<string, { name: string; view: (s: Store) => HTMLElement; filters: ('scope' | 'currency')[] }> = {
  portfolio: { name: 'Portfolio', view: portfolioView, filters: ['scope', 'currency'] },
  performance: { name: 'Performance', view: performanceView, filters: ['scope', 'currency'] },
  tax: { name: 'Tax', view: taxView, filters: [] },
  accounts: { name: 'Accounts', view: accountsView, filters: ['currency'] },
  transactions: { name: 'Transactions', view: transactionsView, filters: [] },
};
const SCOPES: [Scope, string][] = [['all', 'All accounts'], ['taxable', 'Taxable'], ['registered', 'Registered (TFSA, FHSA, RRSP)']];

const app = document.getElementById('app')!;
const currentTab = () => (location.hash.slice(1) in VIEWS ? location.hash.slice(1) : 'portfolio');

function toggleTheme(): void {
  const root = document.documentElement;
  const dark = root.dataset.theme ? root.dataset.theme === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
  root.dataset.theme = dark ? 'light' : 'dark';
}

function render(store: Store): void {
  const tab = currentTab(), { name, view, filters } = VIEWS[tab]!, { prefs } = store;
  document.title = `${name} · Portfolio tracker`;
  app.replaceChildren(
    h('header', null, h('h1', null, 'Portfolio tracker'),
      store.edited && h('button', { type: 'button', onClick: () => { if (confirm('Discard your changes and go back to the original demo data?')) store.reset(); } }, 'Reset demo'),
      h('button', { type: 'button', onClick: toggleTheme }, 'Light / dark')),
    h('p', { class: 'demo-note' }, h('strong', null, 'This is a demo. '), 'The investor is invented and market prices are simulated. ',
      'Try editing a transaction: changes stay in your browser. Not financial advice.'),
    h('nav', { 'aria-label': 'Sections' }, Object.entries(VIEWS).map(([id, v]) => h('a', { href: `#${id}`, 'aria-current': id === tab && 'page' }, v.name))),
    filters.length ? h('div', { class: 'controls' },
      filters.includes('scope') && select('Accounts', SCOPES, prefs.scope, scope => store.setPrefs({ scope })),
      filters.includes('currency') && select<Currency>('Currency', [['CAD', 'CAD'], ['USD', 'USD']], prefs.currency, currency => store.setPrefs({ currency }))) : '',
    h('main', null, view(store)),
    h('footer', { class: 'note' }, store.liveRates ? 'Prices are simulated. Exchange and interest rates are real, from the Bank of Canada.' : 'Prices are simulated. The Bank of Canada could not be reached, so exchange and interest rates are placeholders.'));
}

async function start(): Promise<void> {
  app.replaceChildren(h('p', { class: 'loading', role: 'status' }, 'Loading the demo…'));
  try {
    const response = await fetch('/api/snapshot');
    if (!response.ok) throw new Error(`The server answered ${response.status}`);
    const store = new Store((await response.json()) as Snapshot);
    store.onChange(() => render(store));
    addEventListener('hashchange', () => { render(store); scrollTo(0, 0); });
    render(store);
  } catch (error) {
    console.error(error);
    app.replaceChildren(h('div', { class: 'loading' }, h('p', { role: 'alert' }, 'The demo could not be loaded.'), h('button', { type: 'button', onClick: start }, 'Try again')));
  }
}
void start();
