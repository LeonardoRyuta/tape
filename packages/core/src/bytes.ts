import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex, hexToBytes, utf8ToBytes, concatBytes } from "@noble/hashes/utils.js";
import bs58 from "bs58";

export { bytesToHex, hexToBytes, utf8ToBytes, concatBytes };

export function sha256Bytes(data: string | Uint8Array): Uint8Array {
  return sha256(typeof data === "string" ? utf8ToBytes(data) : data);
}

export function sha256Hex(data: string | Uint8Array): string {
  return bytesToHex(sha256Bytes(data));
}

export function b58encode(b: Uint8Array): string {
  return bs58.encode(b);
}

export function b58decode(s: string): Uint8Array {
  return bs58.decode(s);
}

/** A Solana address as 32 bytes. Throws if it is not valid base58 of length 32. */
export function pubkeyBytes(address: string): Uint8Array {
  const b = bs58.decode(address);
  if (b.length !== 32) throw new Error(`not a 32-byte address: ${address}`);
  return b;
}

/** JSON with sorted keys, so the same object always hashes the same. Infinity becomes "Infinity". */
export function canonicalJson(v: unknown): string {
  const norm = (x: any): any => {
    if (typeof x === "number") return Number.isFinite(x) ? x : String(x);
    if (Array.isArray(x)) return x.map(norm);
    if (x && typeof x === "object") {
      const o: Record<string, any> = {};
      for (const k of Object.keys(x).sort()) if (x[k] !== undefined) o[k] = norm(x[k]);
      return o;
    }
    return x;
  };
  return JSON.stringify(norm(v));
}
