/** Dates are ISO `YYYY-MM-DD` strings, which compare correctly with `<` and `>`. */
export const DAY_MS = 86_400_000;

export const toMs = (date: string): number => Date.parse(`${date}T00:00:00Z`);
export const fromMs = (ms: number): string => new Date(ms).toISOString().slice(0, 10);
export const addDays = (date: string, n: number): string => fromMs(toMs(date) + n * DAY_MS);
export const daysBetween = (a: string, b: string): number => Math.round((toMs(b) - toMs(a)) / DAY_MS);
export const isWeekend = (date: string): boolean => [0, 6].includes(new Date(toMs(date)).getUTCDay());
export const monthEnd = (date: string): string =>
  fromMs(Date.UTC(+date.slice(0, 4), +date.slice(5, 7), 0));

/** Today in the portfolio's home time zone, whatever the visitor's or the server's is. */
export const today = (now = new Date()): string =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Toronto', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);

export const isValidDate = (s: string): boolean =>
  /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(toMs(s)) && fromMs(toMs(s)) === s;
