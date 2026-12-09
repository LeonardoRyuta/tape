import { ENGINE_VERSION, FLAG_TEXT, engineHash, flagNames, fmtBps, fmtDate, type AttestorAccount, type CardAccount } from "@tape/core";
import { useEffect, useState } from "react";
import { BundleCheck } from "../components/BundleCheck";
import { Tape, cardKind } from "../components/Tape";
import { allCards, attestorAccount, chain, explorer, shareUrl, type CardRow } from "../lib/env";

const short = (s: string, n = 6) => (s.length > 2 * n + 1 ? `${s.slice(0, n)}…${s.slice(-n)}` : s);
const when = (unix: number) => new Date(unix * 1000).toISOString().replace("T", " ").slice(0, 16) + " UTC";

export function CardPage({ address }: { address: string }) {
  const [card, setCard] = useState<CardAccount | null>();
  const [att, setAtt] = useState<AttestorAccount>();
  const [history, setHistory] = useState<CardRow[]>([]);
  const [err, setErr] = useState<string>();
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setCard(undefined);
    chain.card(address).then(
      (c) => {
        setCard(c ?? null);
        if (c) {
          attestorAccount(c.attestor).then(setAtt);
          allCards().then((rows) => setHistory(rows.filter((r) => r.card.profile === c.profile).sort((a, b) => b.card.seq - a.card.seq)));
        }
      },
      (e) => setErr(String(e?.message ?? e)),
    );
  }, [address]);

  if (err) return <section className="hero"><h1>Could not read this card</h1><p className="lede">{err}</p></section>;
  if (card === undefined) return <section className="hero"><p className="lede">Reading the card from Solana…</p></section>;
  if (card === null) return <section className="hero"><h1>No such card</h1><p className="lede">There is no Tape card at {address} on devnet. <a href="#/board">See the board</a>.</p></section>;

  const p = card.payload;
  const flags = flagNames(p.flags);
  const kind = cardKind(card);
  const latest = history[0];
  const superseded = latest && latest.card.seq > card.seq;
  const sameEngine = p.engineHash === engineHash();

  return (
    <>
      <section className="hero" style={{ paddingBottom: "1rem" }}>
        <h1 style={{ maxWidth: "22ch", fontSize: "clamp(var(--s3), 5vw, 4.2rem)" }}>{p.handle || "Anonymous trader"}</h1>
        <p className="lede">
          {kind === "tee" && "Computed inside an Intel TDX enclave from CoinGecko onchain data."}
          {kind === "dev" && "Computed from CoinGecko onchain data by a development attestor. The key is real, but it is not held in an enclave."}
          {kind === "demo" && "A demo card: computed from a public wallet chosen by the attestor, without the owner's signature. It shows the method, not a person's record."}
        </p>
        {superseded && (
          <p className="note">
            This trader has a newer card. <a href={`#/card/${latest.address}`}>Open card {latest.card.seq + 1}</a>.
          </p>
        )}
      </section>

      <Tape card={card} address={address} />

      <div className="actions">
        <button
          className="btn"
          onClick={async () => {
            await navigator.clipboard.writeText(shareUrl(address));
            setCopied(true);
            setTimeout(() => setCopied(false), 1800);
          }}
        >
          {copied ? "Link copied" : "Copy share link"}
        </button>
        <a className="btn ghost" href={`https://x.com/intent/post?text=${encodeURIComponent(`My trading record on Tape, computed from CoinGecko data and published on Solana without my wallet: ${shareUrl(address)}`)}`} target="_blank" rel="noreferrer">
          Post on X
        </a>
        <a className="btn ghost" href={explorer("address", address)} target="_blank" rel="noreferrer">
          View on Solana Explorer
        </a>
      </div>

      <div className="split section">
        <div className="sheet">
          <h2 style={{ marginBottom: "1rem" }}>What weakens this record</h2>
          {flags.length ? (
            <ul className="checks" style={{ marginTop: 0 }}>
              {flags.map((f) => (
                <li key={f} className="bad"><span className="mark">!</span><span>{FLAG_TEXT[f]}</span></li>
              ))}
            </ul>
          ) : (
            <p>No flags: enough closed positions, known cost basis for most sales, no single token carrying the result.</p>
          )}
          <h3 style={{ margin: "1.75rem 0 0.75rem" }}>Context</h3>
          <dl className="facts">
            <dt>Sales with known cost</dt><dd>{fmtBps(p.basisCoverageBps)}</dd>
            <dt>Largest token's share of profit</dt><dd>{fmtBps(p.topTokenShareBps)}</dd>
            <dt>Swaps / tokens</dt><dd>{p.trades.toLocaleString("en-US")} / {p.tokens.toLocaleString("en-US")}</dd>
            <dt>Days with trades</dt><dd>{p.activeDays}</dd>
            <dt>Window</dt><dd>{fmtDate(p.windowStart)} to {fmtDate(p.windowEnd)}</dd>
            <dt>Wallets bound since</dt><dd>{fmtDate(p.boundSince)}</dd>
          </dl>
          <p className="muted" style={{ marginTop: "1rem" }}>
            Figures are rounded to two significant digits before publishing, win rate to 5 points, so a card cannot be matched to a wallet by its exact numbers. <a href="#/method">How each number is computed</a>.
          </p>
        </div>

        <div className="sheet">
          <h2 style={{ marginBottom: "1rem" }}>On Solana</h2>
          <dl className="facts">
            <dt>Card</dt><dd><a href={explorer("address", address)} target="_blank" rel="noreferrer">{short(address)}</a> (number {card.seq + 1} of this trader)</dd>
            <dt>Published</dt><dd>{when(card.publishedAt)}, slot {card.slot.toLocaleString("en-US")}</dd>
            <dt>Attestor</dt><dd><a href={explorer("address", card.attestor)} target="_blank" rel="noreferrer">{short(card.attestor)}</a> ({{ dev: "development key", quote: "TDX quote registered", verifier: "TDX quote verified" }[card.mode]})</dd>
            {att && att.mode !== "dev" && (
              <>
                <dt>Enclave measurement</dt><dd>{att.measurement}</dd>
                <dt>Quote hash</dt><dd>{att.quoteHash}</dd>
                <dt>Attestation expires</dt><dd>{when(att.expiresAt)}</dd>
              </>
            )}
            <dt>Engine</dt><dd>{short(p.engineHash, 10)} {sameEngine ? `(${ENGINE_VERSION}, the one this page runs)` : "(an earlier engine than this page runs)"}</dd>
            <dt>Evidence root</dt><dd>{short(p.evidenceRoot, 10)}</dd>
            <dt>Report hash</dt><dd>{short(p.reportHash, 10)}</dd>
            <dt>Wallet commitment</dt><dd>{short(p.commitment, 10)}</dd>
          </dl>
          {history.length > 1 && (
            <>
              <h3 style={{ margin: "1.75rem 0 0.5rem" }}>Every card by this trader</h3>
              <ul className="checks" style={{ marginTop: 0 }}>
                {history.map((h) => (
                  <li key={h.address}>
                    <span className="mark">{h.card.seq + 1}</span>
                    <span>{h.address === address ? <strong>this card</strong> : <a href={`#/card/${h.address}`}>{fmtDate(h.card.payload.windowEnd)}, {Math.round((h.card.payload.windowEnd - h.card.payload.windowStart) / 86400)} days</a>}</span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      </div>

      <section className="sheet">
        <h2 style={{ marginBottom: "0.5rem" }}>Check this card yourself</h2>
        <p className="muted">
          The trader got a private bundle when the card was made: every CoinGecko response used, and the wallets. Drop it here and this page recomputes the card in your browser and compares it with what is on Solana, field by field.
        </p>
        <BundleCheck card={{ address, account: card }} />
      </section>
    </>
  );
}
