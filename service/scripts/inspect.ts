/** Per-token breakdown of a recorded fixture: where the PnL and the capital come from. */
import { readFileSync } from "node:fs";
import { deriveInput, score, type Evidence } from "@tape/core";
const f = JSON.parse(readFileSync(process.argv[2], "utf8"));
const input = deriveInput(f.evidence as Evidence[], { wallets: f.wallets, windowStart: f.windowEnd - f.windowDays * 86400, windowEnd: f.windowEnd });
const s = score(input);
console.log(`peak ${s.peakCapitalUsd.toFixed(0)} realized ${s.realizedPnlUsd.toFixed(0)} trades ${s.trades}`);
const top = [...s.positions].sort((a, b) => Math.abs(b.realizedUsd) - Math.abs(a.realizedUsd)).slice(0, Number(process.argv[3] ?? 8));
for (const p of top) console.log(p.mint.slice(0, 8), `buys ${p.buys} sells ${p.sells} cost ${p.costInUsd.toFixed(0)} proceeds ${p.proceedsUsd.toFixed(0)} realized ${p.realizedUsd.toFixed(0)} unknown ${p.unknownBasisProceedsUsd.toFixed(0)}`);
const m = top[0].mint;
const ts = input.trades.filter((t) => t.fromMint === m || t.toMint === m).slice(0, Number(process.argv[4] ?? 12));
for (const t of ts) console.log(new Date(t.ts * 1000).toISOString().slice(5, 16), t.tx.slice(0, 8), t.fromMint.slice(0, 4), t.fromAmount.toPrecision(4), "->", t.toMint.slice(0, 4), t.toAmount.toPrecision(4), "vol", t.volumeUsd.toFixed(0), "pf", t.fromPriceUsd.toPrecision(3), "pt", t.toPriceUsd.toPrecision(3), t.anomalous ? "ANOM" : "");
