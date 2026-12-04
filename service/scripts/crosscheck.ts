import { readFileSync } from "node:fs";
import { deriveInput, score, fmtUsd } from "@tape/core";
const f = JSON.parse(readFileSync("../scratch-fixture.json", "utf8"));
const W = f.wallets[0];
const env = Object.fromEntries(readFileSync("../.env", "utf8").split(/\r?\n/).filter((l) => l.includes("=")).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)]));
const r = await fetch(`https://pro-api.coingecko.com/api/v3/onchain/wallets/${W}/pnl?networks=solana&per_page=300`, { headers: { "x-cg-pro-api-key": env.COINGECKO_API_KEY } });
const cg = (await r.json()).data.attributes.token_stats as any[];
const s = score(deriveInput(f.evidence, { wallets: f.wallets, windowStart: f.windowEnd - f.windowDays * 86400, windowEnd: f.windowEnd }));
let agree = 0, n = 0;
const rows = s.positions.slice(0, 15).map((p) => {
  const c = cg.find((x) => x.address === p.mint);
  const cgr = c ? Number(c.realized_pnl_usd) : NaN;
  const boughtAmt = c ? Number(c.total_buy_token_amount) : NaN, soldAmt = c ? Number(c.total_sell_token_amount) : NaN;
  n++; if (Math.abs(cgr - p.realizedUsd) < Math.max(5, Math.abs(cgr) * 0.05)) agree++;
  return `${p.mint.slice(0,8)} ${(c?.symbol ?? p.mint.slice(0, 6)).padEnd(10)} tape ${fmtUsd(p.realizedUsd, { sign: true }).padEnd(9)} cg ${fmtUsd(cgr, { sign: true }).padEnd(9)} unknown-basis ${fmtUsd(p.unknownBasisProceedsUsd).padEnd(8)} cg bought/sold amt ${boughtAmt.toExponential(2)}/${soldAmt.toExponential(2)}`;
});
console.log(rows.join("\n"));
console.log(`agree within 5%: ${agree}/${n}`);
