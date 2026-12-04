import { FLAG, fmtBps, fmtDate, fmtDuration, fmtProfitFactor, fmtUsd, type CardAccount } from "@tape/core";

const neg = (v: number | null | undefined) => (v !== null && v !== undefined && v < 0 ? "neg" : undefined);

export function cardKind(c: CardAccount): "demo" | "dev" | "tee" {
  if (c.payload.flags & FLAG.UNPROVEN) return "demo";
  return c.mode === "dev" ? "dev" : "tee";
}

export function KindTag({ card }: { card: CardAccount }) {
  const k = cardKind(card);
  const text = { demo: "demo", dev: "dev key", tee: "TDX" }[k];
  const title = {
    demo: "Computed from a public wallet; ownership was not proven",
    dev: "Signed by a development attestor key, not an enclave",
    tee: "Signed by an attestor key bound to an Intel TDX quote",
  }[k];
  return (
    <span className={`tag ${k}`} title={title}>
      {text}
    </span>
  );
}

/** The card as a strip of punched tape. */
export function Tape({ card, tilt = false, feed = false, address }: { card: CardAccount; tilt?: boolean; feed?: boolean; address?: string }) {
  const p = card.payload;
  const days = Math.round((p.windowEnd - p.windowStart) / 86400);
  const total = p.realizedPnlUsd + p.unrealizedPnlUsd;
  const kind = cardKind(card);
  return (
    <article className={`tape${tilt ? " tilt" : ""}${feed ? " feed" : ""}`} aria-label={`Trading card for ${p.handle || "an anonymous trader"}`}>
      <div className="tape-holes t" aria-hidden />
      <div className="tape-holes b" aria-hidden />
      {kind === "tee" ? (
        <div className="stamp" aria-label="Attested in an Intel TDX enclave">
          Attested<small>Intel TDX</small>
        </div>
      ) : (
        <div className="caution">
          <span>{kind === "demo" ? "Demo card" : "Dev key"}</span>
        </div>
      )}
      <div className="who">
        <h3>{p.handle || "Anonymous trader"}</h3>
        <span className="meta">
          {days} days to {fmtDate(p.windowEnd)}. {p.walletCount} wallet{p.walletCount === 1 ? "" : "s"}, addresses hidden.
        </span>
      </div>
      <div className="big">
        <div>
          <span className={`fig ${neg(total) ?? ""}`}>{fmtUsd(total, { sign: true })}</span>
          <span className="fig-label">PnL: realized {fmtUsd(p.realizedPnlUsd, { sign: true })}, open at liquidation value {fmtUsd(p.unrealizedPnlUsd, { sign: true })}</span>
        </div>
        <div>
          <span className={`fig ${neg(p.roiBps) ?? ""}`}>{fmtBps(p.roiBps, { sign: true })}</span>
          <span className="fig-label">return on peak capital of {fmtUsd(p.peakCapitalUsd)}</span>
        </div>
      </div>
      <dl className="stats">
        <div><dt>Win rate</dt><dd>{fmtBps(p.winRateBps)}</dd></div>
        <div><dt>Profit factor, closed</dt><dd>{fmtProfitFactor(p.profitFactorX100)}</dd></div>
        <div><dt>Max drawdown</dt><dd className={p.maxDrawdownBps !== null && p.maxDrawdownBps >= 5000 ? "neg" : undefined}>{fmtBps(p.maxDrawdownBps)}</dd></div>
        <div><dt>In dead tokens</dt><dd>{fmtBps(p.rugExposureBps)}</dd></div>
        <div><dt>Median hold</dt><dd>{fmtDuration(p.medianHoldSecs)}</dd></div>
        <div><dt>Closed positions</dt><dd>{p.closedPositions.toLocaleString("en-US")}</dd></div>
      </dl>
      <div className="foot">
        <span>Data by CoinGecko API</span>
        {address && <span>Card {address.slice(0, 4)}…{address.slice(-4)} on Solana devnet</span>}
      </div>
    </article>
  );
}
