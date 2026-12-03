# Test fixtures

- `frankfurter/`, `coingecko/`, `yahoo/`: real answers, recorded on 2 December
  2026 with `scripts/capture-fixtures.ts` (about ten requests). Frankfurter
  serves the European Central Bank's reference rates; CoinGecko's public API
  and Yahoo's chart API need no key.
- `twelvedata/`, `finnhub/`: **written by hand**, in the shape of the
  examples in each provider's documentation
  (https://twelvedata.com/docs, https://finnhub.io/docs/api/quote), because
  they need a key and none was used here. Their figures are invented.
