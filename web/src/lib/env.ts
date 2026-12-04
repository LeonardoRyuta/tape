import { TapeChain, type AttestorAccount, type CardAccount } from "@tape/core";

export const RPC_URL: string = import.meta.env.VITE_RPC_URL || "https://api.devnet.solana.com";
export const API_URL: string = (import.meta.env.VITE_API_URL || "http://localhost:8787").replace(/\/$/, "");
export const CLUSTER = "devnet";

export const chain = new TapeChain(RPC_URL, import.meta.env.VITE_PROGRAM_ID || undefined);

export const explorer = (kind: "address" | "tx", id: string) => `https://explorer.solana.com/${kind}/${id}?cluster=${CLUSTER}`;
export const shareUrl = (card: string) => `${API_URL}/c/${card}`;

export interface CardRow {
  address: string;
  card: CardAccount;
}

/** All cards, newest first. Cached for the session; `fresh` refetches. */
let cache: Promise<CardRow[]> | undefined;
export function allCards(fresh = false): Promise<CardRow[]> {
  if (!cache || fresh) {
    cache = chain.allCards().then((rows) => rows.sort((a, b) => b.card.publishedAt - a.card.publishedAt));
    cache.catch(() => (cache = undefined));
  }
  return cache;
}

/** The latest card of each profile: what the board ranks. */
export function latestPerProfile(rows: CardRow[]): CardRow[] {
  const best = new Map<string, CardRow>();
  for (const r of rows) {
    const cur = best.get(r.card.profile);
    if (!cur || r.card.seq > cur.card.seq) best.set(r.card.profile, r);
  }
  return [...best.values()].sort((a, b) => b.card.publishedAt - a.card.publishedAt);
}

const attestors = new Map<string, Promise<AttestorAccount | undefined>>();
export function attestorAccount(key: string) {
  if (!attestors.has(key)) attestors.set(key, chain.attestor(key));
  return attestors.get(key)!;
}
