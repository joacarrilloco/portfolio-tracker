import { byDate } from '../../core/ledger.ts';
import { rebuyWarnings } from '../../core/tax.ts';
import type { Leg, Transaction, TransactionType } from '../../core/types.ts';
import { validateTransaction } from '../../core/validate.ts';
import type { Store } from '../../state.ts';
import { card, h, select, table } from '../dom.ts';
import { longDate, quantity } from '../format.ts';

const TYPES: [TransactionType, string][] = [['buy', 'Buy'], ['sell', 'Sell'], ['transfer', 'Transfer'], ['income', 'Income'], ['dividend', 'Dividend or interest']];
const PAGE = 40;
let type: TransactionType | '' = '', search = '', page = 0;

export function transactionsView(store: Store): HTMLElement {
  const { portfolio } = store, accountName = (id: string) => portfolio.accounts.find(a => a.id === id)?.name ?? id;
  const legText = (l?: Leg) => l ? h('span', null, `${quantity(l.quantity)} ${l.asset}`, h('div', { class: 'note' }, accountName(l.account))) : h('span', { class: 'note' }, 'Outside');
  const wanted = search.trim().toLowerCase();
  const found = byDate(portfolio.transactions).reverse().filter(t => (!type || t.type === type)
    && (!wanted || [t.description, t.date, t.from?.asset, t.to?.asset].some(x => x?.toLowerCase().includes(wanted))));
  const pages = Math.max(1, Math.ceil(found.length / PAGE));
  page = Math.min(page, pages - 1);
  const go = (n: number) => { page = n; store.notify(); };

  return h('div', null, card('Transactions', 'Try it: add, edit or delete anything. Your changes stay in this browser and every number updates.',
    h('div', { class: 'controls' },
      h('button', { type: 'button', class: 'primary', onClick: () => edit(store) }, 'Add transaction'),
      select<TransactionType | ''>('Type', [['', 'All'], ...TYPES], type, v => { type = v; go(0); }),
      h('label', { class: 'control' }, 'Search', h('input', { type: 'search', value: search, onChange: (e: Event) => { search = (e.target as HTMLInputElement).value; go(0); } }))),
    table([{ label: 'Date' }, { label: 'Type' }, { label: 'Description' }, { label: 'From' }, { label: 'To' }, { label: '' }],
      found.slice(page * PAGE, (page + 1) * PAGE).map(t => [t.date, TYPES.find(x => x[0] === t.type)![1], t.description, legText(t.from), legText(t.to),
        h('span', { class: 'row-actions' },
          h('button', { type: 'button', 'aria-label': `Edit ${t.description}, ${t.date}`, onClick: () => edit(store, t) }, 'Edit'),
          h('button', { type: 'button', 'aria-label': `Delete ${t.description}, ${t.date}`, onClick: () => { if (confirm(`Delete “${t.description}” from ${longDate(t.date)}?`)) store.deleteTransaction(t.id); } }, 'Delete'))])),
    h('div', { class: 'controls pager' }, h('button', { type: 'button', disabled: page === 0, onClick: () => go(page - 1) }, 'Newer'),
      h('span', { class: 'note' }, `Page ${page + 1} of ${pages} · ${found.length} transactions`),
      h('button', { type: 'button', disabled: page >= pages - 1, onClick: () => go(page + 1) }, 'Older'))));
}

function edit(store: Store, existing?: Transaction): void {
  const { portfolio, today } = store;
  const field = (label: string, control: HTMLElement) => h('label', { class: 'field' }, label, control);
  const options = (items: [string, string][], value?: string) => items.map(([v, text]) => h('option', { value: v, selected: v === value }, text));
  const date = h('input', { type: 'date', value: existing?.date ?? today, max: today, required: true });
  const kind = h('select', null, options(TYPES, existing?.type ?? 'buy'));
  const description = h('input', { value: existing?.description ?? '', maxlength: 120 });
  const side = (title: string, leg?: Leg) => {
    const account = h('select', { 'aria-label': `${title}: account` }, options([['', 'Outside'], ...portfolio.accounts.map((a): [string, string] => [a.id, `${a.institution} · ${a.name}`])], leg?.account ?? ''));
    const asset = h('select', { 'aria-label': `${title}: asset` }, options(portfolio.assets.map(a => [a.id, a.id]), leg?.asset ?? 'CAD'));
    const amount = h('input', { type: 'number', min: 0, step: 'any', value: leg?.quantity ?? '', placeholder: 'Quantity', 'aria-label': `${title}: quantity` });
    return { el: h('fieldset', null, h('legend', null, title), account, asset, amount), read: (): Leg | undefined => account.value ? { account: account.value, asset: asset.value, quantity: amount.valueAsNumber } : undefined };
  };
  const from = side('From', existing?.from), to = side('To', existing?.to), error = h('p', { class: 'error', role: 'alert' });

  const submit = (e: Event) => {
    e.preventDefault();
    const a = from.read(), b = to.read();
    const t: Transaction = {
      ...(existing?.source ? { source: existing.source } : {}),
      id: existing?.id ?? `user-${crypto.randomUUID()}`, date: date.value, type: kind.value as TransactionType,
      description: description.value.trim() || TYPES.find(x => x[0] === kind.value)![1],
      ...(a ? { from: a } : {}), ...(b ? { to: b } : {}),
    };
    const problem = validateTransaction(t, portfolio, today);
    if (problem) { error.textContent = problem; return; }
    const early = t.to && t.type !== 'transfer' && rebuyWarnings(store.taxReport, t.date).find(w => w.asset === t.to!.asset);
    if (early && !confirm(`${early.asset} was sold at a loss on ${longDate(early.soldOn)}. Buying it before ${longDate(early.safeFrom)} means that loss cannot be claimed. Save anyway?`)) return;
    dialog.close();
    store.saveTransaction(t);
  };
  const dialog = h('dialog', { 'aria-label': existing ? 'Edit transaction' : 'Add transaction' }, h('form', { onSubmit: submit },
    h('h2', null, existing ? 'Edit transaction' : 'Add transaction'),
    h('div', { class: 'form-grid' }, field('Date', date), field('Type', kind), field('Description', description)),
    from.el, to.el, error,
    h('div', { class: 'controls end' }, h('button', { type: 'button', onClick: () => dialog.close() }, 'Cancel'), h('button', { class: 'primary' }, 'Save'))));
  dialog.addEventListener('close', () => dialog.remove());
  document.body.append(dialog);
  dialog.showModal();
}
