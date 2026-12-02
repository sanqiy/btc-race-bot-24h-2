// BTC 24h race bot — slow dual-EMA trend follower with drawdown control.
//
// Strategy (designed for a full 24-hour race, not a scalp):
//   - Track EMA(20) and EMA(120) of 1-minute closes, in exact integer
//     fixed-point arithmetic, so two runs on the same bars agree exactly.
//   - Go long, full size (all cash), only when the fast EMA sits more than
//     25 bps above the slow EMA: a confirmed multi-hour uptrend, not noise.
//     No entry during warm-up, before 120 bars of history, inside a 30-bar
//     cooldown after an exit, or in the final 60 bars (a late buy would pay
//     a full round trip of fees just to be flattened at the close).
//   - Exit everything on whichever comes first:
//       * the fast EMA falls back to 25 bps below the slow EMA (trend break),
//       * the close drops 250 bps from the highest close since entry
//         (trailing stop — caps the give-back on a reversal),
//       * the close drops 400 bps below the entry fill's reference price
//         (hard stop — caps the loss on a false breakout).
//   - If an exit order is rejected the bot keeps its stops live and
//     re-issues the sell for the full remaining position; the entry
//     reference and peak are only cleared once the position is flat.
//   - One position at most, long only, no leverage. A full-size round trip
//     costs roughly 40 bps in fees, slippage and pool impact, so the bot
//     only trades multi-hour moves and sits in cash through chop.
//
// The bot speaks agent-fun/bars-replay/v1 via the kit SDK shim in vendor/.
// It reads no clock, no environment and no files, and uses no randomness,
// so its orders are a pure function of the bars it has seen.

import { runBars, type BarsState, type OrderInput } from './vendor/makefun-bars.ts';

const SYMBOL = 'CBBTC';
const FAST_PERIOD = 20;
const SLOW_PERIOD = 120;
const ENTRY_GAP_BPS = 25n;
const EXIT_GAP_BPS = 25n;
const TRAIL_BPS = 250n;
const HARD_STOP_BPS = 400n;
const COOLDOWN_BARS = 30;
const NO_ENTRY_LAST_BARS = 60;
const SCORED_BARS = 1440;
const MAX_SLIPPAGE_BPS = 200;
const BPS = 10_000n;
// Fixed-point scale for the EMAs: EMA values are price * SCALE.
const SCALE = 1_000_000n;

/** Integer EMA: e <- (2 * close * SCALE + e * (period - 1)) / (period + 1). */
function emaStep(prev: bigint | null, close: bigint, period: number): bigint {
  if (prev === null) return close * SCALE;
  const p = BigInt(period);
  return (2n * close * SCALE + prev * (p - 1n)) / (p + 1n);
}

let fastEma: bigint | null = null;
let slowEma: bigint | null = null;
let barsSeen = 0;
let entryPrice: bigint | null = null; // close at the bar the entry was decided on
let peakClose: bigint | null = null; // highest close since entry
let cooldownUntil = -1; // scored-bar index before which no new entry
let exitPending = false; // an exit order was issued but the position is not yet flat

await runBars({
  onBatch(state: BarsState): OrderInput[] {
    const close = state.close(SYMBOL);
    if (close === null) return [];
    fastEma = emaStep(fastEma, close, FAST_PERIOD);
    slowEma = emaStep(slowEma, close, SLOW_PERIOD);
    barsSeen += 1;
    const scored = barsSeen - 1 - state.warmupBars;
    if (state.warmingUp) return [];

    const pos = state.positions.get(SYMBOL);
    const held = pos !== undefined && pos.qty > 0n;

    if (held) {
      if (exitPending) {
        // The exit was already decided and a sell was already issued, so
        // the position should be flat by now. It is not, so that sell must
        // have been rejected (or only partly filled): re-issue it for the
        // full remaining position instead of sitting on a holding whose
        // stops were already cleared.
        return [
          {
            side: 'sell',
            symbol: SYMBOL,
            qty: pos.qty,
            max_slippage_bps: MAX_SLIPPAGE_BPS,
          },
        ];
      }
      if (peakClose === null || close > peakClose) peakClose = close;
      const trendBroken = fastEma * BPS < slowEma * (BPS - EXIT_GAP_BPS);
      const trailedOff =
        peakClose !== null && close * BPS < peakClose * (BPS - TRAIL_BPS);
      const stoppedOut =
        entryPrice !== null && close * BPS < entryPrice * (BPS - HARD_STOP_BPS);
      if (trendBroken || trailedOff || stoppedOut) {
        // Do NOT clear entryPrice / peakClose yet: if this sell is
        // rejected the bot is still holding, and the stops must stay live
        // for the re-issue above. They are cleared only once the position
        // is confirmed flat (see the flat branch below). The cooldown
        // still starts at the exit decision, as before.
        exitPending = true;
        cooldownUntil = scored + COOLDOWN_BARS;
        return [
          {
            side: 'sell',
            symbol: SYMBOL,
            qty: pos.qty,
            max_slippage_bps: MAX_SLIPPAGE_BPS,
          },
        ];
      }
      return [];
    }

    // Flat: confirm a pending exit, if any, before considering an entry.
    if (exitPending) {
      entryPrice = null;
      peakClose = null;
      exitPending = false;
    }

    // Flat: consider an entry.
    if (barsSeen <= SLOW_PERIOD) return [];
    if (scored >= SCORED_BARS - NO_ENTRY_LAST_BARS) return [];
    if (scored < cooldownUntil) return [];
    if (state.cash <= 0n) return [];
    const trendConfirmed = fastEma * BPS > slowEma * (BPS + ENTRY_GAP_BPS);
    if (!trendConfirmed) return [];

    entryPrice = close;
    peakClose = close;
    return [
      {
        side: 'buy',
        symbol: SYMBOL,
        notional_quote_units: state.cash,
        max_slippage_bps: MAX_SLIPPAGE_BPS,
      },
    ];
  },
});
