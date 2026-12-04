/**
 * A swap made by one of the trader's wallets, normalised from CoinGecko's
 * GET /onchain/networks/solana/wallets/{address}/trades response.
 */
export interface Trade {
  id: string;
  wallet: string;
  ts: number; // unix seconds
  tx: string;
  pool: string;
  dex: string;
  fromMint: string;
  toMint: string;
  fromAmount: number;
  toAmount: number;
  fromPriceUsd: number;
  toPriceUsd: number;
  volumeUsd: number;
  anomalous: boolean;
}

/** One item of CoinGecko's wallet trades `data` array. */
export interface CgWalletTrade {
  id: string;
  type?: string;
  attributes: {
    pool_address: string;
    pool_dex: string;
    block_number?: number;
    block_timestamp: string;
    tx_hash: string;
    tx_from_address: string;
    kind?: string;
    from_token_address: string;
    to_token_address: string;
    from_token_amount: string;
    to_token_amount: string;
    price_from_in_usd: string | null;
    price_to_in_usd: string | null;
    volume_in_usd: string | null;
    is_anomalous?: boolean;
  };
}

const num = (s: string | null | undefined): number => {
  if (s === null || s === undefined || s === "") return NaN;
  const n = Number(s);
  return Number.isFinite(n) ? n : NaN;
};

export function parseCgTrade(item: CgWalletTrade, wallet: string): Trade {
  const a = item.attributes;
  return {
    id: item.id,
    wallet,
    ts: Math.floor(Date.parse(a.block_timestamp) / 1000),
    tx: a.tx_hash,
    pool: a.pool_address,
    dex: a.pool_dex,
    fromMint: a.from_token_address,
    toMint: a.to_token_address,
    fromAmount: num(a.from_token_amount),
    toAmount: num(a.to_token_amount),
    fromPriceUsd: num(a.price_from_in_usd),
    toPriceUsd: num(a.price_to_in_usd),
    volumeUsd: num(a.volume_in_usd),
    anomalous: a.is_anomalous === true,
  };
}

/** Sort by time, then transaction, then id, so every run sees the same order. */
export function sortTrades(trades: Trade[]): Trade[] {
  return [...trades].sort(
    (x, y) => x.ts - y.ts || (x.tx < y.tx ? -1 : x.tx > y.tx ? 1 : 0) || legIndex(x.id) - legIndex(y.id) || (x.id < y.id ? -1 : x.id > y.id ? 1 : 0),
  );
}

/** The same swap can be returned twice (overlapping windows, two pools in one tx): keep one per id. */
export function dedupeTrades(trades: Trade[]): Trade[] {
  const seen = new Set<string>();
  const out: Trade[] = [];
  for (const t of trades) {
    if (seen.has(t.id)) continue;
    seen.add(t.id);
    out.push(t);
  }
  return out;
}

/** Position of a leg inside its transaction, from CoinGecko's id `solana_{block}_{tx}_{index}_{ts}`. */
export function legIndex(id: string): number {
  const parts = id.split("_");
  const n = Number(parts[parts.length - 2]);
  return Number.isFinite(n) ? n : 0;
}

/**
 * Aggregator routes arrive as several legs of one transaction (SOL -> A -> B, or one swap
 * split across pools). What the trader did is the net flow: SOL out, B in. Legs of one
 * wallet's transaction are netted per token; tokens whose net flow is under 2% of what passed
 * through are routing hops (and leftover dust) and disappear. If one token goes out and one
 * comes in, the legs become a single swap. Anything more complex keeps its legs, in order.
 */
export function netTransactions(trades: Trade[], isQuote: (mint: string) => boolean): { trades: Trade[]; collapsed: number } {
  const groups = new Map<string, Trade[]>();
  for (const t of trades) {
    const k = `${t.wallet}|${t.tx}`;
    const g = groups.get(k);
    if (g) g.push(t);
    else groups.set(k, [t]);
  }
  const out: Trade[] = [];
  let collapsed = 0;
  for (const legs of groups.values()) {
    if (legs.length === 1) {
      out.push(legs[0]);
      continue;
    }
    legs.sort((a, b) => legIndex(a.id) - legIndex(b.id));
    const net = new Map<string, number>();
    const through = new Map<string, number>();
    const priceOut = new Map<string, number>();
    const priceIn = new Map<string, number>();
    const volOut = new Map<string, number>();
    for (const l of legs) {
      net.set(l.fromMint, (net.get(l.fromMint) ?? 0) - l.fromAmount);
      net.set(l.toMint, (net.get(l.toMint) ?? 0) + l.toAmount);
      through.set(l.fromMint, Math.max(through.get(l.fromMint) ?? 0, l.fromAmount));
      through.set(l.toMint, Math.max(through.get(l.toMint) ?? 0, l.toAmount));
      if (!priceOut.has(l.fromMint)) priceOut.set(l.fromMint, l.fromPriceUsd);
      priceIn.set(l.toMint, l.toPriceUsd);
      volOut.set(l.fromMint, (volOut.get(l.fromMint) ?? 0) + (Number.isFinite(l.volumeUsd) ? l.volumeUsd : 0));
    }
    const real = [...net.entries()].filter(([m, v]) => Math.abs(v) > 0.02 * (through.get(m) ?? 0));
    const outs = real.filter(([, v]) => v < 0);
    const ins = real.filter(([, v]) => v > 0);
    if (outs.length === 1 && ins.length === 1) {
      const [from, fv] = outs[0];
      const [to, tv] = ins[0];
      const cashSide = isQuote(from) || isQuote(to);
      out.push({
        ...legs[0],
        fromMint: from,
        toMint: to,
        fromAmount: -fv,
        toAmount: tv,
        fromPriceUsd: priceOut.get(from) ?? NaN,
        toPriceUsd: priceIn.get(to) ?? NaN,
        // Value of what was spent: the legs that spent `from`, scaled to the net amount.
        volumeUsd: (volOut.get(from) ?? NaN) * Math.min(1, -fv / Math.max(-fv, legs.filter((l) => l.fromMint === from).reduce((s, l) => s + l.fromAmount, 0))),
        // A mispriced leg does not matter when the swap is valued on its cash side.
        anomalous: cashSide ? false : legs.some((l) => l.anomalous),
      });
      collapsed += legs.length - 1;
    } else if (real.length === 0) {
      collapsed += legs.length; // a closed loop (arbitrage or a round trip inside one transaction)
    } else {
      out.push(...legs);
    }
  }
  return { trades: out, collapsed };
}
