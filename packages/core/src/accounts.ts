import { sha256 } from "@noble/hashes/sha2.js";
import { b58encode, bytesToHex, concatBytes, utf8ToBytes } from "./bytes.js";
import { decodePayload, PAYLOAD_LEN, type CardPayload } from "./payload.js";

/**
 * Account decoders and instruction data for the `tape` program (programs/tape). Layouts are
 * Anchor/borsh: an 8-byte discriminator, then fields in declaration order.
 */
export const PROGRAM_ID = "mNhXDqQG1kTaWTRABJY3tVvP7WBg79yfxBxpa8ZtYuC";

export const disc = (ns: "global" | "account", name: string) => sha256(utf8ToBytes(`${ns}:${name}`)).slice(0, 8);

export const ACCOUNT_DISC = {
  Config: disc("account", "Config"),
  Attestor: disc("account", "Attestor"),
  Profile: disc("account", "Profile"),
  Binding: disc("account", "Binding"),
  Card: disc("account", "Card"),
};

export const CARD_SIZE = 8 + 32 + 4 + 32 + 1 + 8 + 8 + 1 + PAYLOAD_LEN;
export const CARD_PAYLOAD_OFFSET = 8 + 32 + 4 + 32 + 1 + 8 + 8 + 1;

export type AttestationMode = "dev" | "quote" | "verifier";
const MODES: AttestationMode[] = ["dev", "quote", "verifier"];

class Reader {
  o = 8;
  dv: DataView;
  constructor(public b: Uint8Array, name: keyof typeof ACCOUNT_DISC) {
    const d = ACCOUNT_DISC[name];
    for (let i = 0; i < 8; i++) if (b[i] !== d[i]) throw new Error(`not a ${name} account`);
    this.dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  }
  bytes(n: number) {
    const v = this.b.slice(this.o, this.o + n);
    this.o += n;
    return v;
  }
  pk() {
    return b58encode(this.bytes(32));
  }
  hex(n: number) {
    return bytesToHex(this.bytes(n));
  }
  u8() {
    return this.b[this.o++];
  }
  u32() {
    const v = this.dv.getUint32(this.o, true);
    this.o += 4;
    return v;
  }
  i64() {
    const v = Number(this.dv.getBigInt64(this.o, true));
    this.o += 8;
    return v;
  }
  u64() {
    const v = Number(this.dv.getBigUint64(this.o, true));
    this.o += 8;
    return v;
  }
}

export interface AttestorAccount {
  key: string;
  mode: AttestationMode;
  teeType: number;
  measurement: string;
  quoteHash: string;
  verifier: string;
  expiresAt: number;
  active: boolean;
  registeredAt: number;
  cards: number;
  bindings: number;
}

export function decodeAttestor(b: Uint8Array): AttestorAccount {
  const r = new Reader(b, "Attestor");
  return {
    key: r.pk(), mode: MODES[r.u8()], teeType: r.u8(), measurement: r.hex(48), quoteHash: r.hex(32), verifier: r.pk(),
    expiresAt: r.i64(), active: r.u8() === 1, registeredAt: r.i64(), cards: r.u64(), bindings: r.u64(),
  };
}

export interface ProfileAccount {
  id: string;
  walletCount: number;
  createdAt: number;
  cards: number;
  latestCard: string;
}

export function decodeProfile(b: Uint8Array): ProfileAccount {
  const r = new Reader(b, "Profile");
  return { id: r.hex(32), walletCount: r.u8(), createdAt: r.i64(), cards: r.u32(), latestCard: r.pk() };
}

export interface BindingAccount {
  tag: string;
  profile: string;
  boundAt: number;
  attestor: string;
}

export function decodeBinding(b: Uint8Array): BindingAccount {
  const r = new Reader(b, "Binding");
  return { tag: r.hex(32), profile: r.hex(32), boundAt: r.i64(), attestor: r.pk() };
}

export interface CardAccount {
  profile: string;
  seq: number;
  attestor: string;
  mode: AttestationMode;
  slot: number;
  publishedAt: number;
  payload: CardPayload;
  payloadBytes: Uint8Array;
}

export function decodeCard(b: Uint8Array): CardAccount {
  const r = new Reader(b, "Card");
  const profile = r.hex(32);
  const seq = r.u32();
  const attestor = r.pk();
  const mode = MODES[r.u8()];
  const slot = r.u64();
  const publishedAt = r.i64();
  r.u8(); // bump
  const payloadBytes = r.bytes(PAYLOAD_LEN);
  return { profile, seq, attestor, mode, slot, publishedAt, payload: decodePayload(payloadBytes), payloadBytes };
}

const u32le = (n: number) => {
  const b = new Uint8Array(4);
  new DataView(b.buffer).setUint32(0, n, true);
  return b;
};
const i64le = (n: number | bigint) => {
  const b = new Uint8Array(8);
  new DataView(b.buffer).setBigInt64(0, BigInt(n), true);
  return b;
};

/** Instruction data (discriminator + borsh args). */
export const ixData = {
  initialize: () => disc("global", "initialize"),
  registerAttestorDev: () => disc("global", "register_attestor_dev"),
  registerAttestorQuote: (teeType: number, measurement: Uint8Array, quoteHash: Uint8Array, expiresAt: number | bigint) =>
    concatBytes(disc("global", "register_attestor_quote"), new Uint8Array([teeType]), measurement, quoteHash, i64le(expiresAt)),
  setAttestorActive: (active: boolean) => concatBytes(disc("global", "set_attestor_active"), new Uint8Array([active ? 1 : 0])),
  bind: (tag: Uint8Array, profileId: Uint8Array) => concatBytes(disc("global", "bind"), tag, profileId),
  publish: (profileId: Uint8Array, seq: number, payload: Uint8Array) =>
    concatBytes(disc("global", "publish"), profileId, u32le(seq), u32le(payload.length), payload),
};

export const SEEDS = {
  config: [utf8ToBytes("config")],
  attestor: (key: Uint8Array) => [utf8ToBytes("attestor"), key],
  profile: (id: Uint8Array) => [utf8ToBytes("profile"), id],
  binding: (tag: Uint8Array) => [utf8ToBytes("binding"), tag],
  card: (profileId: Uint8Array, seq: number) => [utf8ToBytes("card"), profileId, u32le(seq)],
};
