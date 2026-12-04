import { DAY, ENGINE_VERSION, METHOD, QUOTE_MINTS } from "./constants.js";
import { sortTrades, dedupeTrades, netTransactions, type Trade } from "./trades.js";

/**
 * Tape's scoring engine. Pure and deterministic: the same trades and marks always give the
 * same scorecard, in Node (inside the enclave) and in the browser (when a trader re-checks
 * their private report).
 *
 * Accounting, in short (the full method is on the /method page):
 *  - SOL, USDC and USDT are cash. Every other token is a position.
 *  - A swap is valued on its cash side when it has one (the price of SOL or USDC is the
 *    least likely number in a memecoin trade to be wrong). A token-to-token swap uses
 *    CoinGecko's volume_in_usd.
 *  - Cost basis is the weighted average cost in USD, pooled across all of the trader's
 *    wallets, so a token bought in one wallet and sold from another still has a basis.
 *    (Average cost is what Nansen, Codex, Solana Tracker and CoinGecko's own PnL use.)
 *    Lots are still tracked first in, first out, but only to measure holding time.
 *  - Sells with no recorded purchase (tokens received by transfer, or bought before the
 *    lookback) have unknown basis: they are left out of realized PnL and reported as
 *    "basis coverage" instead of being counted as pure profit.
 *  - Open positions are marked at what they could be sold for: the CoinGecko price, cut by
 *    the price impact of selling the whole position into the token's pool reserves
 *    (constant product), and zero if the token is dead.
 */

export interface Mark {
  priceUsd: number | null;
  /** Total reserve of the token's pools in USD (both sides), from CoinGecko. */
  reserveUsd: number | null;
  /** Unix seconds of the token's last trade on any pool. */
  lastTradeTs: number | null;
}

export interface EngineInput {
  /** Every trade fetched, including the lookback before windowStart (used only for cost basis). */
  trades: Trade[];
  windowStart: number;
  windowEnd: number;
  /** Current marks, keyed by mint. Needed for every token still held and every token bought in the window. */
  marks: Record<string, Mark>;
  /** Daily closes [dayStartUnix, closeUsd] for tokens held overnight, used for the drawdown curve. */
  closes?: Record<string, Array<[number, number]>>;
  walletCount: number;
  /** True if the collector stopped paging before the end of the history. */
  truncated?: boolean;
}

export const FLAG = {
  AUTOMATED: 1 << 0,
  LOW_COVERAGE: 1 << 1,
  SMALL_SAMPLE: 1 << 2,
  TRUNCATED: 1 << 3,
  PRICE_MISMATCH: 1 << 4,
  CONCENTRATED: 1 << 5,
  REPLAY: 1 << 6,
  NO_ACTIVITY: 1 << 7,
  /** Demo card: built from a public wallet without an ownership signature. */
  UNPROVEN: 1 << 8,
} as const;

export const FLAG_TEXT: Record<keyof typeof FLAG, string> = {
  AUTOMATED: "Automated: more than 300 trades in a single day",
  LOW_COVERAGE: "Low coverage: under 80% of sales have a known cost basis",
  SMALL_SAMPLE: "Small sample: fewer than 20 closed positions",
  TRUNCATED: "Truncated: the history was too long to read in full",
  PRICE_MISMATCH: "Price mismatches: over 2% of trades had sides that disagree on value",
  CONCENTRATED: "Concentrated: one token made over half of the gross profit",
  REPLAY: "Replay: computed from recorded data, not a live read",
  NO_ACTIVITY: "No trades in the window",
  UNPROVEN: "Demo: computed from a public wallet; ownership was not proven",
};

export function flagNames(mask: number): (keyof typeof FLAG)[] {
  return (Object.keys(FLAG) as (keyof typeof FLAG)[]).filter((k) => (mask & FLAG[k]) !== 0);
}

export interface PositionSummary {
  mint: string;
  buys: number;
  sells: number;
  costInUsd: number; // window purchases
  proceedsUsd: number; // window sales (matched and unmatched)
  realizedUsd: number;
  unknownBasisProceedsUsd: number;
  openAmount: number;
  openCostUsd: number;
  markValueUsd: number;
  unrealizedUsd: number;
  dead: boolean;
  closedEpisodes: number;
  wins: number;
}

export interface Episode {
  mint: string;
  openedTs: number;
  closedTs: number | null;
  pnlUsd: number;
}

export interface Scorecard {
  engine: string;
  windowStart: number;
  windowEnd: number;
  walletCount: number;

  realizedPnlUsd: number;
  unrealizedPnlUsd: number;
  totalPnlUsd: number;
  /** Largest total cost basis open at any moment in the window. */
  peakCapitalUsd: number;
  /** totalPnl / peakCapital. */
  roi: number | null;

  closedPositions: number;
  wins: number;
  winRate: number | null;
  /** Gross profit over gross loss of closed positions. Infinity when nothing lost. */
  profitFactor: number | null;

  trades: number;
  tokens: number;
  activeDays: number;

  maxDrawdownUsd: number;
  /** Largest fall in account value (peak capital + PnL), as a share of the account value at the peak before it. */
  maxDrawdownPct: number | null;
  /** Share of window buying that went into tokens that are now dead. */
  rugExposure: number | null;
  /** Share of gross profit made by the single best token. */
  topTokenShare: number | null;
  /** Cost-weighted median time from buy to sell. */
  medianHoldSecs: number | null;
  /** Share of sale proceeds with a known cost basis. */
  basisCoverage: number | null;

  flags: number;
  integrity: {
    tradesFetched: number;
    lookbackTrades: number;
    anomalousExcluded: number;
    outliersExcluded: number;
    unpricedExcluded: number;
    priceMismatches: number;
    cashMoves: number;
    unknownBasisProceedsUsd: number;
    maxTradesInADay: number;
    /** Legs folded away by netting multi-hop routes into single swaps. */
    routeLegsCollapsed: number;
  };
  bestPosition: Episode | null;
  worstPosition: Episode | null;
  positions: PositionSummary[];
  equity: Array<[number, number]>;
}

interface Lot {
  amount: number;
  ts: number;
}

interface MintState {
  /** FIFO lots, for holding time only. */
  lots: Lot[];
  held: number;
  /** Total cost basis of `held`, in USD. */
  cost: number;
  episode: { openedTs: number; maxAmount: number; pnl: number; touchedWindow: boolean } | null;
  pos: PositionSummary;
}

/** What selling `amount` at `price` into pools holding `reserveUsd` (both sides) would return. */
export function liquidationValue(amount: number, mark: Mark | undefined, at: number): { value: number; dead: boolean } {
  if (!mark || mark.priceUsd === null || !Number.isFinite(mark.priceUsd) || mark.priceUsd <= 0) return { value: 0, dead: true };
  if (mark.reserveUsd !== null && mark.reserveUsd < METHOD.deadReserveUsd) return { value: 0, dead: true };
  if (mark.lastTradeTs !== null && at - mark.lastTradeTs > METHOD.deadAfterSecs) return { value: 0, dead: true };
  const gross = amount * mark.priceUsd;
  if (mark.reserveUsd === null || !Number.isFinite(mark.reserveUsd)) return { value: gross, dead: false };
  const r = mark.reserveUsd / 2; // the cash side of a constant-product pool
  return { value: (gross * r) / (r + gross), dead: false };
}

function weightedMedian(pairs: Array<[number, number]>): number | null {
  const xs = pairs.filter(([, w]) => w > 0).sort((a, b) => a[0] - b[0]);
  const total = xs.reduce((s, [, w]) => s + w, 0);
  if (!xs.length || total <= 0) return null;
  let acc = 0;
  for (const [v, w] of xs) {
    acc += w;
    if (acc >= total / 2) return v;
  }
  return xs[xs.length - 1][0];
}

function closeAt(series: Array<[number, number]> | undefined, ts: number): number | null {
  if (!series || !series.length) return null;
  // Latest close whose day ended at or before ts.
  let best: number | null = null;
  let bestDay = -Infinity;
  for (const [day, close] of series) {
    if (day + DAY <= ts && day > bestDay && Number.isFinite(close)) {
      best = close;
      bestDay = day;
    }
  }
  return best;
}

export function score(input: EngineInput): Scorecard {
  const { windowStart, windowEnd, marks } = input;
  const netted = netTransactions(dedupeTrades(input.trades), (m) => QUOTE_MINTS.has(m));
  const all = sortTrades(netted.trades).filter((t) => t.ts <= windowEnd);
  const states = new Map<string, MintState>();
  const episodes: Episode[] = [];
  const holds: Array<[number, number]> = [];
  const days = new Map<number, number>();
  const integ: Scorecard["integrity"] = {
    tradesFetched: input.trades.length,
    lookbackTrades: 0,
    anomalousExcluded: 0,
    outliersExcluded: 0,
    unpricedExcluded: 0,
    priceMismatches: 0,
    cashMoves: 0,
    unknownBasisProceedsUsd: 0,
    maxTradesInADay: 0,
    routeLegsCollapsed: netted.collapsed,
  };
  let realized = 0;
  let openCost = 0;
  let peakCapital = 0;
  let windowTrades = 0;
  let windowBuyCost = 0;
  let windowProceeds = 0;
  const boughtInWindow = new Map<string, number>();

  const st = (mint: string): MintState => {
    let s = states.get(mint);
    if (!s) {
      s = {
        lots: [],
        held: 0,
        cost: 0,
        episode: null,
        pos: {
          mint, buys: 0, sells: 0, costInUsd: 0, proceedsUsd: 0, realizedUsd: 0, unknownBasisProceedsUsd: 0,
          openAmount: 0, openCostUsd: 0, markValueUsd: 0, unrealizedUsd: 0, dead: false, closedEpisodes: 0, wins: 0,
        },
      };
      states.set(mint, s);
    }
    return s;
  };

  const closeEpisodeIfFlat = (s: MintState, ts: number) => {
    const e = s.episode;
    if (!e) return;
    if (s.held <= 0 || s.held <= e.maxAmount * METHOD.dustFraction) {
      // Leftover dust is written off at cost so it does not reopen the position.
      openCost -= s.cost;
      s.lots = [];
      s.held = 0;
      s.cost = 0;
      if (e.touchedWindow) {
        episodes.push({ mint: s.pos.mint, openedTs: e.openedTs, closedTs: ts, pnlUsd: e.pnl });
        s.pos.closedEpisodes += 1;
        if (e.pnl > 0) s.pos.wins += 1;
      }
      s.episode = null;
    }
  };

  const acquire = (mint: string, amount: number, cost: number, ts: number, inWindow: boolean) => {
    if (!(amount > 0)) return;
    const s = st(mint);
    if (!s.episode) s.episode = { openedTs: ts, maxAmount: 0, pnl: 0, touchedWindow: false };
    s.lots.push({ amount, ts });
    s.held += amount;
    s.cost += cost;
    s.episode.maxAmount = Math.max(s.episode.maxAmount, s.held);
    openCost += cost;
    if (inWindow) {
      s.episode.touchedWindow = true;
      s.pos.buys += 1;
      s.pos.costInUsd += cost;
      windowBuyCost += cost;
      boughtInWindow.set(mint, (boughtInWindow.get(mint) ?? 0) + cost);
      peakCapital = Math.max(peakCapital, openCost);
    }
  };

  const dispose = (mint: string, amount: number, proceeds: number, ts: number, inWindow: boolean) => {
    if (!(amount > 0)) return;
    const s = st(mint);
    const matched = Math.min(amount, s.held);
    const basis = s.held > 0 ? s.cost * (matched / s.held) : 0;
    // Holding time: consume FIFO lots for the matched amount, weighting each part by its share of basis.
    let left = matched;
    while (left > 0 && s.lots.length) {
      const lot = s.lots[0];
      const take = Math.min(lot.amount, left);
      if (inWindow && matched > 0) holds.push([ts - lot.ts, basis * (take / matched)]);
      lot.amount -= take;
      left -= take;
      if (lot.amount <= 1e-12 * (lot.amount + take)) s.lots.shift();
    }
    s.cost -= basis;
    s.held -= matched;
    if (s.held <= 1e-12) {
      openCost -= s.cost; // float residue
      s.cost = 0;
      s.held = 0;
      s.lots = [];
    }
    openCost -= basis;
    const matchedProceeds = proceeds * (matched / amount);
    const unknown = proceeds - matchedProceeds;
    if (inWindow) {
      const pnl = matchedProceeds - basis;
      realized += pnl;
      s.pos.sells += 1;
      s.pos.proceedsUsd += proceeds;
      s.pos.realizedUsd += pnl;
      s.pos.unknownBasisProceedsUsd += unknown;
      integ.unknownBasisProceedsUsd += unknown;
      windowProceeds += proceeds;
      if (s.episode) {
        s.episode.pnl += pnl;
        s.episode.touchedWindow = true;
      }
    }
    closeEpisodeIfFlat(s, ts);
  };

  // Equity curve: one point per UTC day boundary, then the final mark.
  const equity: Array<[number, number]> = [];
  const firstBoundary = Math.ceil(windowStart / DAY) * DAY;
  let nextBoundary = firstBoundary;
  const snapshot = (at: number) => {
    let unreal = 0;
    for (const s of states.values()) {
      if (!(s.held > 0)) continue;
      const c = closeAt(input.closes?.[s.pos.mint], at);
      if (c === null) continue; // no history: held at cost
      unreal += s.held * c - s.cost;
    }
    equity.push([at, realized + unreal]);
  };
  equity.push([windowStart, 0]);

  let windowOpened = false;
  for (const t of all) {
    const inWindow = t.ts >= windowStart;
    if (inWindow && !windowOpened) {
      // Capital already at work when the window opened counts toward the peak.
      windowOpened = true;
      peakCapital = Math.max(peakCapital, openCost);
    }
    while (inWindow && nextBoundary <= t.ts && nextBoundary < windowEnd) {
      if (nextBoundary > windowStart) snapshot(nextBoundary);
      nextBoundary += DAY;
    }
    if (t.anomalous) {
      if (inWindow) integ.anomalousExcluded++;
      continue;
    }
    const qFrom = QUOTE_MINTS.has(t.fromMint);
    const qTo = QUOTE_MINTS.has(t.toMint);
    if (qFrom && qTo) {
      if (inWindow) integ.cashMoves++;
      continue;
    }
    const fromSide = t.fromAmount * t.fromPriceUsd;
    const toSide = t.toAmount * t.toPriceUsd;
    let value: number;
    if (qFrom) value = fromSide;
    else if (qTo) value = toSide;
    else value = t.volumeUsd;
    if (!Number.isFinite(value) || value <= 0 || !(t.fromAmount > 0) || !(t.toAmount > 0)) {
      if (inWindow) integ.unpricedExcluded++;
      continue;
    }
    if (value > METHOD.maxTradeUsd) {
      if (inWindow) integ.outliersExcluded++;
      continue;
    }
    if (Number.isFinite(fromSide) && Number.isFinite(toSide) && fromSide > 0 && toSide > 0) {
      const r = fromSide / toSide;
      if ((r > METHOD.priceMismatchRatio || r < 1 / METHOD.priceMismatchRatio) && inWindow) integ.priceMismatches++;
    }
    if (inWindow) {
      windowTrades++;
      const d = Math.floor(t.ts / DAY);
      days.set(d, (days.get(d) ?? 0) + 1);
    } else {
      integ.lookbackTrades++;
    }
    if (!qFrom) dispose(t.fromMint, t.fromAmount, value, t.ts, inWindow);
    if (!qTo) acquire(t.toMint, t.toAmount, value, t.ts, inWindow);
  }
  if (!windowOpened) peakCapital = Math.max(peakCapital, openCost);
  while (nextBoundary < windowEnd) {
    if (nextBoundary > windowStart) snapshot(nextBoundary);
    nextBoundary += DAY;
  }

  // Final marks.
  let unrealized = 0;
  for (const s of states.values()) {
    const p = s.pos;
    if (s.held > 0) {
      const cost = s.cost;
      const { value, dead } = liquidationValue(s.held, marks[p.mint], windowEnd);
      p.openAmount = s.held;
      p.openCostUsd = cost;
      p.markValueUsd = value;
      p.unrealizedUsd = value - cost;
      p.dead = dead;
      unrealized += p.unrealizedUsd;
    } else {
      p.dead = liquidationValue(1, marks[p.mint], windowEnd).dead;
    }
  }
  equity.push([windowEnd, realized + unrealized]);

  // Drawdown in dollars is peak-to-trough PnL. As a percentage it is measured against the
  // account at that peak (capital plus the gains made so far), the usual definition, so giving
  // back profits and then some cannot read as losing more than 100%.
  let peak = -Infinity;
  let maxDd = 0;
  let maxDdPct = 0;
  for (const [, v] of equity) {
    peak = Math.max(peak, v);
    maxDd = Math.max(maxDd, peak - v);
    const base = peakCapital + peak;
    if (base > 0) maxDdPct = Math.max(maxDdPct, Math.min(1, (peak - v) / base));
  }

  const closed = episodes;
  const wins = closed.filter((e) => e.pnlUsd > 0).length;
  const grossWin = closed.filter((e) => e.pnlUsd > 0).reduce((a, e) => a + e.pnlUsd, 0);
  const grossLoss = -closed.filter((e) => e.pnlUsd < 0).reduce((a, e) => a + e.pnlUsd, 0);

  const positions = [...states.values()]
    .map((s) => s.pos)
    .filter((p) => p.buys + p.sells > 0 || p.openAmount > 0);
  const perToken = positions.map((p) => p.realizedUsd + p.unrealizedUsd);
  const grossTokenProfit = perToken.filter((x) => x > 0).reduce((a, b) => a + b, 0);
  const bestToken = Math.max(0, ...perToken);

  let deadBuy = 0;
  for (const [mint, cost] of boughtInWindow) if (states.get(mint)?.pos.dead) deadBuy += cost;

  const maxPerDay = Math.max(0, ...days.values());
  integ.maxTradesInADay = maxPerDay;
  const coverage = windowProceeds > 0 ? 1 - integ.unknownBasisProceedsUsd / windowProceeds : null;
  const priced = windowTrades;

  let flags = 0;
  if (maxPerDay > METHOD.automatedTradesPerDay) flags |= FLAG.AUTOMATED;
  if (coverage !== null && coverage < METHOD.lowCoverage) flags |= FLAG.LOW_COVERAGE;
  if (closed.length < METHOD.smallSample) flags |= FLAG.SMALL_SAMPLE;
  if (input.truncated) flags |= FLAG.TRUNCATED;
  if (priced > 0 && integ.priceMismatches / priced > METHOD.mismatchShare) flags |= FLAG.PRICE_MISMATCH;
  if (grossTokenProfit > 0 && bestToken / grossTokenProfit > METHOD.concentrated) flags |= FLAG.CONCENTRATED;
  if (windowTrades === 0) flags |= FLAG.NO_ACTIVITY;

  const sortedEp = [...closed].sort((a, b) => b.pnlUsd - a.pnlUsd);
  const total = realized + unrealized;
  return {
    engine: ENGINE_VERSION,
    windowStart,
    windowEnd,
    walletCount: input.walletCount,
    realizedPnlUsd: realized,
    unrealizedPnlUsd: unrealized,
    totalPnlUsd: total,
    peakCapitalUsd: peakCapital,
    roi: peakCapital > 0 ? total / peakCapital : null,
    closedPositions: closed.length,
    wins,
    winRate: closed.length ? wins / closed.length : null,
    profitFactor: closed.length === 0 ? null : grossLoss > 0 ? grossWin / grossLoss : grossWin > 0 ? Infinity : null,
    trades: windowTrades,
    tokens: positions.filter((p) => p.buys + p.sells > 0).length,
    activeDays: days.size,
    maxDrawdownUsd: maxDd,
    maxDrawdownPct: peakCapital > 0 ? maxDdPct : null,
    rugExposure: windowBuyCost > 0 ? deadBuy / windowBuyCost : null,
    topTokenShare: grossTokenProfit > 0 ? bestToken / grossTokenProfit : null,
    medianHoldSecs: weightedMedian(holds),
    basisCoverage: coverage,
    flags,
    integrity: integ,
    bestPosition: sortedEp[0] && sortedEp[0].pnlUsd > 0 ? sortedEp[0] : null,
    worstPosition: sortedEp.length && sortedEp[sortedEp.length - 1].pnlUsd < 0 ? sortedEp[sortedEp.length - 1] : null,
    positions: positions.sort((a, b) => Math.abs(b.realizedUsd + b.unrealizedUsd) - Math.abs(a.realizedUsd + a.unrealizedUsd)),
    equity,
  };
}
