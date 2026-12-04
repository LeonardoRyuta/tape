import { test } from "node:test";
import assert from "node:assert/strict";
import { score, liquidationValue, FLAG, type Mark } from "../src/engine.js";
import { SOL_MINT, USDC_MINT, DAY } from "../src/constants.js";
import type { Trade } from "../src/trades.js";

const T0 = 1_790_000_000 - (1_790_000_000 % DAY); // a UTC midnight
const W_START = T0;
const W_END = T0 + 30 * DAY;
const SOL = 100; // USD per SOL in these fixtures
let n = 0;

/** Buy `tokAmt` of `mint` with `sol` SOL at time t. */
function buy(mint: string, sol: number, tokAmt: number, t: number, wallet = "w1"): Trade {
  n++;
  return {
    id: `t${n}`, wallet, ts: t, tx: `tx${n}`, pool: "p", dex: "d",
    fromMint: SOL_MINT, toMint: mint, fromAmount: sol, toAmount: tokAmt,
    fromPriceUsd: SOL, toPriceUsd: (sol * SOL) / tokAmt, volumeUsd: sol * SOL, anomalous: false,
  };
}
function sell(mint: string, tokAmt: number, sol: number, t: number, wallet = "w1"): Trade {
  n++;
  return {
    id: `t${n}`, wallet, ts: t, tx: `tx${n}`, pool: "p", dex: "d",
    fromMint: mint, toMint: SOL_MINT, fromAmount: tokAmt, toAmount: sol,
    fromPriceUsd: (sol * SOL) / tokAmt, toPriceUsd: SOL, volumeUsd: sol * SOL, anomalous: false,
  };
}
const live = (priceUsd: number, reserveUsd = 1e12): Mark => ({ priceUsd, reserveUsd, lastTradeTs: W_END - 60 });
const close = (a: number, b: number) => Math.abs(a - b) < 1e-6;

test("round trip: buy $100, sell $150 -> +$50 realized, one winning position", () => {
  const s = score({
    trades: [buy("A", 1, 1000, W_START + 100), sell("A", 1000, 1.5, W_START + 3700)],
    windowStart: W_START, windowEnd: W_END, marks: { A: live(0.15) }, walletCount: 1,
  });
  assert.ok(close(s.realizedPnlUsd, 50));
  assert.ok(close(s.unrealizedPnlUsd, 0));
  assert.equal(s.closedPositions, 1);
  assert.equal(s.wins, 1);
  assert.equal(s.winRate, 1);
  assert.equal(s.profitFactor, Infinity);
  assert.ok(close(s.peakCapitalUsd, 100));
  assert.ok(close(s.roi!, 0.5));
  assert.equal(s.medianHoldSecs, 3600);
  assert.equal(s.basisCoverage, 1);
  assert.equal(s.trades, 2);
});

test("average cost on partial sells, open remainder marked to market", () => {
  // Buy 1000 for $100, buy 1000 for $300 (average $0.20), sell 1500 for $600.
  // Basis of 1500 = 300 -> realized 300. Open: 500 tokens at cost 100.
  const s = score({
    trades: [buy("A", 1, 1000, W_START + 10), buy("A", 3, 1000, W_START + 20), sell("A", 1500, 6, W_START + 30)],
    windowStart: W_START, windowEnd: W_END, marks: { A: live(0.5) }, walletCount: 1,
  });
  assert.ok(close(s.realizedPnlUsd, 300));
  // 500 * 0.5 = 250 gross, effectively no slippage with a huge reserve -> unrealized ~ +150
  assert.ok(Math.abs(s.unrealizedPnlUsd - 150) < 0.01);
  assert.equal(s.closedPositions, 0, "position still open");
  assert.ok(close(s.peakCapitalUsd, 400));
});

test("sells with no recorded purchase are not counted as profit", () => {
  // 1000 bought for $100; 3000 sold for $450 (2000 arrived by transfer).
  const s = score({
    trades: [buy("A", 1, 1000, W_START + 10), sell("A", 3000, 4.5, W_START + 20)],
    windowStart: W_START, windowEnd: W_END, marks: { A: live(0.15) }, walletCount: 1,
  });
  // Matched third of the proceeds: 150 - 100 = +50. Unknown basis: 300.
  assert.ok(close(s.realizedPnlUsd, 50));
  assert.ok(close(s.integrity.unknownBasisProceedsUsd, 300));
  assert.ok(close(s.basisCoverage!, 1 / 3));
  assert.ok(s.flags & FLAG.LOW_COVERAGE);
});

test("lookback buys give basis but are not counted as window activity", () => {
  const s = score({
    trades: [buy("A", 2, 1000, W_START - 5 * DAY), sell("A", 1000, 1, W_START + 50)],
    windowStart: W_START, windowEnd: W_END, marks: { A: live(0.1) }, walletCount: 1,
  });
  assert.ok(close(s.realizedPnlUsd, -100));
  assert.equal(s.trades, 1);
  assert.equal(s.integrity.lookbackTrades, 1);
  assert.equal(s.closedPositions, 1);
  assert.equal(s.wins, 0);
  assert.equal(s.basisCoverage, 1);
  assert.ok(close(s.peakCapitalUsd, 200), "capital carried into the window counts");
  assert.ok(close(s.roi!, -0.5));
});

test("cross-wallet lots: bought in one wallet, sold from another", () => {
  const s = score({
    trades: [buy("A", 1, 1000, W_START + 10, "w1"), sell("A", 1000, 2, W_START + 20, "w2")],
    windowStart: W_START, windowEnd: W_END, marks: { A: live(0.2) }, walletCount: 2,
  });
  assert.ok(close(s.realizedPnlUsd, 100));
  assert.equal(s.basisCoverage, 1);
});

test("dead tokens are marked at zero and count as rug exposure", () => {
  const s = score({
    trades: [buy("A", 1, 1000, W_START + 10), buy("B", 3, 1000, W_START + 20)],
    windowStart: W_START, windowEnd: W_END,
    marks: { A: { priceUsd: 0.2, reserveUsd: 200, lastTradeTs: W_END - 60 }, B: live(0.3) },
    walletCount: 1,
  });
  assert.equal(s.positions.find((p) => p.mint === "A")!.dead, true);
  assert.ok(close(s.positions.find((p) => p.mint === "A")!.markValueUsd, 0));
  assert.ok(close(s.rugExposure!, 0.25)); // $100 of $400 went into A
  assert.ok(Math.abs(s.unrealizedPnlUsd - -100) < 0.01);
});

test("liquidation value applies constant-product price impact", () => {
  // $10k position into a $20k reserve (cash side $10k) sells for $5k.
  const { value, dead } = liquidationValue(10_000, { priceUsd: 1, reserveUsd: 20_000, lastTradeTs: 0 }, 0);
  assert.equal(dead, false);
  assert.ok(close(value, 5000));
  assert.equal(liquidationValue(1, { priceUsd: null, reserveUsd: 1e9, lastTradeTs: 0 }, 0).dead, true);
  assert.equal(liquidationValue(1, { priceUsd: 1, reserveUsd: 1e9, lastTradeTs: 0 }, 30 * DAY).dead, true, "no trades for 30 days");
});

test("cash moves (SOL <-> USDC) are ignored", () => {
  n++;
  const t: Trade = {
    id: `t${n}`, wallet: "w1", ts: W_START + 5, tx: `tx${n}`, pool: "p", dex: "d",
    fromMint: SOL_MINT, toMint: USDC_MINT, fromAmount: 1, toAmount: 100, fromPriceUsd: 100, toPriceUsd: 1, volumeUsd: 100, anomalous: false,
  };
  const s = score({ trades: [t], windowStart: W_START, windowEnd: W_END, marks: {}, walletCount: 1 });
  assert.equal(s.trades, 0);
  assert.equal(s.integrity.cashMoves, 1);
  assert.ok(s.flags & FLAG.NO_ACTIVITY);
});

test("anomalous trades are excluded and counted", () => {
  const bad = { ...buy("A", 1, 1000, W_START + 10), anomalous: true };
  const s = score({ trades: [bad], windowStart: W_START, windowEnd: W_END, marks: { A: live(1) }, walletCount: 1 });
  assert.equal(s.trades, 0);
  assert.equal(s.integrity.anomalousExcluded, 1);
});

test("the cash side wins when the token side is mispriced", () => {
  const t = buy("A", 1, 1000, W_START + 10);
  t.toPriceUsd = 50; // token side claims $50,000
  const s = score({ trades: [t, sell("A", 1000, 2, W_START + 20)], windowStart: W_START, windowEnd: W_END, marks: { A: live(0.2) }, walletCount: 1 });
  assert.ok(close(s.realizedPnlUsd, 100));
  assert.equal(s.integrity.priceMismatches, 1);
});

test("token-to-token swaps use volume_in_usd and move basis", () => {
  n++;
  const swap: Trade = {
    id: `t${n}`, wallet: "w1", ts: W_START + 20, tx: `tx${n}`, pool: "p", dex: "d",
    fromMint: "A", toMint: "B", fromAmount: 1000, toAmount: 10, fromPriceUsd: 0.3, toPriceUsd: 30, volumeUsd: 300, anomalous: false,
  };
  const s = score({
    trades: [buy("A", 1, 1000, W_START + 10), swap, sell("B", 10, 4, W_START + 30)],
    windowStart: W_START, windowEnd: W_END, marks: { A: live(0.3), B: live(40) }, walletCount: 1,
  });
  // A: 300 - 100 = +200. B: 400 - 300 = +100.
  assert.ok(close(s.realizedPnlUsd, 300));
  assert.equal(s.closedPositions, 2);
});

test("drawdown follows daily closes of open positions", () => {
  // Buy $1000 of A on day 0; it halves by day 2, then recovers to cost and is sold on day 5.
  const closes: Array<[number, number]> = [
    [W_START, 1.0], [W_START + DAY, 0.5], [W_START + 2 * DAY, 0.6], [W_START + 3 * DAY, 0.9], [W_START + 4 * DAY, 1.0],
  ];
  const s = score({
    trades: [buy("A", 10, 1000, W_START + 60), sell("A", 1000, 10, W_START + 5 * DAY + 60)],
    windowStart: W_START, windowEnd: W_END, marks: { A: live(1) }, closes: { A: closes }, walletCount: 1,
  });
  assert.ok(close(s.realizedPnlUsd, 0));
  assert.ok(close(s.maxDrawdownUsd, 500));
  assert.ok(close(s.maxDrawdownPct!, 0.5));
});

test("concentration and small-sample flags", () => {
  const trades = [buy("A", 1, 1000, W_START + 10), sell("A", 1000, 11, W_START + 20), buy("B", 1, 1000, W_START + 30), sell("B", 1000, 1.1, W_START + 40)];
  const s = score({ trades, windowStart: W_START, windowEnd: W_END, marks: { A: live(1), B: live(1) }, walletCount: 1 });
  assert.ok(s.flags & FLAG.CONCENTRATED);
  assert.ok(s.flags & FLAG.SMALL_SAMPLE);
  assert.ok(s.topTokenShare! > 0.9);
});

test("order of input does not matter; duplicates are dropped", () => {
  const trades = [buy("A", 1, 1000, W_START + 10), sell("A", 500, 1, W_START + 20), sell("A", 500, 2, W_START + 30)];
  const a = score({ trades, windowStart: W_START, windowEnd: W_END, marks: { A: live(1) }, walletCount: 1 });
  const b = score({ trades: [...trades].reverse().concat(trades), windowStart: W_START, windowEnd: W_END, marks: { A: live(1) }, walletCount: 1 });
  assert.equal(a.realizedPnlUsd, b.realizedPnlUsd);
  assert.equal(a.trades, b.trades);
});

test("losing streak: win rate and profit factor", () => {
  const trades = [
    buy("A", 1, 100, W_START + 1), sell("A", 100, 2, W_START + 2), // +100
    buy("B", 1, 100, W_START + 3), sell("B", 100, 0.5, W_START + 4), // -50
    buy("C", 1, 100, W_START + 5), sell("C", 100, 0.5, W_START + 6), // -50
  ];
  const s = score({ trades, windowStart: W_START, windowEnd: W_END, marks: {}, walletCount: 1 });
  assert.ok(close(s.winRate!, 1 / 3));
  assert.ok(close(s.profitFactor!, 1));
  assert.ok(close(s.realizedPnlUsd, 0));
  assert.equal(s.bestPosition!.mint, "A");
  assert.ok(close(s.worstPosition!.pnlUsd, -50));
});

test("multi-hop routes are netted into one swap, in leg order", () => {
  // One transaction: SOL -> X (leg 2), X -> B (leg 5). Ids carry the leg index.
  const t = W_START + 100;
  const legs: Trade[] = [
    { id: "solana_1_txR_5_0", wallet: "w1", ts: t, tx: "txR", pool: "p2", dex: "d", fromMint: "X", toMint: "B", fromAmount: 10, toAmount: 500, fromPriceUsd: 10, toPriceUsd: 0.2, volumeUsd: 100, anomalous: false },
    { id: "solana_1_txR_2_0", wallet: "w1", ts: t, tx: "txR", pool: "p1", dex: "d", fromMint: SOL_MINT, toMint: "X", fromAmount: 1, toAmount: 10, fromPriceUsd: 100, toPriceUsd: 10, volumeUsd: 100, anomalous: false },
  ];
  const s = score({ trades: [...legs, sell("B", 500, 1.5, t + 600)], windowStart: W_START, windowEnd: W_END, marks: { B: live(0.3), X: live(10) }, walletCount: 1 });
  assert.ok(close(s.realizedPnlUsd, 50));
  assert.equal(s.basisCoverage, 1, "the hop token is not sold without basis");
  assert.equal(s.closedPositions, 1, "X was a routing hop, not a position");
  assert.equal(s.integrity.routeLegsCollapsed, 1);
});

test("drawdown percent is measured against the account at its peak, so it never exceeds 100%", () => {
  // Day 0: buy A for $1000. Day 1: sell for $2000 (+$1000). Day 2: buy B for $2000.
  // B goes to zero (dead token) by the window end: PnL falls from +$1000 to -$1000.
  const s = score({
    trades: [
      buy("A", 10, 1000, W_START + 60),
      sell("A", 1000, 20, W_START + DAY + 60),
      buy("B", 20, 1000, W_START + 2 * DAY + 60),
    ],
    windowStart: W_START, windowEnd: W_END, marks: { A: live(2), B: { priceUsd: 0, reserveUsd: 0, lastTradeTs: W_START } }, walletCount: 1,
  });
  assert.ok(close(s.peakCapitalUsd, 2000));
  assert.ok(close(s.maxDrawdownUsd, 2000));
  // $2000 lost from an account worth $2000 + $1000 at the peak.
  assert.ok(close(s.maxDrawdownPct!, 2000 / 3000));
});
