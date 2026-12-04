import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex, concatBytes, utf8ToBytes } from "./bytes.js";
import { sha256Hex } from "./bytes.js";

/**
 * One raw CoinGecko response the scorecard was computed from. The body is kept verbatim so
 * the trader (or anyone they share the bundle with) can re-hash it, rebuild the engine input
 * and get the same card. Bodies contain wallet addresses, so they stay in the trader's
 * private bundle; only the Merkle root goes onchain.
 */
export type EvidenceKind = "trades" | "price" | "ohlcv" | "pnl";

export interface Evidence {
  id: string; // e0, e1, ...
  kind: EvidenceKind;
  url: string; // never contains an API key
  fetchedAt: string; // ISO
  status: number;
  bodySha256: string;
  body: string;
  /** What was asked for, so the response can be interpreted without parsing the URL. */
  params: Record<string, string>;
  route: "pro" | "x402" | "fixture";
}

export type EvidenceHeader = Omit<Evidence, "body">;

export function evidenceLeaf(e: Pick<Evidence, "id" | "url" | "fetchedAt" | "bodySha256">): Uint8Array {
  return sha256(concatBytes(new Uint8Array([0]), utf8ToBytes(JSON.stringify([e.id, e.url, e.fetchedAt, e.bodySha256]))));
}

export function merkleRoot(leaves: Uint8Array[]): Uint8Array {
  if (!leaves.length) return new Uint8Array(32);
  let level = leaves;
  while (level.length > 1) {
    const next: Uint8Array[] = [];
    for (let i = 0; i < level.length; i += 2) {
      next.push(i + 1 < level.length ? sha256(concatBytes(new Uint8Array([1]), level[i], level[i + 1])) : level[i]);
    }
    level = next;
  }
  return level[0];
}

export function evidenceRootHex(items: Array<Pick<Evidence, "id" | "url" | "fetchedAt" | "bodySha256">>): string {
  return bytesToHex(merkleRoot(items.map(evidenceLeaf)));
}

export function checkEvidence(items: Evidence[], expectedRoot: string): { ok: boolean; badBodies: string[]; root: string } {
  const badBodies = items.filter((e) => sha256Hex(e.body) !== e.bodySha256).map((e) => e.id);
  const root = evidenceRootHex(items);
  return { ok: badBodies.length === 0 && root === expectedRoot.toLowerCase(), badBodies, root };
}
