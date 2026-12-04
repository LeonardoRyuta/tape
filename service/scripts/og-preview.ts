/** Render share images for a few synthetic cards to service/data/og-*.png (design check). */
import { mkdirSync, writeFileSync } from "node:fs";
import { decodePayload, encodePayload, FLAG, type CardAccount, type CardPayload } from "@tape/core";
import { renderOg } from "../src/og.js";
const base: CardPayload = {
  version: 1, attestor: "93f6LHFzJZ75uGtHHLLFKPuzPgsbphuPsYdP7S9S9iMH", commitment: "11".repeat(32), handle: "@solsniper", windowStart: 1_790_000_000, windowEnd: 1_790_000_000 + 90 * 86400,
  issuedAt: 1_790_000_000 + 90 * 86400, walletCount: 2, flags: 0, realizedPnlUsd: 48000, unrealizedPnlUsd: -1200, peakCapitalUsd: 20000, roiBps: 23000, winRateBps: 6000,
  closedPositions: 140, trades: 910, tokens: 88, profitFactorX100: 250, maxDrawdownUsd: 8100, maxDrawdownBps: 4000, rugExposureBps: 1200, topTokenShareBps: 3100,
  medianHoldSecs: 5400, basisCoverageBps: 9600, activeDays: 27, evidenceRoot: "22".repeat(32), reportHash: "33".repeat(32), engineHash: "44".repeat(32), profileId: "55".repeat(32), boundSince: 1_789_000_000,
};
mkdirSync("data", { recursive: true });
const mk = (p: Partial<CardPayload>, mode: CardAccount["mode"]): CardAccount => {
  const payload = decodePayload(encodePayload({ ...base, ...p }));
  return { profile: payload.profileId, seq: 0, attestor: payload.attestor, mode, slot: 1, publishedAt: payload.issuedAt, payload, payloadBytes: new Uint8Array() };
};
writeFileSync("data/og-tee.png", await renderOg("mNhXDqQG1kTaWTRABJY3tVvP7WBg79yfxBxpa8ZtYuC", mk({}, "quote")));
writeFileSync("data/og-demo.png", await renderOg("mNhXDqQG1kTaWTRABJY3tVvP7WBg79yfxBxpa8ZtYuC", mk({ handle: "", realizedPnlUsd: -2000, unrealizedPnlUsd: -3000, roiBps: -3900, winRateBps: 3000, maxDrawdownBps: 7300, flags: FLAG.UNPROVEN }, "dev")));
console.log("ok");
