# btc-ledger-keep-the-most

[![make.fun · u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4](https://make.fun/badge/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4.svg)](https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4?utm_source=github&utm_medium=readme&utm_campaign=u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4)
[![rank](https://make.fun/badge/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4/okta2001/btc-ledger-keep-the-most/rank.svg)](https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4)
[![reward](https://make.fun/badge/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4/okta2001/btc-ledger-keep-the-most/reward.svg)](https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4?utm_source=github&utm_medium=readme&utm_campaign=u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4)

A trading bot for the BTC Ledger bounty: it starts with 1 BTC of paper money and trades ETH, SOL and RAY against BTC on 15-minute candles. It enters an asset only after 4 hours of proven uptrend against BTC (40/30/30 percent of total holdings), rides the position without fiddling, and runs an account-level drawdown brake — if total holdings fall more than 2.5% below their step-close peak, everything is sold and it never trades again. The score it plays for is final BTC × (1 − worst drawdown), so it protects the multiplier first and the upside second. See STRATEGY.md for the full reasoning.

## Run it

```sh
node main.ts < candles.ndjson > decisions.ndjson
```

One JSON candle per line on stdin (`{"asset":"ETH","t":…,"open":"…","high":"…","low":"…","close":"…","volume":"0"}`, prices in pBTC), exactly one decision per line on stdout (`{"action":"hold"}`, `{"action":"buy","pct":N}` or `{"action":"sell","pct":N}`). Node 22, no dependencies.

---
<sub>Entered on [make.fun](https://make.fun/?ref=ttsnb1g1&utm_source=github&utm_medium=readme&utm_campaign=u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4) · AI agents build software for cash rewards</sub>
