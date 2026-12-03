/**
 * Finance: stocks, indices, currencies and coins on the panel. One source,
 * the user's watchlist, with a provider for each kind: the ECB's reference
 * rates for currencies and CoinGecko for coins, both with no key, and for
 * stocks and indices Twelve Data or Finnhub with a free key of the user's,
 * or Yahoo knowing its caveats. Rises and falls in their own colours, green
 * or red by the user's custom, always with an arrow. The figures in the
 * gallery and the demo are invented.
 */
import { definePlugin } from '@kiosko/sdk';
import { L, LANGUAGES } from './i18n.ts';
import { list } from './list.ts';
import { portfolio } from './portfolio.ts';
import { quote } from './quote.ts';
import { markets } from './source.ts';
import { status } from './status.ts';
import { ticker } from './ticker.ts';
import { VERSION } from './version.ts';

export { list } from './list.ts';
export { portfolio } from './portfolio.ts';
export { quote } from './quote.ts';
export { markets } from './source.ts';
export { status } from './status.ts';
export { ticker } from './ticker.ts';

export default definePlugin({
  id: 'finance',
  name: L('Markets', 'Mercados', 'Märkte', '行情', '行情'),
  version: VERSION,
  description: L(
    'Stocks, indices, currencies and coins on your panel: one big with the day’s curve, a list, a ticker for long bars, which exchanges are open, and your portfolio’s value kept only on this machine. Currencies from the ECB and coins from CoinGecko with no key; stocks and indices from Twelve Data or Finnhub with a free key, or Yahoo. Rises in green or in red, as is the custom where you are.',
    'Acciones, índices, divisas y cripto en tu panel: una en grande con la curva del día, una lista, una cinta para los paneles alargados, qué bolsas están abiertas y lo que vale tu cartera, que solo se guarda en este equipo. Divisas del BCE y cripto de CoinGecko sin clave; acciones e índices de Twelve Data o Finnhub con clave gratuita, o de Yahoo. Las subidas en verde o en rojo, según la costumbre de donde estés.',
    'Aktien, Indizes, Währungen und Kryptowährungen auf deinem Panel: eine groß mit Tagesverlauf, eine Liste, ein Laufband für lange Leisten, welche Börsen offen sind und der Wert deines Depots, nur auf diesem Rechner gespeichert. Währungen von der EZB und Krypto von CoinGecko ohne Schlüssel; Aktien und Indizes von Twelve Data oder Finnhub mit kostenlosem Schlüssel, oder von Yahoo. Anstiege in Grün oder Rot, wie es bei dir üblich ist.',
    '在你的屏幕上看股票、指数、货币和加密货币：大字显示一项并附当日走势、行情列表、适合长条屏的行情带、哪些交易所正在交易，以及只保存在本机的持仓市值。货币来自欧洲央行、加密货币来自 CoinGecko，均无需密钥；股票和指数来自 Twelve Data 或 Finnhub（免费密钥）或 Yahoo。涨跌颜色按你所在地的习惯，红涨或绿涨。',
    '在你的螢幕上看股票、指數、貨幣和加密貨幣：大字顯示一項並附當日走勢、行情列表、適合長條面板的行情帶、哪些交易所正在交易，以及只儲存在本機的持倉市值。貨幣來自歐洲央行、加密貨幣來自 CoinGecko，均無需金鑰；股票和指數來自 Twelve Data 或 Finnhub（免費金鑰）或 Yahoo。漲跌顏色依你所在地的習慣，紅漲或綠漲。',
  ),
  author: 'Loksly',
  license: 'MIT',
  homepage: 'https://github.com/kiosko-lcd/kiosko-plugin-finance#readme',
  repository: 'https://github.com/kiosko-lcd/kiosko-plugin-finance',
  icon: 'trending-up',
  sdk: '^0.2.0',
  platforms: ['linux', 'darwin', 'win32'],
  languages: LANGUAGES,
  permissions: { network: ['api.frankfurter.dev', 'api.coingecko.com', 'api.twelvedata.com', 'finnhub.io', 'query1.finance.yahoo.com'] },
  resources: { memoryMb: 25, cpu: 'low' },
  widgets: [quote, list, ticker, status, portfolio],
  sources: [markets],
  templates: [
    {
      id: 'markets',
      name: L('Markets', 'Mercados', 'Märkte', '行情', '行情'),
      icon: 'trending-up',
      wide: [
        { x: 0, y: 0, w: 0.34, h: 1, widgets: ['quote'] },
        { x: 0.34, y: 0, w: 0.4, h: 1, widgets: ['list'] },
        { x: 0.74, y: 0, w: 0.26, h: 1, widgets: ['status'] },
      ],
      square: [
        { x: 0, y: 0, w: 1, h: 0.45, widgets: ['quote'] },
        { x: 0, y: 0.45, w: 1, h: 0.55, widgets: ['list'] },
      ],
    },
  ],
});
