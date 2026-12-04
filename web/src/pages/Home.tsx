import { FLAG } from "@tape/core";
import { useEffect, useState } from "react";
import { Tape, cardKind } from "../components/Tape";
import { allCards, latestPerProfile, type CardRow } from "../lib/env";
import { BoardTable } from "./Board";

export function Home() {
  const [rows, setRows] = useState<CardRow[] | null>(null);
  const [err, setErr] = useState<string>();
  useEffect(() => {
    allCards().then(setRows, (e) => setErr(String(e?.message ?? e)));
  }, []);
  const shown = rows ? latestPerProfile(rows).filter((r) => !(r.card.payload.flags & FLAG.NO_ACTIVITY)) : [];
  const rank = (r: CardRow) => ({ tee: 0, dev: 1, demo: 2 })[cardKind(r.card)];
  const feature = [...shown].sort((a, b) => rank(a) - rank(b) || b.card.publishedAt - a.card.publishedAt)[0];

  return (
    <>
      <section className="hero">
        <h1>Post your PnL. Keep your wallet.</h1>
        <p className="lede">
          Tape reads a trader's Solana swaps from CoinGecko, scores them by published rules, and puts the result on Solana. The rounded
          numbers are public. The wallets are not, and only the trader holds the proof.
        </p>
        <div className="actions">
          <a className="btn" href="#/prove">Make your card</a>
          <a className="btn ghost" href="#/board">See the board</a>
        </div>
      </section>

      {feature ? (
        <a href={`#/card/${feature.address}`} style={{ textDecoration: "none", display: "block" }} aria-label="Open this card">
          <Tape card={feature.card} address={feature.address} tilt feed />
        </a>
      ) : (
        <p className="muted">{err ? `Could not read cards from Solana: ${err}` : rows ? "No cards yet." : "Reading cards from Solana…"}</p>
      )}

      <section className="section">
        <h2>How a card is made</h2>
        <ol className="steps">
          <li>
            <h3>Sign, don't send</h3>
            <p>Each wallet signs a plain message to prove you control it. Nothing is sent and nothing can move.</p>
          </li>
          <li>
            <h3>The attestor reads CoinGecko</h3>
            <p>Every swap, price and pool reserve comes from CoinGecko's onchain API, and every response is hashed.</p>
          </li>
          <li>
            <h3>Scored by fixed rules</h3>
            <p>Average cost, open positions at what they would sell for today, dead tokens at zero, flags for anything that weakens the record.</p>
          </li>
          <li>
            <h3>Published without the wallets</h3>
            <p>Rounded figures and hashes go on Solana. You keep the private bundle that proves every number.</p>
          </li>
        </ol>
      </section>

      {shown.length > 1 && (
        <section className="section">
          <h2>Latest cards</h2>
          <BoardTable rows={shown.slice(0, 6)} />
          <div className="actions"><a className="btn ghost" href="#/board">Full board</a></div>
        </section>
      )}
    </>
  );
}
