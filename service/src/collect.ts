import { DAY, QUOTE_MINTS, deriveInput, type EngineInput } from "@tape/core";
import type { CoinGecko } from "./coingecko.js";

export interface CollectOptions {
  windowStart: number;
  windowEnd: number;
  /** Extra history read before the window, only to find cost basis for tokens sold in it. */
  lookbackDays: number;
  /** Page cap per wallet per 30-day slice (300 trades a page). */
  maxPagesPerSlice: number;
  /** How many tokens get a daily price history for the drawdown curve. */
  ohlcvTop: number;
  onProgress?: (msg: string) => void;
}

export const DEFAULT_COLLECT = { lookbackDays: 60, maxPagesPerSlice: 20, ohlcvTop: 20 };

const SLICE = 30 * DAY; // CoinGecko's maximum from/to window for wallet trades

/**
 * Reads everything the engine needs from CoinGecko, recording each response as evidence:
 *  1. every swap of every wallet, in 30-day slices, paged by cursor (anomalous trades included
 *     and flagged, so Tape can count what it excludes);
 *  2. current price, pool reserve and last trade time for every token touched;
 *  3. daily closes for the largest positions held overnight (drawdown curve);
 *  4. CoinGecko's own all-time PnL per wallet, kept as a reference in the private report.
 */
export async function collect(cg: CoinGecko, wallets: string[], o: CollectOptions): Promise<{ input: EngineInput; truncated: boolean }> {
  const log = o.onProgress ?? (() => {});
  let truncated = false;
  const from = o.windowStart - o.lookbackDays * DAY;

  for (const [i, w] of wallets.entries()) {
    let slices = 0;
    let trades = 0;
    for (let a = from; a < o.windowEnd; a += SLICE) {
      const b = Math.min(a + SLICE, o.windowEnd);
      let cursor: string | null = null;
      for (let page = 0; ; page++) {
        if (page >= o.maxPagesPerSlice) {
          truncated = true;
          break;
        }
        const q: Record<string, string> = { from: String(a), to: String(b), per_page: "300", include_anomalous: "true" };
        if (cursor) q.cursor = cursor;
        const j = await cg.get("trades", `/networks/solana/wallets/${w}/trades`, q, { wallet: w, from: String(a), to: String(b), ...(cursor ? { cursor } : {}) });
        trades += j.data?.length ?? 0;
        cursor = j.meta?.next_cursor ?? null;
        if (!cursor) break;
      }
      slices++;
    }
    log(`wallet ${i + 1} of ${wallets.length}: ${trades} swaps read across ${slices} slices`);
  }

  // What did these wallets touch?
  const prelim = deriveInput(cg.evidence, { wallets, windowStart: o.windowStart, windowEnd: o.windowEnd });
  const mints = new Set<string>();
  const firstBuy = new Map<string, number>();
  const lastSell = new Map<string, number>();
  const costIn = new Map<string, number>();
  for (const t of prelim.trades) {
    if (!QUOTE_MINTS.has(t.toMint)) {
      mints.add(t.toMint);
      if (!firstBuy.has(t.toMint)) firstBuy.set(t.toMint, t.ts);
      firstBuy.set(t.toMint, Math.min(firstBuy.get(t.toMint)!, t.ts));
      const v = Number.isFinite(t.volumeUsd) ? t.volumeUsd : 0;
      costIn.set(t.toMint, (costIn.get(t.toMint) ?? 0) + v);
    }
    if (!QUOTE_MINTS.has(t.fromMint)) {
      mints.add(t.fromMint);
      lastSell.set(t.fromMint, Math.max(lastSell.get(t.fromMint) ?? 0, t.ts));
    }
  }

  const list = [...mints].sort();
  for (let i = 0; i < list.length; i += 30) {
    const batch = list.slice(i, i + 30);
    await cg.get(
      "price",
      `/simple/networks/solana/token_price/${batch.join(",")}`,
      { include_total_reserve_in_usd: "true", include_inactive_source: "true" },
      { mints: batch.join(",") },
    );
  }
  log(`priced ${list.length} tokens with pool reserves`);

  // Largest positions held across at least one day boundary get a daily price history.
  const overnight = list
    .filter((m) => (firstBuy.get(m) ?? Infinity) < o.windowEnd)
    .filter((m) => {
      const fb = firstBuy.get(m)!;
      const ls = lastSell.get(m);
      return ls === undefined || ls < fb || Math.floor(ls / DAY) > Math.floor(fb / DAY);
    })
    .sort((a, b) => (costIn.get(b) ?? 0) - (costIn.get(a) ?? 0))
    .slice(0, o.ohlcvTop);
  const days = Math.ceil((o.windowEnd - o.windowStart) / DAY) + 2;
  for (const m of overnight) {
    try {
      await cg.get("ohlcv", `/networks/solana/tokens/${m}/ohlcv/day`, { limit: String(Math.min(1000, days)), before_timestamp: String(o.windowEnd), currency: "usd" }, { mint: m });
    } catch {
      /* no OHLCV for this token: it stays held at cost on the curve */
    }
  }
  log(`daily price history for ${overnight.length} positions held overnight`);

  for (const w of wallets) {
    try {
      await cg.get("pnl", `/wallets/${w}/pnl`, { networks: "solana", per_page: "1" }, { wallet: w });
    } catch {
      /* reference only */
    }
  }

  const input = deriveInput(cg.evidence, { wallets, windowStart: o.windowStart, windowEnd: o.windowEnd, truncated });
  return { input, truncated };
}

/** CoinGecko's own all-time totals, from the reference responses. */
export function cgReference(cg: CoinGecko): Array<{ wallet: string; realizedUsd: number | null; unrealizedUsd: number | null }> {
  return cg.evidence
    .filter((e) => e.kind === "pnl" && e.status === 200)
    .map((e) => {
      const a = JSON.parse(e.body).data?.attributes ?? {};
      const n = (x: any) => (x === null || x === undefined ? null : Number(x));
      return { wallet: e.params.wallet, realizedUsd: n(a.total_realized_pnl_usd), unrealizedUsd: n(a.total_unrealized_pnl_usd) };
    });
}
