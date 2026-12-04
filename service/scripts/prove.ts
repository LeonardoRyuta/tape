/**
 * Compute (and optionally publish) a card from the command line.
 *
 *   pnpm prove --replay fixtures/demo-1.json          # no key, no network: recorded CoinGecko responses
 *   pnpm prove --demo --wallet <addr> --days 30       # live read of a public wallet (needs COINGECKO_API_KEY)
 *   pnpm prove --demo --wallet <addr> --record fixtures/x.json
 *   ... --publish                                       # also bind + publish on devnet with the dev attestor
 *
 * Without --demo, real cards need ownership signatures: use the web app.
 */
import { gunzipSync } from "node:zlib";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { parseArgs } from "node:util";
import { FLAG, TapeChain, flagNames, fmtBps, fmtDuration, fmtProfitFactor, fmtUsd, fmtDate, type Evidence } from "@tape/core";
import { CoinGecko } from "../src/coingecko.js";
import { loadIdentity } from "../src/identity.js";
import { prove } from "../src/prove.js";

const { values: a } = parseArgs({
  options: {
    wallet: { type: "string", multiple: true, default: [] },
    days: { type: "string", default: "30" },
    demo: { type: "boolean", default: false },
    replay: { type: "string" },
    record: { type: "string" },
    publish: { type: "boolean", default: false },
    handle: { type: "string", default: "" },
    out: { type: "string" },
  },
});

interface Fixture {
  kind: "tape/fixture/v1";
  note: string;
  wallets: string[];
  windowDays: number;
  windowEnd: number;
  evidence: Evidence[];
}

let wallets = a.wallet as string[];
let windowDays = Number(a.days);
let windowEnd: number | undefined;
let cg: CoinGecko;
if (a.replay) {
  const raw = readFileSync(a.replay);
  const f: Fixture = JSON.parse((a.replay.endsWith(".gz") ? gunzipSync(raw) : raw).toString("utf8"));
  wallets = f.wallets;
  windowDays = f.windowDays;
  windowEnd = f.windowEnd;
  cg = new CoinGecko({ fixture: f.evidence });
  console.log(`replaying ${f.evidence.length} recorded responses (${f.note})`);
} else {
  cg = new CoinGecko({ apiKey: process.env.COINGECKO_API_KEY });
}
const demo = a.demo || !!a.replay;
if (!demo) throw new Error("the CLI only makes demo cards (--demo); real cards need wallet signatures from the web app");

const identity = await loadIdentity();
const chain = a.publish ? new TapeChain(process.env.RPC_URL || "https://api.devnet.solana.com", process.env.PROGRAM_ID || undefined) : undefined;
const t0 = Date.now();
const r = await prove(
  { wallets, windowDays, demo: true, handle: a.handle, windowEnd },
  { identity, cg, chain, onProgress: (m) => console.log(`  · ${m}`) },
);
const s = r.scorecard;
const p = r.payload;
console.log(`\n${cg.calls} CoinGecko calls, ${((Date.now() - t0) / 1000).toFixed(1)}s, attestor ${identity.signer.address} (${identity.kind})`);
console.log(`window ${fmtDate(s.windowStart)} → ${fmtDate(s.windowEnd)} (${windowDays}d), ${s.walletCount} wallet(s)\n`);
const row = (k: string, exact: string, pub: string) => console.log(`  ${k.padEnd(22)} ${exact.padEnd(14)} ${pub}`);
row("", "exact", "published");
row("realized PnL", fmtUsd(s.realizedPnlUsd, { sign: true }), fmtUsd(p.realizedPnlUsd, { sign: true }));
row("unrealized (liq.)", fmtUsd(s.unrealizedPnlUsd, { sign: true }), fmtUsd(p.unrealizedPnlUsd, { sign: true }));
row("peak capital", fmtUsd(s.peakCapitalUsd), fmtUsd(p.peakCapitalUsd));
row("return on peak cap.", s.roi === null ? "n/a" : fmtBps(s.roi * 1e4, { sign: true }), fmtBps(p.roiBps, { sign: true }));
row("win rate", s.winRate === null ? "n/a" : fmtBps(s.winRate * 1e4), fmtBps(p.winRateBps));
row("closed positions", String(s.closedPositions), String(p.closedPositions));
row("profit factor", s.profitFactor === null ? "n/a" : s.profitFactor === Infinity ? "∞" : s.profitFactor.toFixed(2), fmtProfitFactor(p.profitFactorX100));
row("max drawdown", fmtUsd(s.maxDrawdownUsd), `${fmtUsd(p.maxDrawdownUsd)} (${fmtBps(p.maxDrawdownBps)})`);
row("rug exposure", s.rugExposure === null ? "n/a" : fmtBps(s.rugExposure * 1e4), fmtBps(p.rugExposureBps));
row("top token share", s.topTokenShare === null ? "n/a" : fmtBps(s.topTokenShare * 1e4), fmtBps(p.topTokenShareBps));
row("median hold", fmtDuration(s.medianHoldSecs), fmtDuration(p.medianHoldSecs));
row("basis coverage", s.basisCoverage === null ? "n/a" : fmtBps(s.basisCoverage * 1e4), fmtBps(p.basisCoverageBps));
row("trades / tokens", `${s.trades} / ${s.tokens}`, `${p.trades} / ${p.tokens}`);
console.log(`\n  flags: ${flagNames(p.flags).join(", ") || "none"}`);
console.log(`  integrity: ${JSON.stringify(s.integrity)}`);
for (const ref of r.reference) console.log(`  CoinGecko all-time reference: realized ${fmtUsd(ref.realizedUsd)}, unrealized ${fmtUsd(ref.unrealizedUsd)}`);
if (r.card) console.log(`\n  card ${r.card}\n  txs ${r.txs.join(" ")}`);

if (a.record) {
  const f: Fixture = {
    kind: "tape/fixture/v1",
    note: `recorded ${new Date().toISOString().slice(0, 10)} from CoinGecko Pro API; public wallet, ownership not proven`,
    wallets, windowDays, windowEnd: s.windowEnd, evidence: cg.evidence,
  };
  mkdirSync(dirname(a.record), { recursive: true });
  writeFileSync(a.record, JSON.stringify(f));
  console.log(`\nrecorded ${cg.evidence.length} responses to ${a.record}`);
}
if (a.out) writeFileSync(a.out, JSON.stringify(r.bundle));
void FLAG;
