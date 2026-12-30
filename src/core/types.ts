export type Currency = 'CAD' | 'USD';
export type AssetKind = 'cash' | 'equity' | 'crypto';
export type AccountKind = 'brokerage' | 'crypto' | 'TFSA' | 'FHSA' | 'RRSP';

export interface Asset {
  id: string;
  name: string;
  kind: AssetKind;
  /** Currency the asset is quoted in. */
  currency: Currency;
  /** Allocation group, e.g. a coin together with the ETF that tracks it. */
  group: string;
}

export interface Account {
  id: string;
  name: string;
  institution: string;
  kind: AccountKind;
}

export interface Leg {
  account: string;
  asset: string;
  quantity: number;
}

export type TransactionType = 'buy' | 'sell' | 'transfer' | 'income' | 'dividend';

/**
 * Double-entry style record: value leaves `from` and arrives at `to`.
 * A missing side means the outside world (your bank, an employer...).
 */
export interface Transaction {
  id: string;
  date: string;
  type: TransactionType;
  description: string;
  from?: Leg;
  to?: Leg;
  /** Asset that paid this dividend or interest. */
  source?: string;
}

/** Cash paid per unit, in the asset's quote currency, on its ex-dividend date. */
export interface Dividend { date: string; amount: number }

export interface Portfolio {
  assets: Asset[];
  accounts: Account[];
  transactions: Transaction[];
}

/** One value per calendar day, starting at `start`. */
export interface MarketData {
  start: string;
  days: number;
  /** Closing price of each non-cash asset, in its own quote currency. */
  closes: Record<string, number[]>;
  dividends: Record<string, Dividend[]>;
  /** CAD per 1 USD. */
  usdcad: number[];
  /** Bank of Canada policy rate, % per year. */
  policyRate: number[];
  /** False when the Bank of Canada was unreachable and placeholder rates are used. */
  liveRates: boolean;
}

/** Which accounts a view looks at. */
export type Scope = 'all' | 'taxable' | 'registered';
