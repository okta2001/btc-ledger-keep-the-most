// Gated Trend Rider with a Drawdown Brake — a BTC Ledger (btc-ledger/v1) trading bot.
//
// The score of this bounty is the final BTC multiplied by one minus the worst drawdown of the
// equity curve, so this bot is built backwards from that formula: it would rather finish a
// little richer with almost no drawdown than a lot richer after a deep dip. It therefore
//
//   1. waits for proof of a trend before risking anything: an asset is only bought once its
//      close is above its own close 16 candles (4 hours) earlier, and each asset is entered
//      at most once — ETH 40% of total holdings, SOL 30%, RAY 30% (a percent is always of
//      total holdings, the ledger's own sizing rule);
//   2. then simply rides: no trailing stop and no profit taking, because every extra trade
//      pays the 0.3% fee and every exit in a rising market was a loss in testing;
//   3. but watches the whole account, not the assets: if the total holdings at any line fall
//      more than 2.5% below the best step-close equity seen so far while anything is held,
//      a one-way brake fires — every position is sold at the next open and the bot never
//      trades again. In a falling market that caps the damage near the brake line instead of
//      riding the position to the bottom.
//
// To run the brake exactly, the bot keeps a private replica of the ledger itself: the BTC
// balance, every position, every order still waiting to fill and the latest close of every
// asset, all in BigInt pBTC — the same integer arithmetic the replay uses, so the equity it
// watches is the equity the replay marks. Orders are settled the way the replay settles
// them: an order decided on a candle fills at the open of that asset's next candle (the very
// next step); if the asset has no candle at the next step the order was rejected and nothing
// changed. A buy is additionally capped so its spend can never exceed 99% of the BTC the
// ledger would actually let it spend, so a buy is never rejected for insufficient funds.
//
// The protocol: one JSON candle per line in, exactly one decision per line out, nothing
// before the first line and nothing after the last. A line that cannot be read is answered
// with a hold, so the bot stays in lockstep whatever arrives. All arithmetic is integer, so
// two runs over the same candles answer identically, line for line.

const STEP_MS = 15 * 60_000;
const GATE_BARS = 16;
const BRAKE_BPS = 250n;
const BPS = 10_000n;
const PBTC = 10n ** 12n;
const ALLOC: Record<string, number> = { ETH: 40, SOL: 30, RAY: 30 };
const HOLD = { action: 'hold' } as const;

const afterFee = (x: bigint): bigint => (x * 9970n) / 10000n;
const value = (qty: bigint, price: bigint): bigint => (qty * price) / PBTC;

interface Pending {
  side: 'buy' | 'sell';
  /** A buy's spend in pBTC, or a sell's quantity in 10^-12 units. */
  amount: bigint;
  t: number;
}

/** The bot's own ledger replica plus the strategy's memory, per asset and for the account. */
class Bot {
  private btc: bigint = PBTC;
  private qty = new Map<string, bigint>();
  private latest = new Map<string, bigint>();
  private pending = new Map<string, Pending>();
  private closes = new Map<string, bigint[]>();
  private entered = new Set<string>();
  private braked = false;
  private peakEq: bigint = PBTC;
  private lastT: number | null = null;

  private equity(): bigint {
    let e = this.btc;
    for (const [a, q] of this.qty) {
      if (q > 0n) e += value(q, this.latest.get(a)!);
    }
    return e;
  }

  private anyHeld(): boolean {
    for (const q of this.qty.values()) if (q > 0n) return true;
    return this.pending.size > 0;
  }

  /** Settles this asset's waiting order against the candle that just arrived, as the replay does. */
  private settle(asset: string, t: number, open: bigint): void {
    const p = this.pending.get(asset);
    if (p === undefined) return;
    if (t < p.t + STEP_MS) return;
    this.pending.delete(asset);
    if (t > p.t + STEP_MS) return; // no candle at the next step: the order was rejected
    if (p.side === 'buy') {
      const q = (afterFee(p.amount) * PBTC) / open;
      if (q > 0n) {
        this.btc -= p.amount;
        this.qty.set(asset, (this.qty.get(asset) ?? 0n) + q);
      }
    } else {
      const gross = value(p.amount, open);
      this.btc += afterFee(gross);
      this.qty.set(asset, (this.qty.get(asset) ?? 0n) - p.amount);
    }
  }

  /** A sell of the whole position of `asset`, sized exactly as the replay sizes a 100% sell. */
  private sellAll(asset: string, t: number, close: bigint): object {
    const held = this.qty.get(asset) ?? 0n;
    if (held <= 0n) return HOLD;
    if (close <= 0n) return HOLD; // never divide by a non-positive close (decide() guards it too)
    const q = (this.equity() * PBTC) / close;
    if (q === 0n) return HOLD;
    this.pending.set(asset, { side: 'sell', amount: q >= held ? held : q, t });
    return { action: 'sell', pct: 100 };
  }

  decide(line: string): object {
    let c: { asset?: unknown; t?: unknown; open?: unknown; close?: unknown };
    try {
      c = JSON.parse(line);
    } catch {
      return HOLD;
    }
    if (c === null || typeof c !== 'object') return HOLD;
    const { asset, t, open, close } = c;
    if (
      typeof asset !== 'string' ||
      !Number.isSafeInteger(t) ||
      typeof open !== 'string' ||
      typeof close !== 'string' ||
      !/^[0-9]{1,20}$/.test(open) ||
      !/^[0-9]{1,20}$/.test(close)
    ) {
      return HOLD;
    }
    const tt = t as number;
    const o = BigInt(open);
    const k = BigInt(close);
    if (o <= 0n || k <= 0n) return HOLD; // a non-positive price is malformed data, not a candle
    // A new step begins: the equity at the previous step's closes joins the peak record.
    if (this.lastT === null || tt > this.lastT) {
      if (this.lastT !== null) {
        const e = this.equity();
        if (e > this.peakEq) this.peakEq = e;
      }
      this.lastT = tt;
    }
    this.settle(asset, tt, o);
    this.latest.set(asset, k);
    let hist = this.closes.get(asset);
    if (hist === undefined) this.closes.set(asset, (hist = []));
    hist.push(k);

    if (!this.braked && this.anyHeld()) {
      const e = this.equity();
      if (e * BPS < this.peakEq * (BPS - BRAKE_BPS)) this.braked = true;
    }
    if (this.braked) return this.sellAll(asset, tt, k);

    if (!this.entered.has(asset)) {
      const alloc = ALLOC[asset];
      if (alloc !== undefined && hist.length > GATE_BARS && k > hist[hist.length - 1 - GATE_BARS]!) {
        const e = this.equity();
        let waiting = 0n;
        for (const p of this.pending.values()) if (p.side === 'buy') waiting += p.amount;
        const avail = this.btc - waiting;
        if (avail > 0n && e > 0n) {
          const maxSpend = (avail * 99n) / 100n;
          const cap = Number((maxSpend * 100n) / e);
          const pct = Math.min(alloc, cap);
          if (pct >= 20) {
            const spend = (e * BigInt(pct)) / 100n;
            if (spend > 0n && spend <= avail) {
              this.pending.set(asset, { side: 'buy', amount: spend, t: tt });
              this.entered.add(asset);
              return { action: 'buy', pct };
            }
          }
        }
      }
    }
    return HOLD;
  }
}

async function* stdinLines(): AsyncGenerator<string> {
  let rest: Buffer = Buffer.alloc(0);
  for await (const chunk of process.stdin as AsyncIterable<Buffer>) {
    rest = rest.length === 0 ? chunk : Buffer.concat([rest, chunk]);
    for (let nl = rest.indexOf(0x0a); nl !== -1; nl = rest.indexOf(0x0a)) {
      yield rest.subarray(0, nl).toString('utf8');
      rest = rest.subarray(nl + 1);
    }
  }
  if (rest.length > 0) yield rest.toString('utf8');
}

const bot = new Bot();
for await (const line of stdinLines()) {
  if (!process.stdout.write(`${JSON.stringify(bot.decide(line))}\n`)) {
    await new Promise<void>((resolve) => process.stdout.once('drain', resolve));
  }
}
