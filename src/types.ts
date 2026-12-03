/** What the markets source hands the widgets. */

/** What a symbol is: it decides who is asked for it and how it is written. */
export type Kind = 'stock' | 'index' | 'currency' | 'crypto';

/** Who answers for a quote. The ECB's rates come through Frankfurter. */
export type ProviderId = 'ecb' | 'coingecko' | 'yahoo' | 'twelvedata' | 'finnhub';

/** The providers for stocks and indices; `none` until the user picks one. */
export type StocksProvider = 'none' | 'twelvedata' | 'finnhub' | 'yahoo';

/** Which colour a rise is painted in: green (most of the world) or red (China, Taiwan, Japan, Korea). */
export type RisesIn = 'auto' | 'green' | 'red';

export interface Point {
  /** Epoch ms. */
  t: number;
  v: number;
}

/** Where an exchange is in its day. */
export type MarketPhase = 'open' | 'pre' | 'post' | 'break' | 'closed';

export interface MarketState {
  phase: MarketPhase;
  /** When the phase changes next (epoch ms), when known. */
  until?: number;
  /** While it isn't open: when the bell rings next (the regular session, not the pre-market). */
  opens?: number;
  /** The exchange's id (exchanges.ts) when the state comes from its calendar. */
  exchange?: string;
  /** Closed for a holiday the calendar knows. */
  holiday?: boolean;
}

export interface Quote {
  /** The symbol as the watchlist has it (the key the widgets choose by). */
  key: string;
  /** What to call it: the user's name, else the provider's, else the symbol. */
  name: string;
  kind: Kind;
  price: number;
  /** The close it is compared with: yesterday's for stocks and rates, 24 h ago for coins. */
  previousClose?: number;
  change?: number;
  /** In percent (1.5 = +1.5 %). */
  changePct?: number;
  /** ISO code of the price's currency; none for an index (points) or a rate (a ratio). */
  currency?: string;
  /** When the price is from (epoch ms). */
  asOf: number;
  /** When Kiosko got it: a price already old on arrival is a late provider, not a slow refresh of ours. */
  receivedAt?: number;
  provider: ProviderId;
  /** The day's prices (a coin's last 24 h, a rate's last month). */
  curve?: Point[];
  span: 'day' | '24h' | 'month';
  market?: MarketState;
}

/** One line of the watchlist, as the source's options have it. */
export interface WatchItem {
  symbol: string;
  name: string;
  kind: Kind | 'auto';
  priceAbove: number;
  priceBelow: number;
  moveWarn: number;
  moveAlert: number;
}

/** Why a symbol (or a whole provider) has nothing to show. */
export type ProblemCode = 'no-provider' | 'no-key' | 'not-found' | 'rate-limited' | 'failed';

export interface Problem {
  /** The watchlist symbol it is about; none when it is about a whole provider. */
  key?: string;
  provider?: ProviderId;
  code: ProblemCode;
  /** What the provider said, for the logs and the editor (never a key). */
  detail?: string;
}

/** The ECB's reference rates, euro based: for converting a portfolio. */
export interface Rates {
  date: string;
  /** Units of each currency for one euro (EUR itself is 1). */
  perEuro: Record<string, number>;
}

export interface FinanceData {
  quotes: Quote[];
  /** The watchlist, with its thresholds, in the user's order. */
  watch: WatchItem[];
  problems: Problem[];
  risesIn: RisesIn;
  stocks: StocksProvider;
  rates?: Rates;
  at: number;
  /** Sample figures (the gallery, the demo): said on screen. */
  sample?: boolean;
}
