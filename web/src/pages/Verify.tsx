import { useState } from "react";
import { BundleCheck } from "../components/BundleCheck";

export function Verify() {
  const [card, setCard] = useState<string>();
  const [addr, setAddr] = useState("");
  return (
    <>
      <section className="hero" style={{ paddingBottom: "1.5rem" }}>
        <h1>Check a card</h1>
        <p className="lede">
          A trader can prove a card by handing over their bundle. This page re-runs the whole computation in your browser from the CoinGecko responses inside it and compares the result with Solana.
        </p>
      </section>
      <div className="split">
        <div className="sheet">
          <h2 style={{ marginBottom: "1rem", fontSize: "var(--s2)" }}>With the trader's bundle</h2>
          <BundleCheck onCard={setCard} />
          {card && <p style={{ marginTop: "1rem" }}><a href={`#/card/${card}`}>Open the card</a></p>}
        </div>
        <div className="sheet">
          <h2 style={{ marginBottom: "1rem", fontSize: "var(--s2)" }}>Without it</h2>
          <p>Every card can be checked on its own: who signed it, whether that key sits in an enclave, which engine computed it, and every earlier card by the same trader.</p>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (addr.trim()) location.hash = `#/card/${addr.trim()}`;
            }}
          >
            <div className="field">
              <label htmlFor="addr">Card address</label>
              <input id="addr" value={addr} onChange={(e) => setAddr(e.target.value)} placeholder="Card account on Solana" />
            </div>
            <button className="btn" type="submit">Open the card</button>
          </form>
        </div>
      </div>
    </>
  );
}
