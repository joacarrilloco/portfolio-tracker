type Child = Node | string | number | null | undefined | false | Child[];
type Props = Record<string, unknown>;

/** Creates an element. Text always goes in as text nodes, never as HTML. */
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, props?: Props | null, ...children: Child[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props ?? {})) {
    if (v === undefined || v === null || v === false) continue;
    if (typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v as EventListener);
    else if (k === 'style') for (const [p, x] of Object.entries(v as Record<string, string>)) el.style.setProperty(p, x);
    else if (k === 'value' || k === 'selected' || k === 'disabled') (el as unknown as Props)[k] = v;
    else el.setAttribute(k, v === true ? '' : String(v));
  }
  append(el, children);
  return el;
}
function append(el: Element, children: Child[]): void {
  for (const c of children) {
    if (Array.isArray(c)) append(el, c);
    else if (c !== null && c !== undefined && c !== false) el.append(c instanceof Node ? c : String(c));
  }
}
export function svg(tag: string, attrs: Record<string, string | number>, ...children: (Node | string)[]): SVGElement {
  const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
  el.append(...children);
  return el;
}

export const card = (title: string, subtitle: string | null, ...children: Child[]): HTMLElement =>
  h('section', { class: 'card' }, h('h2', null, title), subtitle && h('p', { class: 'subtitle' }, subtitle), children);

export const tile = (label: string, value: Child, note?: Child): HTMLElement =>
  h('div', { class: 'card tile' }, h('div', { class: 'tile-label' }, label), h('div', { class: 'tile-value' }, value), note && h('div', { class: 'note' }, note));

export interface Column { label: string; numeric?: boolean; title?: string }
export function table(columns: Column[], rows: Child[][], footer?: Child[]): HTMLElement {
  const cells = (tag: 'td' | 'th', row: Child[]) => row.map((c, i) => h(tag, { class: columns[i]?.numeric && 'num' }, c));
  return h('div', { class: 'table-wrap', tabindex: 0, role: 'region', 'aria-label': 'Table' }, h('table', null,
    h('thead', null, h('tr', null, columns.map(c => h('th', { scope: 'col', class: c.numeric && 'num', title: c.title }, c.label)))),
    h('tbody', null, rows.map(r => h('tr', null, cells('td', r)))),
    footer && h('tfoot', null, h('tr', null, cells('td', footer)))));
}

export function select<T extends string>(label: string, options: [T, string][], value: T, onChange: (v: T) => void): HTMLElement {
  return h('label', { class: 'control' }, label, h('select', { onChange: (e: Event) => onChange((e.target as HTMLSelectElement).value as T) },
    options.map(([v, text]) => h('option', { value: v, selected: v === value }, text))));
}
export const swatch = (color: string): HTMLElement => h('span', { class: 'swatch', style: { background: color }, 'aria-hidden': 'true' });

export function download(name: string, rows: (string | number)[][]): void {
  const cell = (v: string | number) => {
    // A leading = + - @ in text would run as a formula in a spreadsheet.
    const text = typeof v === 'string' && /^[=+\-@\t\r]/.test(v) ? `'${v}` : String(v);
    return /[",\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
  };
  const url = URL.createObjectURL(new Blob(['\ufeff' + rows.map(r => r.map(cell).join(',')).join('\n')], { type: 'text/csv' }));
  h('a', { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
