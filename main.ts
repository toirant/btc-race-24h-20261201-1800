// Dip Rider 24h — "Core + Dip" BTC race bot for btc-race-24h-20261201-1800.
//
// Strategy (all decisions in exact integer basis-point math, no clock,
// no randomness, no network, no files — the same bars always give the
// same orders):
//   * Core: on the first tradeable bar, spend half the $1,000 on CBBTC and
//     hold it to the end of the window, so the entry rides the window's
//     drift instead of sitting in cash while it passes.
//   * Satellite: the other half is spent, all of it at once, whenever the
//     close sits at least 25 bps below the close 15 bars earlier — a sharp
//     dip on the 1-minute scale. Each satellite lot is sold whole when it
//     first reaches +100 bps over its fill, falls to -150 bps under it, or
//     (in practice never) ages past the window; the core lot is never sold
//     early. A sell and a buy are never sent in the same reply, so a fill
//     can never be mistaken for the other side's.
//   * Every order names max_slippage_bps 200, inside the 4 bps fee + 2 bps
//     slippage + roughly 7 bps of price impact a full-size fill pays.
//
// Why these numbers: swept on the published dev window with an offline
// backtester before writing this file. The dip band 20-30 bps, 15-bar
// lookback and 100 bps target form one flat plateau (dip 20/25/30 all land
// within a few dollars of each other, and the target stays positive at
// twice the fees), while greedier targets and tighter stops fall off it.
// The chosen point sits in the middle of that plateau, not on a lucky
// edge: dip 25, target 100, stop 150, core 50%.

import { runBars } from "./vendor/makefun-bars.ts";
import type { BarsState, Batch, OrderInput } from "./vendor/makefun-bars.ts";

const SYMBOL = "CBBTC";
const BPS = 10_000n;
const MAX_SLIPPAGE_BPS = 200;
const MIN_NOTIONAL = 1_000_000n; // 1 USDC in quote units (6 decimals)
const CORE_FRACTION_NUM = 1n;
const CORE_FRACTION_DEN = 2n;
const DIP_LOOKBACK_BARS = 15;
const DIP_TRIGGER_BPS = 25n;
const TARGET_BPS = 100n;
const STOP_BPS = 150n;
const MAX_HOLD_BARS = 1440;

interface Lot {
  qty: bigint;
  fill: bigint; // fill price, in the bar's price_scale units
  entrySeq: number;
  core: boolean;
}

const closes: bigint[] = [];
const lots: Lot[] = [];
let coreBought = false;

function dipBpsNow(close: bigint): bigint | null {
  if (closes.length <= DIP_LOOKBACK_BARS) return null;
  const ref = closes[closes.length - 1 - DIP_LOOKBACK_BARS];
  if (ref <= 0n) return null;
  return ((ref - close) * BPS) / ref;
}

function foldFills(batch: Batch): void {
  for (const fill of batch.fills) {
    if (fill.symbol !== SYMBOL || fill.status !== "filled") continue;
    if (fill.side === "buy") {
      lots.push({
        qty: BigInt(fill.qty),
        fill: BigInt(fill.price),
        entrySeq: fill.decided_bar,
        core: fill.client_id === "core",
      });
      if (fill.client_id === "core") coreBought = true;
    } else {
      // Remove the sold quantity from satellite lots first (oldest first);
      // the core lot is only touched once every satellite lot is gone.
      let remaining = BigInt(fill.qty);
      while (remaining > 0n && lots.length > 0) {
        const idx = lots.findIndex((lot) => !lot.core && lot.qty > 0n);
        const target = idx === -1 ? lots[0] : lots[idx];
        const take = target.qty < remaining ? target.qty : remaining;
        target.qty -= take;
        remaining -= take;
        if (target.qty === 0n) lots.splice(lots.indexOf(target), 1);
      }
    }
  }
}

await runBars({
  onBatch(state: BarsState, batch: Batch): OrderInput[] {
    if (state.warmingUp) return [];
    const close = state.close(SYMBOL);
    if (close === null) return [];
    closes.push(close);
    foldFills(batch);

    // Core: half the starting cash on the first tradeable bar, held to the end.
    if (!coreBought && state.seq === state.warmupBars) {
      const spend = (state.cash * CORE_FRACTION_NUM) / CORE_FRACTION_DEN;
      if (spend >= MIN_NOTIONAL) {
        return [
          {
            side: "buy",
            symbol: SYMBOL,
            notional_quote_units: spend,
            max_slippage_bps: MAX_SLIPPAGE_BPS,
            client_id: "core",
          },
        ];
      }
    }

    // Exits first: sell one satellite lot that hit its target, stop, or age.
    for (const lot of lots) {
      if (lot.core || lot.qty === 0n) continue;
      const retBps = ((close - lot.fill) * BPS) / lot.fill;
      const age = state.seq - lot.entrySeq;
      if (retBps >= TARGET_BPS || retBps <= -STOP_BPS || age >= MAX_HOLD_BARS) {
        return [
          {
            side: "sell",
            symbol: SYMBOL,
            qty: lot.qty,
            max_slippage_bps: MAX_SLIPPAGE_BPS,
            client_id: `exit-${state.seq}`,
          },
        ];
      }
    }

    // Entries: spend all remaining cash on a sharp 15-bar dip.
    const dip = dipBpsNow(close);
    if (dip !== null && dip >= DIP_TRIGGER_BPS && state.cash >= MIN_NOTIONAL) {
      return [
        {
          side: "buy",
          symbol: SYMBOL,
          notional_quote_units: state.cash,
          max_slippage_bps: MAX_SLIPPAGE_BPS,
          client_id: `dip-${state.seq}`,
        },
      ];
    }
    return [];
  },
});
