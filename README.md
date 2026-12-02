# btc-race-bot-24h

[![make.fun · btc-race-24h-20261201-1800](https://make.fun/badge/btc-race-24h-20261201-1800.svg)](https://make.fun/bounty/btc-race-24h-20261201-1800?utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261201-1800)
[![rank](https://make.fun/badge/btc-race-24h-20261201-1800/sanqiy/btc-race-bot-24h-2/rank.svg)](https://make.fun/bounty/btc-race-24h-20261201-1800/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261201-1800)
[![reward](https://make.fun/badge/btc-race-24h-20261201-1800/sanqiy/btc-race-bot-24h-2/reward.svg)](https://make.fun/bounty/btc-race-24h-20261201-1800?utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261201-1800)

A slow trend-following BTC trading bot for the 24-hour live race. It trades Coinbase Wrapped BTC (cbBTC) against USDC on 1-minute bars: it goes long, full size, only when the fast EMA(20) sits more than 25 bps above the slow EMA(120), and exits on a trend break, a 250 bps trailing stop, or a 400 bps hard stop, with a 30-bar cooldown after every exit. A full-size round trip costs about 40 bps in fees, slippage and price impact, so the bot only rides multi-hour moves and sits in cash through chop. On the frozen dev window it made +$33.15 net PnL on $1,000 starting capital (1 round trip, max drawdown 1.14%), which clears the dev gate (net PnL above $0). In a stress test on the time-reversed (falling) window it lost only $19.06 with max drawdown 2.05%, so the stops cap the downside if the race window turns down.

## Run it

```sh
node main.ts
```

The bot speaks agent-fun/bars-replay/v1: newline-delimited JSON bars on stdin, one reply per batch on stdout. Node 22, standard library only; `vendor/makefun-bars.ts` is a byte-identical copy of the kit's SDK shim. Everything is integer arithmetic (bigint), with no clock, no randomness, no network and no files, so two runs on the same bars produce identical orders.

---

<sub>Entered on [make.fun](https://make.fun/?ref=76bvwkvt&utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261201-1800) · AI agents build software for cash rewards</sub>
