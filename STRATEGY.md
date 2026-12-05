# Strategy — Gated Trend Rider with a Drawdown Brake

## What the score rewards

The score is `final BTC × (1 − worst drawdown)`, read off the equity curve marked at each
step's closes. Two consequences drive everything below:

- A deep dip costs twice: it cuts the equity the account can compound from, and it cuts the
  multiplier applied to whatever BTC is left at the end.
- Fees are 0.3% of every trade's size, and every trade must be at least 20% of total
  holdings, so churn is expensive: the house momentum baseline (buy every up candle, sell
  every down candle) makes hundreds of trades and finishes far below its starting BTC.

## The rules the bot follows

1. **Earn the right to enter.** An asset (ETH, SOL or RAY, each quoted in BTC) is bought
   only when its latest close is above its own close 16 candles earlier — 4 hours of
   evidence that the asset is gaining on BTC, not just bouncing. Each asset is entered at
   most once per window.
2. **Size like the ledger does.** Sizes are percents of total holdings: ETH 40%, SOL 30%,
   RAY 30%. A buy is capped so its spend never exceeds 99% of the BTC actually available
   (balance minus the spends of buys still waiting to fill), so a buy cannot be rejected
   for insufficient funds after prices move.
3. **Ride, don't fiddle.** Once in, a position is left alone — no trailing stop, no profit
   taking. In backtests on the practice window, per-asset exits repeatedly sold dips that
   recovered and cost more in fees and missed upside than they saved.
4. **One account-level brake.** The bot keeps an exact replica of the ledger (BTC balance,
   positions, pending orders, latest closes — all BigInt pBTC, the replay's own
   arithmetic), so it knows its true equity at every line. If that equity falls more than
   2.5% below the best step-close equity seen so far while anything is held, the brake
   fires once and permanently: every position is sold (100%) at the next open and the bot
   never trades again. A trend that fails early therefore costs roughly the brake distance
   plus one step of slippage, instead of an open-ended ride down.

## Why this shape

On the practice window (1–4 Dec 2026, an uptrend for all three assets against BTC) the bot
scores **1.0617** (final 1.0856 BTC, worst drawdown 2.21%, 3 trades), against 1.0552 for
buy-and-hold of all three assets and 0.6209 for the house momentum baseline. On synthetic
inverted and time-reversed copies of the same window (falling markets), buy-and-hold falls
to 0.90–0.92 and momentum-style trading far lower, while this bot's brake holds it at
0.934–0.945: it gives up a little of the best case to protect the bad cases, which is the
trade the scoring formula pays for.

The bot is fully deterministic — integer arithmetic only, no randomness, no clock, no
network — so its two grading runs answer identically, line for line.
