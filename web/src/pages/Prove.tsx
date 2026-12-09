import { fmtUsd, ownershipMessage, type CardAccount, type Challenge, type OwnershipProof } from "@tape/core";
import type { Wallet } from "@wallet-standard/base";
import { useEffect, useRef, useState } from "react";
import { Tape } from "../components/Tape";
import { api, type AttestorInfo, type JobResult } from "../lib/api";
import { API_URL, chain } from "../lib/env";
import { connect, signMessage, useSolanaWallets } from "../lib/wallets";

const WINDOWS = [30, 90, 180];
const short = (s: string) => `${s.slice(0, 4)}…${s.slice(-4)}`;

function download(name: string, data: unknown) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 1)], { type: "application/json" }));
  const a = Object.assign(document.createElement("a"), { href: url, download: name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export function Prove() {
  const wallets = useSolanaWallets();
  const [info, setInfo] = useState<AttestorInfo>();
  const [infoErr, setInfoErr] = useState<string>();
  const [days, setDays] = useState(90);
  const [handle, setHandle] = useState("");
  const [challenge, setChallenge] = useState<Challenge>();
  const [proofs, setProofs] = useState<Array<OwnershipProof & { from: string }>>([]);
  const [busy, setBusy] = useState<string>();
  const [err, setErr] = useState<string>();
  const [log, setLog] = useState<string[]>([]);
  const [result, setResult] = useState<JobResult>();
  const [card, setCard] = useState<CardAccount>();
  const [saved, setSaved] = useState(false);
  const logEnd = useRef<HTMLDivElement>(null);

  useEffect(() => {
    api.attestor().then(setInfo, (e) => setInfoErr(e.message));
  }, []);
  useEffect(() => {
    logEnd.current?.scrollIntoView({ block: "nearest" });
  }, [log]);

  async function addWallet(w: Wallet) {
    setErr(undefined);
    setBusy(`Waiting for ${w.name}…`);
    try {
      const c = challenge && Date.parse(challenge.expiresAt) - Date.now() > 60_000 ? challenge : await api.session();
      if (c !== challenge) {
        setChallenge(c);
        if (proofs.length) setProofs([]); // signatures are bound to the session
      }
      const accounts = await connect(w);
      if (!accounts.length) throw new Error(`${w.name} did not share a Solana account.`);
      const account = accounts[0];
      if (proofs.some((p) => p.wallet === account.address)) throw new Error(`${short(account.address)} is already added. Switch accounts in ${w.name} to add another.`);
      setBusy(`Sign the message in ${w.name}…`);
      const signature = await signMessage(w, account, ownershipMessage(c, account.address));
      setProofs((ps) => [...(c !== challenge ? [] : ps), { wallet: account.address, signature, from: w.name }]);
    } catch (e: any) {
      setErr(e?.message?.includes("rejected") ? "The wallet declined to sign. Nothing was sent." : e?.message ?? String(e));
    } finally {
      setBusy(undefined);
    }
  }

  async function makeCard() {
    if (!challenge) return;
    setErr(undefined);
    setLog([]);
    setBusy("Starting…");
    try {
      const { jobId } = await api.prove({ sessionId: challenge.sessionId, proofs: proofs.map(({ wallet, signature }) => ({ wallet, signature })), windowDays: days, handle });
      setChallenge(undefined);
      for (;;) {
        await new Promise((r) => setTimeout(r, 1200));
        const j = await api.job(jobId);
        setLog(j.log);
        if (j.status === "failed") throw new Error(j.error ?? "The card could not be made. Nothing was published.");
        if (j.status === "done" && j.result) {
          setResult(j.result);
          download(`tape-bundle-${(j.result.card ?? "card").slice(0, 8)}.json`, j.result.bundle);
          setSaved(true);
          if (j.result.card) {
            // The RPC can lag the attestor's confirmation by a few seconds.
            const addr = j.result.card;
            void (async () => {
              for (let i = 0; i < 15; i++) {
                const c = await chain.card(addr).catch(() => undefined);
                if (c) return setCard(c);
                await new Promise((r) => setTimeout(r, 2000));
              }
            })();
          }
          break;
        }
        setBusy(j.status === "queued" ? "Waiting for a free slot…" : "Reading and scoring…");
      }
    } catch (e: any) {
      setErr(e?.message ?? String(e));
      setProofs([]);
    } finally {
      setBusy(undefined);
    }
  }

  if (result) {
    const ref = result.reference.filter((r) => r.realizedUsd !== null);
    return (
      <>
        <section className="hero" style={{ paddingBottom: "1rem" }}>
          <h1>Your card is on Solana</h1>
          <p className="lede">
            {saved ? "Your private bundle was downloaded. " : ""}It is the only copy: Tape keeps nothing. With it you can show anyone that every number is real, and without it nobody can link the card to your wallets.
          </p>
          <div className="actions">
            {result.card && <a className="btn" href={`#/card/${result.card}`}>Open your card</a>}
            <button className="btn ghost" onClick={() => download(`tape-bundle-${(result.card ?? "card").slice(0, 8)}.json`, result.bundle)}>Download the bundle again</button>
          </div>
        </section>
        {card && result.card && <Tape card={card} address={result.card} tilt feed />}
        <section className="sheet section" style={{ marginTop: "2rem" }}>
          <h2 style={{ marginBottom: "0.75rem" }}>How it was made</h2>
          <div className="log" style={{ marginTop: 0 }}>{result.bundle.report.evidence.length} CoinGecko responses, all hashed into the card.{"\n"}{log.map((l) => `· ${l}`).join("\n")}</div>
          {ref.length > 0 && (
            <p className="muted">
              For comparison, CoinGecko's own all-time realized PnL for {ref.length === 1 ? "this wallet" : "these wallets"} is{" "}
              {fmtUsd(ref.reduce((s, r) => s + (r.realizedUsd ?? 0), 0), { sign: true })}. Tape's figure covers only the window and counts sales of tokens with no known purchase as unknown, not profit. <a href="#/method">Why the numbers differ</a>.
            </p>
          )}
        </section>
      </>
    );
  }

  const ready = !!challenge && proofs.length > 0 && !busy;
  return (
    <>
      <section className="hero" style={{ paddingBottom: "1.5rem" }}>
        <h1>Make your card</h1>
        <p className="lede">Sign with every wallet you trade from. Signing proves control and costs nothing; Tape never asks for a transaction.</p>
      </section>

      <div className="sheet">
        {infoErr && (
          <div className="error">
            The attestor at {API_URL} is not reachable, so cards cannot be made right now. Existing cards can still be viewed and checked.
          </div>
        )}
        {info && (
          <p className="note" style={{ marginTop: 0 }}>
            {info.kind === "tdx"
              ? `Attestor ${short(info.attestor)} runs in an Intel TDX enclave. Its key was created inside it and never leaves it.`
              : `Attestor ${short(info.attestor)} is a development key, not an enclave. Cards it makes are marked "dev key".`}
          </p>
        )}

        <h2 style={{ margin: "1.5rem 0 1rem", fontSize: "var(--s2)" }}>The card</h2>
        <div className="field">
          <span id="win-label" style={{ fontWeight: 600 }}>Window</span>
          <div className="seg" role="group" aria-labelledby="win-label">
            {WINDOWS.map((d) => (
              <button key={d} aria-pressed={days === d} onClick={() => setDays(d)}>{d} days</button>
            ))}
          </div>
        </div>
        <div className="field">
          <label htmlFor="handle">Name on the card (optional)</label>
          <input id="handle" value={handle} maxLength={32} placeholder="@yourname" onChange={(e) => setHandle(e.target.value)} />
          <span className="muted">Letters, digits, _ . @ and -. Leave empty to stay anonymous.</span>
        </div>

        <h2 style={{ margin: "2rem 0 0.5rem", fontSize: "var(--s2)" }}>Your wallets</h2>
        <p className="muted" style={{ marginTop: 0 }}>
          Add each wallet you trade from. To add a second account from the same wallet app, switch to it in the app, then add again. Once a wallet is on a card,
          every later card must include it: a bad wallet cannot be dropped.
        </p>
        {proofs.length > 0 && (
          <ul className="wallet-list">
            {proofs.map((p) => (
              <li key={p.wallet}>
                <span className="ok" aria-label="signed">✓</span>
                <span>{p.wallet}</span>
                <span className="muted">{p.from}</span>
              </li>
            ))}
          </ul>
        )}
        <div className="actions" style={{ marginTop: "0.5rem" }}>
          {wallets.map((w) => (
            <button key={w.name} className="btn ghost" disabled={!!busy || !info} onClick={() => addWallet(w)}>
              {w.icon && <img src={w.icon} alt="" width={20} height={20} />}
              {proofs.length ? `Add another from ${w.name}` : `Sign with ${w.name}`}
            </button>
          ))}
          {wallets.length === 0 && <p className="muted">No Solana wallet found in this browser. Install Phantom, Solflare or Backpack, then reload.</p>}
        </div>

        <div className="actions">
          <button className="btn" disabled={!ready} onClick={makeCard}>
            Make the card from {proofs.length || "no"} wallet{proofs.length === 1 ? "" : "s"}
          </button>
        </div>
        {busy && <p className="muted" role="status">{busy}</p>}
        {err && <div className="error" role="alert">{err}</div>}
        {log.length > 0 && (
          <div className="log" aria-live="polite">
            {log.map((l) => `· ${l}`).join("\n")}
            <div ref={logEnd} />
          </div>
        )}
      </div>
    </>
  );
}
