import { b58decode, b58encode, bytesToHex, hexToBytes } from "./bytes.js";
import type { Scorecard } from "./engine.js";

/**
 * The public scorecard, as signed by the attestor and stored onchain. Fixed layout, little
 * endian, 328 bytes. The Rust program decodes exactly this layout (programs/tape/src/payload.rs).
 *
 * Numbers are rounded before they are published (dollar figures and counts to two
 * significant figures, win rate to 5 points, shares to whole percent), so a card cannot be
 * matched to a wallet by searching PnL leaderboards for an exact figure. The
 * trader's private report keeps the exact values; its hash is in `reportHash`.
 */
export const PAYLOAD_VERSION = 1;
export const PAYLOAD_LEN = 328;

export const NA_I32 = -2147483648; // i32::MIN
export const NA_U16 = 0xffff;
export const NA_U32 = 0xffffffff;
/** profit factor sentinel for "no losing positions" */
export const PF_INFINITE = 0xfffffffe;

export interface CardPayload {
  version: number;
  attestor: string;
  commitment: string; // hex, 32 bytes
  handle: string; // self-declared, up to 32 bytes utf8
  windowStart: number;
  windowEnd: number;
  issuedAt: number;
  walletCount: number;
  flags: number;
  realizedPnlUsd: number; // whole USD
  unrealizedPnlUsd: number;
  peakCapitalUsd: number;
  roiBps: number | null;
  winRateBps: number | null;
  closedPositions: number;
  trades: number;
  tokens: number;
  profitFactorX100: number | null | "inf";
  maxDrawdownUsd: number;
  maxDrawdownBps: number | null;
  rugExposureBps: number | null;
  topTokenShareBps: number | null;
  medianHoldSecs: number | null;
  basisCoverageBps: number | null;
  activeDays: number;
  evidenceRoot: string; // hex
  reportHash: string; // hex
  engineHash: string; // hex
  /** Stable id of the trader's profile: the set of wallets bound to them (see binding.ts). */
  profileId: string; // hex
  /** When the earliest of the card's wallets was first bound to this profile (unix seconds). */
  boundSince: number;
}

const OFF = {
  version: 0, attestor: 1, commitment: 33, handle: 65, windowStart: 97, windowEnd: 105, issuedAt: 113,
  walletCount: 121, flags: 122, realized: 124, unrealized: 132, peakCapital: 140, roi: 148, winRate: 152,
  closed: 154, trades: 158, tokens: 162, pf: 166, maxDd: 170, maxDdBps: 178, rug: 180, top: 182, hold: 184,
  coverage: 188, activeDays: 190, evidenceRoot: 192, reportHash: 224, engineHash: 256, profileId: 288, boundSince: 320,
} as const;

/** Round to two significant figures (0 stays 0, sign kept). */
export function sig2(x: number): number {
  if (!Number.isFinite(x) || x === 0) return 0;
  const mag = Math.pow(10, Math.floor(Math.log10(Math.abs(x))) - 1);
  return Math.round(x / mag) * mag;
}

const clampInt = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, Math.round(x)));
const bps = (x: number | null, max = 65534) => (x === null || !Number.isFinite(x) ? null : clampInt(x * 10_000, 0, max));

/** Public, rounded view of a scorecard. */
export function toPayload(
  s: Scorecard,
  meta: {
    attestor: string; commitment: string; handle: string; issuedAt: number; evidenceRoot: string; reportHash: string;
    engineHash: string; profileId: string; boundSince: number; extraFlags?: number;
  },
): CardPayload {
  const handleBytes = new TextEncoder().encode(meta.handle);
  if (handleBytes.length > 32) throw new Error("handle is longer than 32 bytes");
  return {
    version: PAYLOAD_VERSION,
    attestor: meta.attestor,
    commitment: meta.commitment,
    handle: meta.handle,
    windowStart: s.windowStart,
    windowEnd: s.windowEnd,
    issuedAt: meta.issuedAt,
    walletCount: Math.min(255, s.walletCount),
    flags: (s.flags | (meta.extraFlags ?? 0)) & 0xffff,
    realizedPnlUsd: sig2(s.realizedPnlUsd),
    unrealizedPnlUsd: sig2(s.unrealizedPnlUsd),
    peakCapitalUsd: sig2(s.peakCapitalUsd),
    roiBps: s.roi === null ? null : clampInt(sig2(s.roi * 10_000), -2147483647, 2147483647),
    // Win rate in 5-point steps, and only with a meaningful sample.
    winRateBps: s.winRate === null || s.closedPositions < 10 ? null : clampInt(Math.round(s.winRate * 20) * 500, 0, 10_000),
    closedPositions: sig2(s.closedPositions),
    trades: sig2(s.trades),
    tokens: sig2(s.tokens),
    profitFactorX100:
      s.profitFactor === null ? null : s.profitFactor === Infinity ? "inf" : clampInt(sig2(s.profitFactor * 100), 0, PF_INFINITE - 1),
    maxDrawdownUsd: sig2(s.maxDrawdownUsd),
    maxDrawdownBps: s.maxDrawdownPct === null ? null : bps(sig2(s.maxDrawdownPct)),
    rugExposureBps: s.rugExposure === null ? null : Math.round(s.rugExposure * 100) * 100,
    topTokenShareBps: s.topTokenShare === null ? null : Math.round(s.topTokenShare * 100) * 100,
    medianHoldSecs: s.medianHoldSecs === null ? null : sig2(s.medianHoldSecs),
    basisCoverageBps: s.basisCoverage === null ? null : Math.round(s.basisCoverage * 100) * 100,
    activeDays: sig2(s.activeDays),
    evidenceRoot: meta.evidenceRoot,
    reportHash: meta.reportHash,
    engineHash: meta.engineHash,
    profileId: meta.profileId,
    boundSince: meta.boundSince,
  };
}

export function encodePayload(p: CardPayload): Uint8Array {
  const b = new Uint8Array(PAYLOAD_LEN);
  const dv = new DataView(b.buffer);
  const put = (off: number, bytes: Uint8Array, len: number) => {
    if (bytes.length !== len) throw new Error(`field at ${off} must be ${len} bytes`);
    b.set(bytes, off);
  };
  b[OFF.version] = p.version;
  put(OFF.attestor, b58decode(p.attestor), 32);
  put(OFF.commitment, hexToBytes(p.commitment), 32);
  const h = new TextEncoder().encode(p.handle);
  if (h.length > 32) throw new Error("handle too long");
  b.set(h, OFF.handle);
  dv.setBigInt64(OFF.windowStart, BigInt(p.windowStart), true);
  dv.setBigInt64(OFF.windowEnd, BigInt(p.windowEnd), true);
  dv.setBigInt64(OFF.issuedAt, BigInt(p.issuedAt), true);
  b[OFF.walletCount] = p.walletCount;
  dv.setUint16(OFF.flags, p.flags, true);
  dv.setBigInt64(OFF.realized, BigInt(Math.round(p.realizedPnlUsd)), true);
  dv.setBigInt64(OFF.unrealized, BigInt(Math.round(p.unrealizedPnlUsd)), true);
  dv.setBigUint64(OFF.peakCapital, BigInt(Math.max(0, Math.round(p.peakCapitalUsd))), true);
  dv.setInt32(OFF.roi, p.roiBps ?? NA_I32, true);
  dv.setUint16(OFF.winRate, p.winRateBps ?? NA_U16, true);
  dv.setUint32(OFF.closed, p.closedPositions, true);
  dv.setUint32(OFF.trades, p.trades, true);
  dv.setUint32(OFF.tokens, p.tokens, true);
  dv.setUint32(OFF.pf, p.profitFactorX100 === null ? NA_U32 : p.profitFactorX100 === "inf" ? PF_INFINITE : p.profitFactorX100, true);
  dv.setBigUint64(OFF.maxDd, BigInt(Math.max(0, Math.round(p.maxDrawdownUsd))), true);
  dv.setUint16(OFF.maxDdBps, p.maxDrawdownBps ?? NA_U16, true);
  dv.setUint16(OFF.rug, p.rugExposureBps ?? NA_U16, true);
  dv.setUint16(OFF.top, p.topTokenShareBps ?? NA_U16, true);
  dv.setUint32(OFF.hold, p.medianHoldSecs ?? NA_U32, true);
  dv.setUint16(OFF.coverage, p.basisCoverageBps ?? NA_U16, true);
  dv.setUint16(OFF.activeDays, p.activeDays, true);
  put(OFF.evidenceRoot, hexToBytes(p.evidenceRoot), 32);
  put(OFF.reportHash, hexToBytes(p.reportHash), 32);
  put(OFF.engineHash, hexToBytes(p.engineHash), 32);
  put(OFF.profileId, hexToBytes(p.profileId), 32);
  dv.setBigInt64(OFF.boundSince, BigInt(p.boundSince), true);
  return b;
}

export function decodePayload(b: Uint8Array): CardPayload {
  if (b.length < PAYLOAD_LEN) throw new Error(`payload is ${b.length} bytes, expected ${PAYLOAD_LEN}`);
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const hx = (off: number) => bytesToHex(b.slice(off, off + 32));
  const u16 = (off: number) => dv.getUint16(off, true);
  const u32 = (off: number) => dv.getUint32(off, true);
  const na16 = (v: number) => (v === NA_U16 ? null : v);
  const na32 = (v: number) => (v === NA_U32 ? null : v);
  const handleRaw = b.slice(OFF.handle, OFF.handle + 32);
  const end = handleRaw.indexOf(0);
  const roi = dv.getInt32(OFF.roi, true);
  const pf = u32(OFF.pf);
  return {
    version: b[OFF.version],
    attestor: b58encode(b.slice(OFF.attestor, OFF.attestor + 32)),
    commitment: hx(OFF.commitment),
    handle: new TextDecoder().decode(end < 0 ? handleRaw : handleRaw.slice(0, end)),
    windowStart: Number(dv.getBigInt64(OFF.windowStart, true)),
    windowEnd: Number(dv.getBigInt64(OFF.windowEnd, true)),
    issuedAt: Number(dv.getBigInt64(OFF.issuedAt, true)),
    walletCount: b[OFF.walletCount],
    flags: u16(OFF.flags),
    realizedPnlUsd: Number(dv.getBigInt64(OFF.realized, true)),
    unrealizedPnlUsd: Number(dv.getBigInt64(OFF.unrealized, true)),
    peakCapitalUsd: Number(dv.getBigUint64(OFF.peakCapital, true)),
    roiBps: roi === NA_I32 ? null : roi,
    winRateBps: na16(u16(OFF.winRate)),
    closedPositions: u32(OFF.closed),
    trades: u32(OFF.trades),
    tokens: u32(OFF.tokens),
    profitFactorX100: pf === NA_U32 ? null : pf === PF_INFINITE ? "inf" : pf,
    maxDrawdownUsd: Number(dv.getBigUint64(OFF.maxDd, true)),
    maxDrawdownBps: na16(u16(OFF.maxDdBps)),
    rugExposureBps: na16(u16(OFF.rug)),
    topTokenShareBps: na16(u16(OFF.top)),
    medianHoldSecs: na32(u32(OFF.hold)),
    basisCoverageBps: na16(u16(OFF.coverage)),
    activeDays: u16(OFF.activeDays),
    evidenceRoot: hx(OFF.evidenceRoot),
    reportHash: hx(OFF.reportHash),
    engineHash: hx(OFF.engineHash),
    profileId: hx(OFF.profileId),
    boundSince: Number(dv.getBigInt64(OFF.boundSince, true)),
  };
}
