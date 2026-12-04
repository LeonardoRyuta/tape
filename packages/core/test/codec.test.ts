import { test } from "node:test";
import assert from "node:assert/strict";
import { ed25519 } from "@noble/curves/ed25519.js";
import {
  b58encode, bytesToHex, decodePayload, encodePayload, PAYLOAD_LEN, sig2, toPayload, score, ownershipMessage, verifyOwnership,
  walletCommitment, walletTag, newProfileId, sortWallets, evidenceRootHex, checkEvidence, deriveInput, sha256Hex, utf8ToBytes,
  engineHash, type Challenge, type Evidence, SOL_MINT, DAY,
} from "../src/index.js";
import { writeFileSync, mkdirSync } from "node:fs";

const keypair = (seed: number) => {
  const sk = new Uint8Array(32).fill(seed);
  return { sk, pk: ed25519.getPublicKey(sk), address: b58encode(ed25519.getPublicKey(sk)) };
};

test("sig2 rounds to two significant figures", () => {
  assert.equal(sig2(48213.17), 48000);
  assert.equal(sig2(-1234), -1200);
  assert.equal(sig2(0.0456), 0.046);
  assert.equal(sig2(7), 7);
  assert.equal(sig2(0), 0);
  assert.equal(sig2(99.6), 100);
});

function sampleCard() {
  const s = score({ trades: [], windowStart: 1_700_000_000, windowEnd: 1_700_000_000 + 30 * DAY, marks: {}, walletCount: 2 });
  s.realizedPnlUsd = 48213.17;
  s.unrealizedPnlUsd = -1234.5;
  s.peakCapitalUsd = 20510;
  s.roi = 2.2905;
  s.winRate = 0.613;
  s.closedPositions = 137;
  s.trades = 911;
  s.tokens = 88;
  s.profitFactor = 2.4567;
  s.maxDrawdownUsd = 8123;
  s.maxDrawdownPct = 0.396;
  s.rugExposure = 0.123;
  s.topTokenShare = 0.31;
  s.medianHoldSecs = 5400;
  s.basisCoverage = 0.956;
  s.activeDays = 27;
  return s;
}

const META = {
  attestor: keypair(9).address,
  commitment: "11".repeat(32),
  handle: "@trader",
  issuedAt: 1_700_000_000 + 30 * DAY + 5,
  evidenceRoot: "22".repeat(32),
  reportHash: "33".repeat(32),
  engineHash: "44".repeat(32),
  profileId: "55".repeat(32),
  boundSince: 1_699_000_000,
};

test("payload round-trips and is rounded for privacy", () => {
  const p = toPayload(sampleCard(), META);
  assert.equal(p.realizedPnlUsd, 48000);
  assert.equal(p.unrealizedPnlUsd, -1200);
  assert.equal(p.winRateBps, 6000, "5-point steps");
  assert.equal(p.closedPositions, 140);
  assert.equal(p.trades, 910);
  assert.equal(p.roiBps, 23000);
  assert.equal(p.profitFactorX100, 250);
  const bytes = encodePayload(p);
  assert.equal(bytes.length, PAYLOAD_LEN);
  assert.deepEqual(decodePayload(bytes), p);
});

test("n/a values survive the codec", () => {
  const s = score({ trades: [], windowStart: 1, windowEnd: 2, marks: {}, walletCount: 1 });
  const p = toPayload(s, META);
  const d = decodePayload(encodePayload(p));
  assert.equal(d.roiBps, null);
  assert.equal(d.winRateBps, null);
  assert.equal(d.profitFactorX100, null);
  assert.equal(d.medianHoldSecs, null);
});

test("golden payload fixture for the Rust decoder", () => {
  const bytes = encodePayload(toPayload(sampleCard(), META));
  mkdirSync(new URL("./fixtures/", import.meta.url), { recursive: true });
  const path = new URL("./fixtures/payload_v1.hex", import.meta.url);
  writeFileSync(path, bytesToHex(bytes) + "\n");
});

test("commitment is order independent and salt dependent", () => {
  const a = keypair(1).address, b = keypair(2).address;
  const salt = "ab".repeat(32);
  assert.equal(walletCommitment(salt, [a, b]), walletCommitment(salt, [b, a]));
  assert.notEqual(walletCommitment(salt, [a, b]), walletCommitment("cd".repeat(32), [a, b]));
  assert.deepEqual(sortWallets([b, a, b]).length, 2);
});

test("wallet tags and profile ids depend on the enclave secret", () => {
  const a = keypair(1).address, b = keypair(2).address;
  const s1 = new Uint8Array(32).fill(7), s2 = new Uint8Array(32).fill(8);
  assert.equal(walletTag(s1, a), walletTag(s1, a));
  assert.notEqual(walletTag(s1, a), walletTag(s2, a));
  assert.notEqual(walletTag(s1, a), walletTag(s1, b));
  assert.equal(newProfileId(s1, [a, b]), newProfileId(s1, [b, a]));
});

test("ownership proofs bind wallet, session and attestor", () => {
  const w = keypair(3);
  const now = Date.parse("2026-12-05T00:00:00Z");
  const c: Challenge = { domain: "tape.test", sessionId: "s1", attestor: keypair(9).address, issuedAt: "2026-12-05T00:00:00Z", expiresAt: "2026-12-05T00:10:00Z" };
  const sig = ed25519.sign(utf8ToBytes(ownershipMessage(c, w.address)), w.sk);
  assert.deepEqual(verifyOwnership(c, { wallet: w.address, signature: b58encode(sig) }, now), { ok: true });
  // Wrong session
  assert.equal(verifyOwnership({ ...c, sessionId: "s2" }, { wallet: w.address, signature: b58encode(sig) }, now).ok, false);
  // Another wallet claiming the signature
  assert.equal(verifyOwnership(c, { wallet: keypair(4).address, signature: b58encode(sig) }, now).ok, false);
  // Expired
  assert.equal(verifyOwnership(c, { wallet: w.address, signature: b58encode(sig) }, now + 11 * 60_000).ok, false);
  // Message is plain ASCII (Ledger off-chain signing)
  assert.match(ownershipMessage(c, w.address), /^[\x20-\x7e\n]+$/);
});

test("evidence root and derivation reproduce the engine input", () => {
  const w = keypair(5).address;
  const t0 = 1_790_000_000;
  const tradesBody = JSON.stringify({
    data: [
      { id: "x1", attributes: { pool_address: "p", pool_dex: "d", block_timestamp: new Date(t0 * 1000).toISOString(), tx_hash: "h1", tx_from_address: w, from_token_address: SOL_MINT, to_token_address: "MintA", from_token_amount: "1", to_token_amount: "1000", price_from_in_usd: "100", price_to_in_usd: "0.1", volume_in_usd: "100", is_anomalous: false } },
      { id: "x2", attributes: { pool_address: "p", pool_dex: "d", block_timestamp: new Date((t0 + 60) * 1000).toISOString(), tx_hash: "h2", tx_from_address: w, from_token_address: "MintA", to_token_address: SOL_MINT, from_token_amount: "1000", to_token_amount: "2", price_from_in_usd: "0.2", price_to_in_usd: "100", volume_in_usd: "200", is_anomalous: false } },
      { id: "x3", attributes: { pool_address: "p", pool_dex: "d", block_timestamp: new Date((t0 + 90) * 1000).toISOString(), tx_hash: "h3", tx_from_address: "SomeoneElse111111111111111111111111111111111", from_token_address: SOL_MINT, to_token_address: "MintA", from_token_amount: "1", to_token_amount: "1", price_from_in_usd: "100", price_to_in_usd: "100", volume_in_usd: "100", is_anomalous: false } },
    ],
    meta: { next_cursor: null },
  });
  const priceBody = JSON.stringify({ data: { attributes: { token_prices: { MintA: "0.2" }, total_reserve_in_usd: { MintA: "50000" }, last_trade_timestamp: { MintA: t0 + 100 } } } });
  const ev: Evidence[] = [
    { id: "e0", kind: "trades", url: "u0", fetchedAt: "f", status: 200, body: tradesBody, bodySha256: sha256Hex(tradesBody), params: { wallet: w }, route: "fixture" },
    { id: "e1", kind: "price", url: "u1", fetchedAt: "f", status: 200, body: priceBody, bodySha256: sha256Hex(priceBody), params: { mints: "MintA" }, route: "fixture" },
  ];
  const root = evidenceRootHex(ev);
  assert.equal(checkEvidence(ev, root).ok, true);
  const tampered = ev.map((e) => (e.id === "e1" ? { ...e, body: e.body.replace("0.2", "9.9") } : e));
  assert.deepEqual(checkEvidence(tampered, root).badBodies, ["e1"]);

  const input = deriveInput(ev, { wallets: [w], windowStart: t0 - 10, windowEnd: t0 + 1000 });
  assert.equal(input.trades.length, 2, "trades signed by another address are ignored");
  const s = score(input);
  assert.ok(Math.abs(s.realizedPnlUsd - 100) < 1e-9);
  assert.equal(input.marks.MintA.reserveUsd, 50000);
  assert.throws(() => deriveInput(ev, { wallets: [keypair(6).address], windowStart: 0, windowEnd: 1 }), /outside this card/);
});

test("engine hash is stable", () => {
  assert.equal(engineHash(), engineHash());
  assert.match(engineHash(), /^[0-9a-f]{64}$/);
});
