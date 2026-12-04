import { ed25519 } from "@noble/curves/ed25519.js";
import { b58decode, pubkeyBytes, utf8ToBytes } from "./bytes.js";

/**
 * Proof that the trader controls a wallet: an off-chain signature over a plain-text message
 * (Wallet Standard `signMessage`, the same mechanism as Sign In With Solana). The message
 * names the wallet, the proving session, the enclave key that will read it, and an expiry,
 * so a signature cannot be replayed for another session or handed to another attestor.
 * Signing a message is free and cannot move funds.
 */
export interface Challenge {
  domain: string;
  sessionId: string;
  attestor: string;
  issuedAt: string; // ISO
  expiresAt: string; // ISO
}

export function ownershipMessage(c: Challenge, wallet: string): string {
  return [
    `${c.domain} wants you to prove you control this Solana wallet for a Tape scorecard.`,
    "",
    "Tape reads this wallet's public swap history inside an enclave and publishes only rounded totals. Your address is never published. Signing is free and cannot move funds.",
    "",
    `Wallet: ${wallet}`,
    `Session: ${c.sessionId}`,
    `Attestor: ${c.attestor}`,
    `Issued At: ${c.issuedAt}`,
    `Expiration Time: ${c.expiresAt}`,
  ].join("\n");
}

export interface OwnershipProof {
  wallet: string;
  /** base58 ed25519 signature over ownershipMessage(challenge, wallet) */
  signature: string;
}

export function verifyOwnership(c: Challenge, p: OwnershipProof, now = Date.now()): { ok: true } | { ok: false; reason: string } {
  let pub: Uint8Array;
  let sig: Uint8Array;
  try {
    pub = pubkeyBytes(p.wallet);
    sig = b58decode(p.signature);
  } catch {
    return { ok: false, reason: "malformed wallet or signature" };
  }
  if (sig.length !== 64) return { ok: false, reason: "signature must be 64 bytes" };
  if (now > Date.parse(c.expiresAt)) return { ok: false, reason: "challenge expired" };
  if (now + 60_000 < Date.parse(c.issuedAt)) return { ok: false, reason: "challenge not yet valid" };
  const ok = ed25519.verify(sig, utf8ToBytes(ownershipMessage(c, p.wallet)), pub);
  return ok ? { ok: true } : { ok: false, reason: "signature does not match this wallet and session" };
}
