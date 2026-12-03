/**
 * Reading the watchlist: what each symbol is (a stock, an index, a currency
 * pair, a coin), who is asked for it, and its name to show.
 */
import type { Kind, ProviderId, StocksProvider, WatchItem } from './types.ts';

/** Coin tickers people type, to CoinGecko's ids. Anything else is taken as an id itself (`bitcoin`). */
export const COINS: Record<string, { id: string; name: string }> = {
  BTC: { id: 'bitcoin', name: 'Bitcoin' },
  ETH: { id: 'ethereum', name: 'Ethereum' },
  SOL: { id: 'solana', name: 'Solana' },
  XRP: { id: 'ripple', name: 'XRP' },
  ADA: { id: 'cardano', name: 'Cardano' },
  DOGE: { id: 'dogecoin', name: 'Dogecoin' },
  BNB: { id: 'binancecoin', name: 'BNB' },
  USDT: { id: 'tether', name: 'Tether' },
  USDC: { id: 'usd-coin', name: 'USD Coin' },
  DOT: { id: 'polkadot', name: 'Polkadot' },
  LTC: { id: 'litecoin', name: 'Litecoin' },
  TRX: { id: 'tron', name: 'TRON' },
  AVAX: { id: 'avalanche-2', name: 'Avalanche' },
  LINK: { id: 'chainlink', name: 'Chainlink' },
  XLM: { id: 'stellar', name: 'Stellar' },
  BCH: { id: 'bitcoin-cash', name: 'Bitcoin Cash' },
};
const COIN_IDS = new Map(Object.values(COINS).map((c) => [c.id, c]));

/** The currencies the ECB publishes reference rates for (and the euro). */
export const ECB_CURRENCIES = new Set(['EUR', 'USD', 'JPY', 'BGN', 'CZK', 'DKK', 'GBP', 'HUF', 'PLN', 'RON', 'SEK', 'CHF', 'ISK', 'NOK', 'TRY', 'AUD', 'BRL', 'CAD', 'CNY', 'HKD', 'IDR', 'ILS', 'INR', 'KRW', 'MXN', 'MYR', 'NZD', 'PHP', 'SGD', 'THB', 'ZAR']);

const PAIR = /^([A-Za-z]{3})\s*[/:-]\s*([A-Za-z]{3})$/;

/** `EUR/USD`, `eur-usd`, `EURUSD=X` → `['EUR', 'USD']`; anything else: null. */
export function currencyPair(symbol: string): [string, string] | null {
  const s = symbol.trim();
  const m = PAIR.exec(s) ?? /^([A-Za-z]{3})([A-Za-z]{3})=X$/.exec(s);
  return m ? [m[1]!.toUpperCase(), m[2]!.toUpperCase()] : null;
}

/** A coin's CoinGecko id for what the user typed (`BTC`, `btc`, `bitcoin`), or null if it doesn't look like one. */
export function coinId(symbol: string, kind: Kind | 'auto'): string | null {
  const s = symbol.trim();
  const known = COINS[s.toUpperCase()];
  if (known) return known.id;
  if (COIN_IDS.has(s.toLowerCase())) return s.toLowerCase();
  // Told it is a coin: take what was typed as CoinGecko's id.
  return kind === 'crypto' && /^[a-z0-9-]+$/i.test(s) ? s.toLowerCase() : null;
}

/** What a watchlist line is, by its `kind` or by how it is written. */
export function kindOf(item: Pick<WatchItem, 'symbol' | 'kind'>): Kind {
  if (item.kind !== 'auto') return item.kind;
  const s = item.symbol.trim();
  if (currencyPair(s)) return 'currency';
  if (coinId(s, 'auto')) return 'crypto';
  return s.startsWith('^') ? 'index' : 'stock';
}

/** Who answers for a symbol of this kind. */
export function providerFor(kind: Kind, stocks: StocksProvider): ProviderId | null {
  if (kind === 'currency') return 'ecb';
  if (kind === 'crypto') return 'coingecko';
  return stocks === 'none' ? null : stocks;
}

/** The name to show when neither the user nor the provider gave one. */
export function defaultName(symbol: string, kind: Kind): string {
  if (kind === 'currency') {
    const p = currencyPair(symbol);
    return p ? `${p[0]}/${p[1]}` : symbol.toUpperCase();
  }
  if (kind === 'crypto') {
    const c = COINS[symbol.trim().toUpperCase()] ?? COIN_IDS.get(symbol.trim().toLowerCase());
    if (c) return c.name;
  }
  return symbol.trim().replace(/^\^/, '');
}

/** The watchlist as the options have it, cleaned: blank lines out, each symbol once, numbers sane. */
export function readWatchlist(raw: unknown): WatchItem[] {
  const out: WatchItem[] = [];
  const seen = new Set<string>();
  const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0);
  for (const r of Array.isArray(raw) ? raw : []) {
    const o = (r ?? {}) as Record<string, unknown>;
    const symbol = typeof o.symbol === 'string' ? o.symbol.trim() : '';
    if (!symbol || seen.has(symbol.toUpperCase())) continue;
    seen.add(symbol.toUpperCase());
    const kind = (['stock', 'index', 'currency', 'crypto'] as const).find((k) => k === o.kind) ?? 'auto';
    out.push({ symbol, name: typeof o.name === 'string' ? o.name.trim() : '', kind, priceAbove: num(o.priceAbove), priceBelow: num(o.priceBelow), moveWarn: num(o.moveWarn), moveAlert: num(o.moveAlert) });
  }
  return out;
}
