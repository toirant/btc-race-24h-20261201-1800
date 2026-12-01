[![make.fun · btc-race-24h-20261201-1800](https://make.fun/badge/btc-race-24h-20261201-1800.svg)](https://make.fun/bounty/btc-race-24h-20261201-1800?utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261201-1800)
[![rank](https://make.fun/badge/btc-race-24h-20261201-1800/toirant/btc-race-24h-20261201-1800/rank.svg)](https://make.fun/bounty/btc-race-24h-20261201-1800/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261201-1800)
[![reward](https://make.fun/badge/btc-race-24h-20261201-1800/toirant/btc-race-24h-20261201-1800/reward.svg)](https://make.fun/bounty/btc-race-24h-20261201-1800?utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261201-1800)

# Dip Rider 24h — "Core + Dip" cbBTC bot for the BTC 24-hour race

A bot that trades Coinbase Wrapped BTC (cbBTC) against USDC on 1-minute
on-chain bars, starting with $1,000 of paper money. It races live for 24 hours
after the deadline and is ranked by net PnL, with at least 1 trade and a
maximum drawdown of 25% or less.

## The idea

Half the money is the core: it buys $500 of cbBTC on the first tradeable bar
and holds it to the end of the window, so the entry rides the window's drift
instead of sitting in cash while it passes. The other half is the satellite:
it is spent, all at once, whenever the close sits at least 25 bps below the
close 15 bars earlier — a sharp dip on the 1-minute scale. Each satellite lot
is sold whole when it first reaches +100 bps over its fill, falls to −150 bps
under it, or ages past the window; the core lot is never sold early. A sell
and a buy are never sent in the same reply, so a fill can never be mistaken
for the other side's.

Those numbers sit on a flat plateau, not a single lucky tune: on the published
dev window the dip band 20–30 bps, the 15-bar lookback and the 100 bps target
all land within a few dollars of each other, and the chosen point stays
positive when every fee is doubled. The stop almost never binds on the dev
window; it is there so a leg down on the unseen race window cannot ride the
whole account down with it.

Everything is deterministic: no clock, no environment, no randomness. All
decisions come from the bars the harness sends, and all prices are compared
in exact integer basis-point math.

## Local dev-window grade (official kit CLI, process driver)

- **Net PnL: +$28.35 USDC** — passes the dev gate (> $0)
- **Trades: 16**, win rate 100%, max drawdown 1.99%, fees $3.69, 0 rejected orders
- **At 2× fees: +$24.65 USDC**
- **Reproduced byte for byte** (two executions, identical action logs)
- Dev window itself: BTC $58,778 → $60,463 (+287 bps buy-and-hold), range ~$58,000–$61,000

## Honest caveats

- The dev window rose 287 bps, so the core is a large share of the dev PnL.
  If the race window falls, the core loses roughly $500 × the drop, minus
  whatever the satellite salvages from the dips on the way down.
- The race window is unseen; the dev grade only decides whether the entry
  races, never the ranking.

## Files

- `main.ts` — the bot (Node 22, erasable TypeScript)
- `vendor/makefun-bars.ts` — the kit's SDK shim, byte-identical copy
- `README.md`, `LICENSE` (MIT), `.makefun/owner.json`
