import assert from 'node:assert/strict';
import { test } from 'node:test';
import { coinId, currencyPair, defaultName, kindOf, providerFor, readWatchlist } from './symbols.ts';

test('currency pairs, however they are written', () => {
  assert.deepEqual(['EUR/USD', 'eur-usd', 'USD:JPY', 'GBP / EUR', 'EURUSD=X', 'AAPL', 'EUR'].map(currencyPair), [['EUR', 'USD'], ['EUR', 'USD'], ['USD', 'JPY'], ['GBP', 'EUR'], ['EUR', 'USD'], null, null]);
});

test('coins: the tickers people type, CoinGecko’s ids, and anything once told it is a coin', () => {
  assert.equal(coinId('BTC', 'auto'), 'bitcoin');
  assert.equal(coinId('eth', 'auto'), 'ethereum');
  assert.equal(coinId('avalanche-2', 'auto'), 'avalanche-2');
  assert.equal(coinId('pepe', 'auto'), null);
  assert.equal(coinId('pepe', 'crypto'), 'pepe');
});

test('what each line is, by how it is written unless told', () => {
  const k = (symbol: string, kind: 'auto' | 'stock' | 'index' | 'currency' | 'crypto' = 'auto') => kindOf({ symbol, kind });
  assert.deepEqual(['EUR/USD', 'BTC', '^GSPC', 'AAPL', 'SAN.MC'].map((s) => k(s)), ['currency', 'crypto', 'index', 'stock', 'stock']);
  assert.equal(k('SPX', 'index'), 'index');
  assert.deepEqual([providerFor('currency', 'none'), providerFor('crypto', 'none'), providerFor('stock', 'none'), providerFor('index', 'yahoo')], ['ecb', 'coingecko', null, 'yahoo']);
  assert.deepEqual([defaultName('eur-usd', 'currency'), defaultName('btc', 'crypto'), defaultName('^IBEX', 'index')], ['EUR/USD', 'Bitcoin', 'IBEX']);
});

test('the watchlist cleaned: blank lines and repeats out, thresholds only when positive', () => {
  const w = readWatchlist([{ symbol: ' AAPL ', priceAbove: 200 }, { symbol: '' }, { symbol: 'aapl' }, null, { symbol: 'BTC', kind: 'crypto', moveAlert: -3, name: ' Mine ' }, 'nonsense']);
  assert.deepEqual(w, [
    { symbol: 'AAPL', name: '', kind: 'auto', priceAbove: 200, priceBelow: 0, moveWarn: 0, moveAlert: 0 },
    { symbol: 'BTC', name: 'Mine', kind: 'crypto', priceAbove: 0, priceBelow: 0, moveWarn: 0, moveAlert: 0 },
  ]);
  assert.deepEqual(readWatchlist(undefined), []);
});
