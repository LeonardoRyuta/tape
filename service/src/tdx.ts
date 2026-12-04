import { bytesToHex, concatBytes, pubkeyBytes, sha256Bytes } from "@tape/core";

/**
 * report_data for the attestor key: the 32-byte ed25519 public key, then a 32-byte domain tag.
 * (Solana Confidential Compute puts the workload key in the same first 32 bytes.)
 */
export function reportDataFor(attestor: string): Uint8Array {
  return concatBytes(pubkeyBytes(attestor), sha256Bytes("tape/attestor/v1"));
}

/**
 * Fields of a TDX v4 quote: a 48-byte header, then the 584-byte TD report body.
 * Body offsets (Intel TDX DCAP): MRTD 136, RTMR0..3 at 328/376/424/472, REPORTDATA 520.
 * Reads the fields only; Intel's signature chain is checked by a DCAP verifier.
 */
export function parseTdxQuote(quote: Uint8Array) {
  const at = (off: number, len: number) => bytesToHex(quote.slice(48 + off, 48 + off + len));
  if (quote.length < 48 + 584) throw new Error(`TDX quote too short (${quote.length} bytes)`);
  const version = quote[0] | (quote[1] << 8);
  if (version !== 4) throw new Error(`unsupported quote version ${version} (expected 4)`);
  return { version, mrtd: at(136, 48), rtmr0: at(328, 48), rtmr1: at(376, 48), rtmr2: at(424, 48), rtmr3: at(472, 48), reportData: at(520, 64) };
}
