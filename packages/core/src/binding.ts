import { hmac } from "@noble/hashes/hmac.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex, concatBytes, hexToBytes, pubkeyBytes, utf8ToBytes } from "./bytes.js";

/**
 * Identity without addresses.
 *
 * - commitment: sha256 over a random salt and the sorted wallet keys. Only the trader holds
 *   the salt, so the commitment reveals nothing, but the trader can later open it to anyone
 *   (a fund, a DAO) to prove exactly which wallets a card covers.
 * - wallet tag: HMAC-SHA256 of the address under a secret that exists only inside the
 *   enclave. The same wallet always gives the same tag, so the program can refuse to bind a
 *   wallet to two profiles, but nobody outside the enclave can compute a tag from an address.
 * - profile id: the tag-derived id of a trader's profile. Wallets can be added to a profile,
 *   never removed, and every new card must cover all of them.
 */

const COMMITMENT_DOMAIN = utf8ToBytes("tape/commitment/v1");

export function sortWallets(wallets: string[]): string[] {
  const uniq = [...new Set(wallets)];
  return uniq.sort((a, b) => {
    const x = pubkeyBytes(a);
    const y = pubkeyBytes(b);
    for (let i = 0; i < 32; i++) if (x[i] !== y[i]) return x[i] - y[i];
    return 0;
  });
}

export function walletCommitment(saltHex: string, wallets: string[]): string {
  const salt = hexToBytes(saltHex);
  if (salt.length !== 32) throw new Error("salt must be 32 bytes");
  const keys = sortWallets(wallets).map(pubkeyBytes);
  return bytesToHex(sha256(concatBytes(COMMITMENT_DOMAIN, salt, ...keys)));
}

export function walletTag(secret: Uint8Array, wallet: string): string {
  return bytesToHex(hmac(sha256, secret, concatBytes(utf8ToBytes("tape/wallet/v1:"), pubkeyBytes(wallet))));
}

/** A new profile's id: derived from the tag of its first (lowest) wallet, so it is stable and private. */
export function newProfileId(secret: Uint8Array, wallets: string[]): string {
  const first = sortWallets(wallets)[0];
  return bytesToHex(hmac(sha256, secret, concatBytes(utf8ToBytes("tape/profile/v1:"), hexToBytes(walletTag(secret, first)))));
}

export function randomSaltHex(): string {
  return bytesToHex(crypto.getRandomValues(new Uint8Array(32)));
}

/**
 * Demo namespace: cards built from public wallets without an ownership proof. Tags and
 * profile ids here never collide with real ones, so a demo never blocks the real owner.
 */
export function demoTag(secret: Uint8Array, wallet: string): string {
  return bytesToHex(hmac(sha256, secret, concatBytes(utf8ToBytes("tape/demo-wallet/v1:"), pubkeyBytes(wallet))));
}

export function demoProfileId(secret: Uint8Array, wallets: string[]): string {
  return bytesToHex(hmac(sha256, secret, concatBytes(utf8ToBytes("tape/demo-profile/v1:"), hexToBytes(demoTag(secret, sortWallets(wallets)[0])))));
}
