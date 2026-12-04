import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { Resvg } from "@resvg/resvg-js";
import { FLAG, fmtBps, fmtDate, fmtDuration, fmtProfitFactor, fmtUsd, type CardAccount } from "@tape/core";

const FONT_DIR = fileURLToPath(new URL("../assets/fonts/", import.meta.url));
const FONTS = ["MartianMono-400.ttf", "MartianMono-700.ttf", "MartianMono-800.ttf", "Anybody-ExpandedBlack.ttf"].map((f) => FONT_DIR + f);

const C = { cobalt: "#2340D9", deep: "#142A8C", paper: "#F7F8FB", ink: "#0E1433", red: "#E5372E", yellow: "#FFD23F", haze: "#C9D3FF" };

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export function cardTitle(c: CardAccount): string {
  const p = c.payload;
  const who = p.handle || "An anonymous trader";
  const days = Math.round((p.windowEnd - p.windowStart) / 86400);
  return `${who} on Tape: ${fmtUsd(p.realizedPnlUsd + p.unrealizedPnlUsd, { sign: true })} over ${days} days, ${fmtBps(p.roiBps, { sign: true })} on peak capital`;
}

export function ogSvg(address: string, c: CardAccount): string {
  const p = c.payload;
  const days = Math.round((p.windowEnd - p.windowStart) / 86400);
  const total = p.realizedPnlUsd + p.unrealizedPnlUsd;
  const tee = c.mode !== "dev";
  const demo = (p.flags & FLAG.UNPROVEN) !== 0;
  const col = (v: number | null) => (v !== null && v < 0 ? C.red : C.ink);
  const holes = (y: number) => Array.from({ length: 33 }, (_, i) => `<circle cx="${-20 + i * 40}" cy="${y}" r="6" fill="${C.cobalt}"/>`).join("");
  const stat = (x: number, label: string, value: string, color = C.ink) =>
    `<text x="${x}" y="418" font-family="Martian Mono" font-size="15" fill="#5B6385">${esc(label)}</text>` +
    `<text x="${x}" y="456" font-family="Martian Mono" font-weight="700" font-size="30" fill="${color}">${esc(value)}</text>`;
  const stamp = tee
    ? `<g transform="rotate(-12 1040 150)">
         <circle cx="1040" cy="150" r="92" fill="none" stroke="${C.red}" stroke-width="7"/>
         <circle cx="1040" cy="150" r="76" fill="none" stroke="${C.red}" stroke-width="2"/>
         <text x="1040" y="142" text-anchor="middle" font-family="Anybody Expanded" font-weight="800" font-size="23" fill="${C.red}">ATTESTED</text>
         <text x="1040" y="176" text-anchor="middle" font-family="Martian Mono" font-weight="700" font-size="17" fill="${C.red}">INTEL TDX</text>
       </g>`
    : `<g transform="rotate(-6 1020 140)">
         <rect x="880" y="104" width="280" height="72" fill="${C.yellow}"/>
         ${Array.from({ length: 9 }, (_, i) => `<path d="M${880 + i * 34} 104 l18 0 l-24 72 l-18 0 z" fill="${C.ink}" opacity="0.92"/>`).join("")}
         <rect x="902" y="120" width="236" height="40" fill="${C.yellow}"/>
         <text x="1020" y="148" text-anchor="middle" font-family="Martian Mono" font-weight="800" font-size="20" fill="${C.ink}">${demo ? "DEMO CARD" : "DEV KEY"}</text>
       </g>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <rect width="1200" height="630" fill="${C.cobalt}"/>
  <text x="64" y="104" font-family="Anybody Expanded" font-weight="800" font-size="52" fill="${C.paper}">${esc(p.handle || "Anonymous trader")}</text>
  <text x="66" y="148" font-family="Martian Mono" font-size="20" fill="${C.haze}">${days} days to ${fmtDate(p.windowEnd)}. ${p.walletCount} wallet${p.walletCount > 1 ? "s" : ""}, addresses hidden.</text>
  ${stamp}
  <g transform="rotate(-1.6 600 360)">
    <rect x="-40" y="210" width="1280" height="290" fill="${C.paper}"/>
    ${holes(232)}${holes(478)}
    <text x="72" y="320" font-family="Martian Mono" font-weight="800" font-size="76" fill="${col(total)}">${esc(fmtUsd(total, { sign: true }))}</text>
    <text x="74" y="352" font-family="Martian Mono" font-size="16" fill="#5B6385">PNL, REALIZED + LIQUIDATION VALUE</text>
    <text x="560" y="320" font-family="Martian Mono" font-weight="800" font-size="76" fill="${col(p.roiBps)}">${esc(fmtBps(p.roiBps, { sign: true }))}</text>
    <text x="562" y="352" font-family="Martian Mono" font-size="16" fill="#5B6385">ON PEAK CAPITAL OF ${esc(fmtUsd(p.peakCapitalUsd))}</text>
    ${stat(72, "WIN RATE", fmtBps(p.winRateBps))}
    ${stat(272, "PROFIT FACTOR", fmtProfitFactor(p.profitFactorX100))}
    ${stat(512, "MAX DRAWDOWN", fmtBps(p.maxDrawdownBps), p.maxDrawdownBps !== null && p.maxDrawdownBps > 5000 ? C.red : C.ink)}
    ${stat(752, "IN DEAD TOKENS", fmtBps(p.rugExposureBps))}
    ${stat(972, "MEDIAN HOLD", fmtDuration(p.medianHoldSecs))}
  </g>
  <text x="64" y="590" font-family="Martian Mono" font-size="17" fill="${C.haze}">Data by CoinGecko API</text>
  <text x="1136" y="590" text-anchor="end" font-family="Martian Mono" font-size="17" fill="${C.haze}">Verify card ${esc(address.slice(0, 4))}…${esc(address.slice(-4))} on Solana</text>
</svg>`;
}

export async function renderOg(address: string, c: CardAccount): Promise<Buffer> {
  const r = new Resvg(ogSvg(address, c), { font: { fontFiles: FONTS, loadSystemFonts: false, defaultFontFamily: "Martian Mono" }, fitTo: { mode: "width", value: 1200 } });
  return r.render().asPng();
}

export function sharePage(address: string, c: CardAccount, o: { webUrl: string; publicUrl: string }): string {
  const title = esc(cardTitle(c));
  const target = `${o.webUrl}#/card/${address}`;
  const img = `${o.publicUrl}/og/${address}.png`;
  const where = c.mode === "dev" ? "by a development attestor (not an enclave)" : "inside an Intel TDX enclave";
  const demo = (c.payload.flags & FLAG.UNPROVEN) !== 0 ? "Demo card: wallet ownership not proven. " : "";
  const desc = esc(`${demo}A trading record computed from CoinGecko onchain data ${where} and published on Solana. Wallet addresses are never published.`);
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
<title>${title}</title>
<meta name="description" content="${desc}">
<meta property="og:type" content="website"><meta property="og:title" content="${title}"><meta property="og:description" content="${desc}">
<meta property="og:image" content="${img}"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">
<meta property="og:url" content="${o.publicUrl}/c/${address}">
<meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="${title}"><meta name="twitter:description" content="${desc}"><meta name="twitter:image" content="${img}">
<meta http-equiv="refresh" content="0;url=${esc(target)}">
</head><body><a href="${esc(target)}">Open the card</a></body></html>`;
}
