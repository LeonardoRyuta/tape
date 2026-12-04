import { StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import "./styles.css";
import { Board } from "./pages/Board";
import { CardPage } from "./pages/Card";
import { Home } from "./pages/Home";
import { Method } from "./pages/Method";
import { Prove } from "./pages/Prove";
import { Verify } from "./pages/Verify";
import { CLUSTER } from "./lib/env";

function useRoute(): string[] {
  const read = () => (location.hash.replace(/^#\/?/, "") || "").split("/").filter(Boolean);
  const [r, setR] = useState(read);
  useEffect(() => {
    const on = () => {
      setR(read());
      window.scrollTo(0, 0);
    };
    addEventListener("hashchange", on);
    return () => removeEventListener("hashchange", on);
  }, []);
  return r;
}

const NAV = [
  ["board", "Board"],
  ["prove", "Make a card"],
  ["verify", "Check a card"],
  ["method", "Method"],
] as const;

function App() {
  const [page = "", arg] = useRoute();
  useEffect(() => {
    const titles: Record<string, string> = { board: "Board", prove: "Make a card", verify: "Check a card", method: "Method", card: "Card" };
    document.title = titles[page] ? `${titles[page]} · Tape` : "Tape: post your PnL, not your wallet";
  }, [page]);
  return (
    <>
      <div className="wrap">
        <header className="top">
          <a className="brand" href="#/">Tape</a>
          <nav className="nav" aria-label="Main">
            {NAV.map(([k, label]) => (
              <a key={k} href={`#/${k}`} aria-current={page === k ? "page" : undefined}>{label}</a>
            ))}
          </nav>
          <span className="net">Solana {CLUSTER}</span>
        </header>
      </div>
      <main className="wrap">
        {page === "" && <Home />}
        {page === "board" && <Board />}
        {page === "prove" && <Prove />}
        {page === "verify" && <Verify />}
        {page === "method" && <Method />}
        {page === "card" && arg && <CardPage address={arg} />}
        {!["", "board", "prove", "verify", "method", "card"].includes(page) && (
          <section className="hero"><h1>Nothing here</h1><p className="lede"><a href="#/">Go to the start</a>.</p></section>
        )}
      </main>
      <div className="wrap">
        <footer className="foot-site">
          <span>
            <a className="cg" href="https://www.coingecko.com/en/api" target="_blank" rel="noreferrer">Data by CoinGecko API</a>. Every number on a card is computed from CoinGecko onchain data.
          </span>
          <span>
            <a href="https://github.com/LeonardoRyuta/tape" target="_blank" rel="noreferrer">Source on GitHub</a>
          </span>
        </footer>
      </div>
    </>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
