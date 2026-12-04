/**
 * `finance/markets`: the user's watchlist and who answers for each line.
 * Currencies come from the ECB and coins from CoinGecko, both with no key;
 * stocks and indices from the provider the user picks (Twelve Data or
 * Finnhub with a free key of theirs, or Yahoo knowing its caveats). Each
 * provider keeps its own pace inside (providers/*), so the source can be
 * read every minute and only what is due is asked for.
 */
import * as sdk from '@kiosko/sdk';
import { createHttp, defineSource, t, type HttpClient } from '@kiosko/sdk';
import { demoData } from './demo.ts';
import { L } from './i18n.ts';
import type { Answer, Env, Item } from './providers/common.ts';
import { coinCurrency, coingeckoQuotes } from './providers/coingecko.ts';
import { ecbQuotes } from './providers/ecb.ts';
import { finnhubQuotes } from './providers/finnhub.ts';
import { twelveQuotes } from './providers/twelvedata.ts';
import { yahooQuotes } from './providers/yahoo.ts';
import { defaultName, kindOf, providerFor, readWatchlist } from './symbols.ts';
import type { FinanceData, RisesIn, StocksProvider } from './types.ts';
import { VERSION } from './version.ts';

export const SOURCE = 'finance/markets';
const can = (c: string) => !!(sdk as { hasCapability?: (c: string) => boolean }).hasCapability?.(c);

const watchItem = t.object({
  symbol: t.string({
    label: L('Symbol', 'Símbolo', 'Symbol', '代码', '代號'),
    placeholder: 'AAPL · ^GSPC · SAN.MC · EUR/USD · BTC',
    help: L(
      'A stock or index as your stocks provider writes it (AAPL, ^GSPC, SAN.MC), a currency pair (EUR/USD) or a coin (BTC, or its CoinGecko id).',
      'Una acción o un índice como lo escribe tu proveedor de bolsa (AAPL, ^GSPC, SAN.MC), un par de divisas (EUR/USD) o una cripto (BTC, o su id de CoinGecko).',
      'Eine Aktie oder ein Index, wie dein Börsenanbieter sie schreibt (AAPL, ^GSPC, SAN.MC), ein Währungspaar (EUR/USD) oder eine Kryptowährung (BTC oder ihre CoinGecko-ID).',
      '股票或指数按你的股票数据源的写法填写（AAPL、^GSPC、SAN.MC），货币对写成 EUR/USD，加密货币写 BTC 或其 CoinGecko ID。',
      '股票或指數按你的股票資料來源的寫法填寫（AAPL、^GSPC、SAN.MC），貨幣對寫成 EUR/USD，加密貨幣寫 BTC 或其 CoinGecko ID。',
    ),
  }),
  name: t.string({ label: L('Name', 'Nombre', 'Name', '名称', '名稱'), help: L('Empty: the provider’s.', 'Vacío: el del proveedor.', 'Leer: der des Anbieters.', '留空：使用数据源提供的名称。', '留空：使用資料來源提供的名稱。') }),
  kind: t.enum(['auto', 'stock', 'index', 'currency', 'crypto'] as const, {
    default: 'auto',
    label: L('What it is', 'Qué es', 'Was es ist', '类型', '類型'),
    labels: {
      auto: L('By how it’s written', 'Según cómo se escribe', 'Nach Schreibweise', '按写法判断', '依寫法判斷'),
      stock: L('Stock', 'Acción', 'Aktie', '股票', '股票'),
      index: L('Index', 'Índice', 'Index', '指数', '指數'),
      currency: L('Currency pair', 'Par de divisas', 'Währungspaar', '货币对', '貨幣對'),
      crypto: L('Coin', 'Cripto', 'Kryptowährung', '加密货币', '加密貨幣'),
    },
  }),
  priceAbove: t.number({ default: 0, min: 0, label: L('Tell me above', 'Avisar por encima de', 'Melden über', '高于时提醒', '高於時提醒'), help: L('A price that takes the tile when crossed. 0 = off.', 'Un precio que, al cruzarse, se queda la tesela. 0 = desactivado.', 'Ein Preis, bei dessen Überschreiten das Widget die Kachel behält. 0 = aus.', '突破该价格时占用方块。0 = 关闭。', '突破該價格時占用方塊。0 = 關閉。') }),
  priceBelow: t.number({ default: 0, min: 0, label: L('Tell me below', 'Avisar por debajo de', 'Melden unter', '低于时提醒', '低於時提醒'), help: L('0 = off.', '0 = desactivado.', '0 = aus.', '0 = 关闭。', '0 = 關閉。') }),
  moveWarn: t.integer({ default: 0, min: 0, max: 100, unit: '%', label: L('Day’s move: amber from', 'Movimiento del día: ámbar desde', 'Tagesbewegung: bernsteinfarben ab', '当日涨跌：琥珀色起点', '當日漲跌：琥珀色起點'), help: L('Up or down. 0 = off.', 'Al alza o a la baja. 0 = desactivado.', 'Nach oben oder unten. 0 = aus.', '涨或跌均计。0 = 关闭。', '漲或跌均計。0 = 關閉。') }),
  moveAlert: t.integer({ default: 0, min: 0, max: 100, unit: '%', label: L('Day’s move: red from', 'Movimiento del día: rojo desde', 'Tagesbewegung: rot ab', '当日涨跌：红色起点', '當日漲跌：紅色起點'), help: L('Takes the tile. 0 = off.', 'Se queda la tesela. 0 = desactivado.', 'Behält die Kachel. 0 = aus.', '占用方块。0 = 关闭。', '占用方塊。0 = 關閉。') }),
});

export const marketsOptions = t.object({
  symbols: t.list(watchItem, {
    max: 40,
    default: [
      { symbol: 'EUR/USD', name: '', kind: 'auto', priceAbove: 0, priceBelow: 0, moveWarn: 0, moveAlert: 0 },
      { symbol: 'BTC', name: '', kind: 'auto', priceAbove: 0, priceBelow: 0, moveWarn: 0, moveAlert: 0 },
      { symbol: 'ETH', name: '', kind: 'auto', priceAbove: 0, priceBelow: 0, moveWarn: 0, moveAlert: 0 },
    ],
    label: L('Your watchlist', 'Tus valores', 'Deine Watchlist', '自选列表', '自選清單'),
  }),
  stocks: t.enum(['none', 'twelvedata', 'finnhub', 'yahoo'] as const, {
    default: 'none',
    label: L('Stocks and indices from', 'Acciones e índices de', 'Aktien und Indizes von', '股票和指数数据源', '股票和指數資料來源'),
    labels: {
      none: L('None yet (currencies and coins need none)', 'Ninguno aún (divisas y cripto no lo necesitan)', 'Noch keiner (Währungen und Krypto brauchen keinen)', '暂不使用（货币和加密货币不需要）', '暫不使用（貨幣和加密貨幣不需要）'),
      twelvedata: L('Twelve Data (free key)', 'Twelve Data (clave gratuita)', 'Twelve Data (kostenloser Schlüssel)', 'Twelve Data（免费密钥）', 'Twelve Data（免費金鑰）'),
      finnhub: L('Finnhub (free key, US stocks)', 'Finnhub (clave gratuita, bolsa de EE. UU.)', 'Finnhub (kostenloser Schlüssel, US-Aktien)', 'Finnhub（免费密钥，美股）', 'Finnhub（免費金鑰，美股）'),
      yahoo: L('Yahoo Finance (unofficial, no key)', 'Yahoo Finance (no oficial, sin clave)', 'Yahoo Finance (inoffiziell, ohne Schlüssel)', 'Yahoo Finance（非官方，无需密钥）', 'Yahoo Finance（非官方，無需金鑰）'),
    },
    help: L(
      'Yahoo needs no key but its API is not official: it may stop working without notice, its terms don’t allow this use, and many markets come 15–20 minutes late. Use it only for yourself, knowing that.',
      'Yahoo no necesita clave pero su API no es oficial: puede dejar de funcionar sin aviso, sus términos no permiten este uso y muchos mercados llegan con 15–20 minutos de retraso. Úsalo solo para ti, sabiéndolo.',
      'Yahoo braucht keinen Schlüssel, aber seine API ist nicht offiziell: Sie kann ohne Vorwarnung aufhören zu funktionieren, die Nutzungsbedingungen erlauben diese Nutzung nicht, und viele Märkte kommen 15–20 Minuten verzögert. Nur für dich selbst und in diesem Wissen nutzen.',
      'Yahoo 不需要密钥，但其 API 并非官方：可能随时失效，其条款不允许这种用法，许多市场的数据延迟 15–20 分钟。仅供自用，并知悉上述情况。',
      'Yahoo 不需要金鑰，但其 API 並非官方：可能隨時失效，其條款不允許這種用法，許多市場的資料延遲 15–20 分鐘。僅供自用，並知悉上述情況。',
    ),
  }),
  twelveDataKey: t.string({ secret: true, label: L('Twelve Data key', 'Clave de Twelve Data', 'Twelve-Data-Schlüssel', 'Twelve Data 密钥', 'Twelve Data 金鑰'), help: L('Free at twelvedata.com: 800 credits a day.', 'Gratis en twelvedata.com: 800 créditos al día.', 'Kostenlos auf twelvedata.com: 800 Credits pro Tag.', '在 twelvedata.com 免费获取：每天 800 点。', '在 twelvedata.com 免費取得：每天 800 點。') }),
  finnhubKey: t.string({ secret: true, label: L('Finnhub key', 'Clave de Finnhub', 'Finnhub-Schlüssel', 'Finnhub 密钥', 'Finnhub 金鑰'), help: L('Free at finnhub.io: 60 calls a minute.', 'Gratis en finnhub.io: 60 llamadas por minuto.', 'Kostenlos auf finnhub.io: 60 Aufrufe pro Minute.', '在 finnhub.io 免费获取：每分钟 60 次。', '在 finnhub.io 免費取得：每分鐘 60 次。') }),
  coinsIn: t.enum(['auto', 'usd', 'eur', 'gbp', 'jpy', 'cny', 'twd', 'hkd', 'chf'] as const, {
    default: 'auto',
    label: L('Coins priced in', 'Cripto en', 'Krypto in', '加密货币计价', '加密貨幣計價'),
    labels: { auto: L('By your language', 'Según tu idioma', 'Nach deiner Sprache', '按你的语言', '依你的語言'), usd: 'USD', eur: 'EUR', gbp: 'GBP', jpy: 'JPY', cny: 'CNY', twd: 'TWD', hkd: 'HKD', chf: 'CHF' },
  }),
  risesIn: t.enum(['auto', 'green', 'red'] as const, {
    default: 'auto',
    label: L('Rises in', 'Las subidas, en', 'Anstiege in', '上涨颜色', '上漲顏色'),
    labels: {
      auto: L('As in Kiosko’s settings (by language before Kiosko 0.2.24)', 'Como en los ajustes de Kiosko (por idioma antes de Kiosko 0.2.24)', 'Wie in Kioskos Einstellungen (vor Kiosko 0.2.24 nach Sprache)', '与 Kiosko 设置相同（Kiosko 0.2.24 之前按语言）', '與 Kiosko 設定相同（Kiosko 0.2.24 之前依語言）'),
      green: L('Green, falls in red', 'Verde, las bajadas en rojo', 'Grün, Rückgänge in Rot', '绿色（下跌为红色）', '綠色（下跌為紅色）'),
      red: L('Red, falls in green', 'Rojo, las bajadas en verde', 'Rot, Rückgänge in Grün', '红色（下跌为绿色）', '紅色（下跌為綠色）'),
    },
  }),
});

type Opts = { symbols: unknown[]; stocks: StocksProvider; twelveDataKey: string; finnhubKey: string; coinsIn: string; risesIn: RisesIn };

let shared: HttpClient | null = null;
/** One client for every profile: the providers' limits are per machine, not per watchlist. */
const http = () => (shared ??= createHttp({ agent: `kiosko-plugin-finance/${VERSION}` }));

/** The source's read, with what it reads from injected (the tests give it a recorded HTTP). */
export async function readMarkets(o: Opts, env: Env & { locale: string }): Promise<FinanceData> {
  const watch = readWatchlist(o.symbols);
  const groups = new Map<string, Item[]>();
  const data: FinanceData = { quotes: [], watch, problems: [], risesIn: o.risesIn, stocks: o.stocks, at: env.now };
  for (const w of watch) {
    const kind = kindOf(w);
    const provider = providerFor(kind, o.stocks);
    if (!provider) {
      data.problems.push({ key: w.symbol, code: 'no-provider' });
      continue;
    }
    groups.set(provider, [...(groups.get(provider) ?? []), { ...w, kind }]);
  }
  const answers: (Answer & { rates?: FinanceData['rates'] })[] = await Promise.all([
    // The rates are read even with no pair in the list: a portfolio converts with them.
    ecbQuotes(groups.get('ecb') ?? [], env),
    groups.has('coingecko') ? coingeckoQuotes(groups.get('coingecko')!, coinCurrency(o.coinsIn, env.locale), env) : none(),
    groups.has('yahoo') ? yahooQuotes(groups.get('yahoo')!, env) : none(),
    groups.has('twelvedata') ? twelveQuotes(groups.get('twelvedata')!, o.twelveDataKey.trim(), env) : none(),
    groups.has('finnhub') ? finnhubQuotes(groups.get('finnhub')!, o.finnhubKey.trim(), env) : none(),
  ]);
  for (const a of answers) {
    data.quotes.push(...a.quotes);
    data.problems.push(...a.problems);
    if (a.rates) data.rates = a.rates;
  }
  // In the watchlist's order.
  const order = new Map(watch.map((w, i) => [w.symbol, i]));
  data.quotes.sort((a, b) => order.get(a.key)! - order.get(b.key)!);
  return data;
}
const none = async (): Promise<Answer> => ({ quotes: [], problems: [] });

export const markets = defineSource({
  id: 'markets',
  name: L('Markets', 'Mercados', 'Märkte', '行情', '行情'),
  description: L(
    'Your watchlist: stocks and indices from the provider you pick, currencies from the European Central Bank and coins from CoinGecko, these two with no key.',
    'Tus valores: acciones e índices del proveedor que elijas, divisas del Banco Central Europeo y cripto de CoinGecko, estas dos sin clave.',
    'Deine Watchlist: Aktien und Indizes vom Anbieter deiner Wahl, Währungen von der Europäischen Zentralbank und Krypto von CoinGecko, diese beiden ohne Schlüssel.',
    '你的自选列表：股票和指数来自你选择的数据源，货币来自欧洲央行，加密货币来自 CoinGecko，后两者无需密钥。',
    '你的自選清單：股票和指數來自你選擇的資料來源，貨幣來自歐洲央行，加密貨幣來自 CoinGecko，後兩者無需金鑰。',
  ),
  options: marketsOptions,
  profiles: can('profiles'),
  intervalMs: 60_000,
  minIntervalMs: 30_000,
  timeoutMs: 45_000,
  choices: {
    symbols: (data: FinanceData) => (data?.watch ?? []).map((w) => ({ value: w.symbol, label: w.name || data.quotes.find((q) => q.key === w.symbol)?.name || defaultName(w.symbol, kindOf(w)) })),
  },
  read: (ctx) => readMarkets(ctx.options as Opts, { http: http(), now: Date.now(), signal: ctx.signal, locale: ctx.locale }),
  demo: ({ now }) => demoData(now ?? Date.now()),
});
