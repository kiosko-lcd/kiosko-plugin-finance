/**
 * Records the answers of the keyless providers into src/fixtures, for the
 * tests: the ECB's rates through Frankfurter, CoinGecko's prices and a day
 * of one coin, and Yahoo's chart of a few symbols (the opt-in provider).
 * About ten requests, one after another, a second apart.
 *
 *   node scripts/capture-fixtures.ts
 *
 * Twelve Data and Finnhub need a key: their fixtures are written by hand
 * from the examples in their documentation (src/fixtures/twelvedata,
 * src/fixtures/finnhub), and say so.
 */
import { mkdirSync, writeFileSync } from 'node:fs';

const UA = 'kiosko-plugin-finance/0.1.0 (+https://kioskolcd.dev)';
const root = new URL('../src/fixtures/', import.meta.url);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function save(dir: string, file: string, url: string): Promise<void> {
  const res = await fetch(url, { headers: { 'user-agent': UA, accept: 'application/json' } });
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  const body = await res.json();
  mkdirSync(new URL(`${dir}/`, root), { recursive: true });
  writeFileSync(new URL(`${dir}/${file}`, root), `${JSON.stringify(body, null, 1)}\n`);
  console.log(`${dir}/${file}  ← ${url}`);
  await sleep(1000);
}

const day = (d: Date) => d.toISOString().slice(0, 10);
const monthAgo = day(new Date(Date.now() - 31 * 86_400_000));

await save('frankfurter', 'latest-eur.json', 'https://api.frankfurter.dev/v1/latest?base=EUR');
await save('frankfurter', 'series-eur.json', `https://api.frankfurter.dev/v1/${monthAgo}..?base=EUR`);
await save('coingecko', 'simple-price.json', 'https://api.coingecko.com/api/v3/simple/price?ids=bitcoin,ethereum,solana&vs_currencies=eur,usd&include_24hr_change=true&include_last_updated_at=true');
await save('coingecko', 'chart-bitcoin-eur-1d.json', 'https://api.coingecko.com/api/v3/coins/bitcoin/market_chart?vs_currency=eur&days=1');
for (const [file, symbol] of [
  ['chart-gspc.json', '^GSPC'],
  ['chart-aapl.json', 'AAPL'],
  ['chart-san-mc.json', 'SAN.MC'],
  ['chart-ibex.json', '^IBEX'],
] as const) {
  await save('yahoo', file, `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?range=1d&interval=5m`);
}
