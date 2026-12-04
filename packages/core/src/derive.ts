import type { EngineInput, Mark } from "./engine.js";
import type { Evidence } from "./evidence.js";
import { parseCgTrade, type CgWalletTrade, type Trade } from "./trades.js";

/**
 * Rebuilds the engine input from raw evidence. The enclave and the browser verifier both use
 * this, so a trader holding their bundle can re-run the exact computation offline.
 */
export function deriveInput(
  evidence: Evidence[],
  opts: { wallets: string[]; windowStart: number; windowEnd: number; truncated?: boolean },
): EngineInput {
  const trades: Trade[] = [];
  const marks: Record<string, Mark> = {};
  const closes: Record<string, Array<[number, number]>> = {};
  const walletSet = new Set(opts.wallets);
  for (const e of evidence) {
    if (e.status !== 200) continue;
    const j = JSON.parse(e.body);
    if (e.kind === "trades") {
      const w = e.params.wallet;
      if (!walletSet.has(w)) throw new Error(`evidence ${e.id} is for a wallet outside this card`);
      for (const item of (j.data ?? []) as CgWalletTrade[]) {
        // Only swaps this wallet signed.
        if (item.attributes.tx_from_address && item.attributes.tx_from_address !== w) continue;
        trades.push(parseCgTrade(item, w));
      }
    } else if (e.kind === "price") {
      const a = j.data?.attributes ?? {};
      const prices = a.token_prices ?? {};
      const reserves = a.total_reserve_in_usd ?? {};
      const last = a.last_trade_timestamp ?? {};
      for (const mint of (e.params.mints ?? "").split(",").filter(Boolean)) {
        const p = prices[mint];
        const r = reserves[mint];
        const l = last[mint];
        marks[mint] = {
          priceUsd: p === undefined || p === null ? null : Number(p),
          reserveUsd: r === undefined || r === null ? null : Number(r),
          lastTradeTs: l === undefined || l === null ? null : Number(l),
        };
      }
    } else if (e.kind === "ohlcv") {
      const mint = e.params.mint;
      const list: number[][] = j.data?.attributes?.ohlcv_list ?? [];
      closes[mint] = list.map((row) => [Number(row[0]), Number(row[4])] as [number, number]);
    }
  }
  return {
    trades,
    windowStart: opts.windowStart,
    windowEnd: opts.windowEnd,
    marks,
    closes,
    walletCount: walletSet.size,
    truncated: opts.truncated,
  };
}
