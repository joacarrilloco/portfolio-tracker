import { h } from './dom.ts';

const nf = (digits: number, options: Intl.NumberFormatOptions = {}) =>
  new Intl.NumberFormat('en-CA', { minimumFractionDigits: digits, maximumFractionDigits: digits, ...options });
const whole = nf(0), cents = nf(2), oneDecimal = nf(1), quantityFormat = nf(0, { maximumFractionDigits: 6 });
const compactFormat = nf(0, { notation: 'compact', maximumFractionDigits: 1 });

const signed = (v: number, text: string, plus = false): string => (v < 0 ? '−' : plus && v > 0 ? '+' : '') + text;
export const money = (v: number, exact = false): string => {
  const rounded = exact ? Math.round(v * 100) / 100 : Math.round(v);
  return signed(rounded, '$' + (exact ? cents : whole).format(Math.abs(rounded)));
};
export const compactMoney = (v: number): string => signed(v, '$' + (Math.abs(v) < 10_000 ? whole : compactFormat).format(Math.abs(v)));
export const percent = (v: number | null, plus = false): string => (v === null ? '—' : signed(+(v * 100).toFixed(1), oneDecimal.format(Math.abs(v * 100)) + '%', plus));
export const decimal = (v: number | null): string => (v === null ? '—' : signed(+v.toFixed(2), cents.format(Math.abs(v))));
export const quantity = (v: number): string => signed(v, quantityFormat.format(Math.abs(v)));

/** A gain or loss: the sign carries the meaning, colour only supports it. */
export const change = (v: number | null, text: (v: number) => string = money): HTMLElement | string => {
  if (v === null) return '—';
  const label = text(v), zero = !/[1-9]/.test(label);
  return h('span', { class: zero ? '' : v > 0 ? 'up' : 'down' }, zero || v < 0 ? label : '+' + label);
};
export const month = (ym: string): string =>
  new Intl.DateTimeFormat('en-CA', { month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${ym}-01T00:00:00Z`));
export const longDate = (d: string): string =>
  new Intl.DateTimeFormat('en-CA', { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(`${d}T00:00:00Z`));
