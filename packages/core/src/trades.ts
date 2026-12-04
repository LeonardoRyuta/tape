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
  return [...trades].sort((x, y) => x.ts - y.ts || (x.tx < y.tx ? -1 : x.tx > y.tx ? 1 : 0) || (x.id < y.id ? -1 : x.id > y.id ? 1 : 0));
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
