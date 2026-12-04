# kiosko-plugin-finance

Stocks, indices, currencies and coins on your panel: one big with the day's curve, a list, a ticker for long bars, which exchanges are open, and your portfolio's value kept only on this machine. Currencies from the European Central Bank and coins from CoinGecko with no key; stocks and indices from Twelve Data or Finnhub with a free key of yours, or Yahoo knowing its caveats. Rises in green or in red, as is the custom where you are, always with an arrow.

A plugin for [Kiosko](https://github.com/kiosko-lcd/kiosko), the widget mosaic for small USB LCD panels.

![Quote](docs/quote-bar.png)

![Ticker](docs/ticker.png)

**The figures in every picture here, in Kiosko's gallery and in its web demo are invented**, not quotes: market data is licensed, and a picture of a panel must not pass for a price.

## Install

In Kiosko, **Plugins → Install from npm** → `kiosko-plugin-finance`, then restart Kiosko. Or from a terminal:

```sh
npm install --prefix ~/.config/kiosko/plugins kiosko-plugin-finance
```

(macOS: `~/Library/Application Support/Kiosko/plugins`, Windows: `%APPDATA%\Kiosko\plugins`.)

## Requirements

- **Currencies and coins: nothing.** The ECB's rates (through [Frankfurter](https://frankfurter.dev)) and [CoinGecko](https://www.coingecko.com)'s public API need no key. The watchlist starts with EUR/USD, Bitcoin and Ethereum.
- **Stocks and indices: a provider**, chosen in Settings → Data sources → Markets:
  - **Twelve Data**: a free key at [twelvedata.com](https://twelvedata.com) (800 credits a day). Which exchanges the free plan covers, and how late, is in their coverage pages.
  - **Finnhub**: a free key at [finnhub.io](https://finnhub.io) (60 calls a minute). The free plan has quotes of **US stocks** only, and no intraday candles: the day's curve is drawn from the quotes Kiosko itself saw since the market opened.
  - **Yahoo Finance**: no key, most of the world's exchanges, the day's curve. But **it is not an official API**: Yahoo can change it or turn it off without notice, its terms don't allow this use, and many markets come 15 to 20 minutes late. Kiosko only asks it when you pick it.

## What it does on your machine

- **Internet**: `api.frankfurter.dev` and `api.coingecko.com` for the watchlist's currencies and coins; `api.twelvedata.com`, `finnhub.io` or `query1.finance.yahoo.com`, only the one you pick for stocks.
- Only symbols are sent. **Your positions never leave this machine**: they are options of the portfolio widget, kept in your config, and added up here.
- No programs run, no files read but its own.

## Widgets

### Quote — `finance/quote`

One stock, index, currency pair or coin, big: its price, the day's change with an arrow, the change in its units, the day's curve with yesterday's close dotted across it, and below, whether its market is open, when the price is from and who says so. The curve goes beside the figures on a wide tile, under them on a square or tall one; on a thin strip, all on one line. A price level crossed, or a day's move past your thresholds, frames it in amber or red, says which, and keeps the tile. With its market closed it rests (*sleep when idle*); a coin never does.

![Quote](docs/quote.png) ![A threshold crossed](docs/quote-alert.png)

![Square](docs/quote-square.png) ![Small](docs/quote-small.png) ![Rises in red, in Chinese](docs/quote-zh.png)

| Option | | Default |
|---|---|---|
| `symbol` | One of your watchlist; empty: the first | |
| `showCurve` | The day's curve (a coin's last 24 hours, a rate's last month) | `true` |

### Quotes — `finance/list`

Several of your watchlist, a row each: name, a small curve, price and the day's change; or two lines each, with the change in its units, where rows are tall. Names give way when room is short; **a figure is never cut**: the curve goes first, then the price takes a shorter form, then the price goes whole, and the change stays. The ones past a threshold get a mark; one that needs you keeps the tile. Lists that don't fit end in "+N more".

![Quotes](docs/list.png) ![On a long bar](docs/list-bar.png) ![Small](docs/list-small.png)

| Option | | Default |
|---|---|---|
| `rows`, `layout` | As every Kiosko list: how many rows (0: as many as fit), one line or two | `0`, `auto` |
| `symbols` | Which of the watchlist (`AAPL, ^*, !BTC`…); empty: all | |
| `sort` | `watchlist` order, or the biggest `moves` first | `watchlist` |
| `showCurve` | Small curves | `true` |

### Ticker — `finance/ticker`

The watchlist as a strip for long bar panels: name, price and the day's change, one after another, as many as fit; when they don't all fit, they take turns a page at a time, every screen on the same page at the same moment (the page comes from the clock).

![Ticker](docs/ticker.png)

| Option | | Default |
|---|---|---|
| `symbols` | Which of the watchlist; empty: all | |
| `pageMs` | How long each page stays | 8 s |

### Markets open — `finance/status`

Which exchanges are open now and until when, in their lunch break, before the bell or after it, or closed and when they open next, **in your own time**: "closes in 48 min", "opens Fri 01:00". Worked out on this machine from each exchange's hours and holidays: no network.

![Markets open](docs/status.png)

| Exchange | Hours (local) | Holidays |
|---|---|---|
| NYSE · Nasdaq (New York) | 09:30–16:00, pre-market from 04:00, after hours to 20:00 | the NYSE's ten, with its weekend rules and its 13:00 early closes |
| LSE (London) | 08:00–16:30 | England's bank holidays and their substitute days; 12:30 on 24 and 31 December |
| Xetra (Frankfurt) | 09:00–17:30 | 1 Jan, Good Friday, Easter Monday, 1 May, 24–26 and 31 Dec |
| Euronext (Paris, Amsterdam) | 09:00–17:30 | 1 Jan, Good Friday, Easter Monday, 1 May, 25–26 Dec; 14:05 on 24 and 31 Dec |
| BME (Madrid) | 09:00–17:30 | as Euronext; 14:00 on 24 and 31 Dec |
| TSE (Tokyo) | 09:00–11:30, 12:30–15:30 | 31 Dec to 3 Jan only* |
| HKEX (Hong Kong) | 09:30–12:00, 13:00–16:00 | none* |
| SSE · SZSE (Shanghai, Shenzhen) | 09:30–11:30, 13:00–15:00 | none* |
| TWSE (Taipei) | 09:00–13:30 | none* |

\* Their public holidays are set by their governments each year, some by the lunar calendar: they are not in here, and the widget marks those exchanges with an asterisk and says so under the list.

| Option | | Default |
|---|---|---|
| `rows` | How many rows (0: as many as fit) | `0` |
| `exchanges` | Which; empty: the ones of your part of the world (by your language) | |

### Portfolio — `finance/portfolio`

What your positions are worth in one currency, how they moved today and since you bought them, and the biggest positions with their weight and today's change. Other currencies are converted with the ECB's reference rates; a position that can't be (the ECB has no Taiwan dollar, for one) is left out of the total, and the widget says how many were. With `showAmounts` off it shows percentages only, for a panel others can see.

![Portfolio](docs/portfolio.png)

| Option | | Default |
|---|---|---|
| `positions` | Symbol (of your watchlist), how many, and the price each was bought at (0: no gain shown). Kept in your config on this machine; never sent anywhere | |
| `currency` | What to add up in; `auto`: your language's, or US dollars if the ECB can't convert to it | `auto` |
| `showAmounts` | Amounts, or percentages only | `true` |

## Data source

### Markets — `finance/markets`

Your watchlist (up to 40 lines), and who answers for each line: currencies from the ECB, coins from CoinGecko, stocks and indices from the provider you pick. Read every minute; each provider keeps its own pace inside, so only what is due is asked for. With **profiles** (Settings → Data sources → *Add profile*) you can keep two watchlists, and each widget picks one; two profiles with the same symbols share the answers.

| Option | | |
|---|---|---|
| `symbols` | The watchlist: `symbol` (a stock or index as your stocks provider writes it, `AAPL`, `^GSPC`, `SAN.MC`; a pair, `EUR/USD`; a coin, `BTC` or its CoinGecko id), `name` (empty: the provider's), `kind` (`auto` by how it's written, or say it), and the thresholds below | EUR/USD, BTC, ETH |
| `priceAbove`, `priceBelow` | A price that, crossed, frames the symbol in amber and keeps its tile; 0: off | `0` |
| `moveWarn`, `moveAlert` | The day's move, up or down, that paints amber, and red and keeps the tile (%); 0: off | `0` |
| `stocks` | `none`, `twelvedata`, `finnhub` or `yahoo` | `none` |
| `twelveDataKey`, `finnhubKey` | Your free keys | secret |
| `coinsIn` | The currency coins are priced in; `auto`: your language's | `auto` |
| `risesIn` | `auto` (as in Kiosko's *Settings → Rises in*; before Kiosko 0.2.24, red in Chinese, Japanese and Korean, green elsewhere), `green` or `red` | `auto` |

| Provider | For | How often | Late? |
|---|---|---|---|
| ECB, through Frankfurter | currency pairs of the ECB's 30 currencies and the euro | the day's rates every 2 h (they change once a day), the month every 6 h | reference rates, set around 16:00 Central European Time on working days |
| CoinGecko | coins | prices every minute (one request for all), each coin's 24 h curve every 10 minutes, one per read | a minute or two |
| Twelve Data | stocks, indices | each symbol every 2.4 minutes at best, slower the more symbols (never past 800 credits a day nor 8 a minute), every hour with its market closed; the day's curve every 30 minutes while open | by plan and exchange |
| Finnhub | US stocks | each symbol every minute while open, every 15 when not | the free plan's US quotes are close to real time |
| Yahoo | stocks, indices | each symbol every 2 minutes while open, every 15 when not, 4 per read at most | often 15–20 minutes |

Every quote says when it is from, and one whose price was already more than 3 minutes old when it arrived, with its market open, says **delayed** (Yahoo's 15-minute markets, for one). A provider that asks to wait (a rate limit) is left alone until it said, and the last good prices stay on screen meanwhile. Keys travel only to their provider and are taken out of anything logged.

## Colours

Rises and falls have colours of their own, apart from Kiosko's status colours: in China, Taiwan, Japan and Korea a rise is red and a fall green, the other way round from most of the world, while red still means danger for an error or an alert everywhere. So the plugin never paints a change with `ok` or `alert`. On Kiosko 0.2.24 and later it paints with the theme's own rise and fall colours, already the right way round for Kiosko's *Rises in* setting (`risesIn` here overrides it for this source); before, it has a green and a red of its own, matched to the theme's lightness, and picks which is a rise by `risesIn`. It always draws an arrow beside the number (for anyone who doesn't tell red from green, and for one-ink themes, where both are the ink). Amber and red frames still mean *a threshold of yours was crossed*.

## Tried for real, and what wasn't

- **ECB (Frankfurter), CoinGecko and Yahoo**: their real answers, recorded on 2 December 2026 with `scripts/capture-fixtures.ts` (about ten requests), are what the tests read. **Stooq**, which the plan had as the keyless source for stocks, was dropped: its CSV quotes now answer 404 and its downloads sit behind a browser check.
- **Twelve Data and Finnhub: not tried against the real services** (no key was used). Their tests read answers written by hand in the shape of their documentation's examples, with invented figures; `src/fixtures/README.md` says which are which.
- The exchanges' calendars are tested against the NYSE's and England's published holidays for 2026–2028, summer-time changes and early closes.

## Development

```sh
npm test                                          # node --test, with the recorded answers
npm run check                                     # tsc
npm run build                                     # dist/index.js
node scripts/capture-fixtures.ts                  # record the keyless providers' answers again
node --conditions=source scripts/screenshots.ts   # docs/*.png, from the sample data
```

## License

MIT. The market data shown is its providers', under their terms: for your own panel, not to be passed on.
