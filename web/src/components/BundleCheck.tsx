import { verifyBundle, type BundleVerification, type CardAccount, type ProofBundle } from "@tape/core";
import { useRef, useState } from "react";
import { chain } from "../lib/env";

/**
 * Drop a trader's private bundle (the JSON downloaded when the card was made). Everything runs
 * in this browser: the bundle is never uploaded.
 */
export function BundleCheck({ card, onCard }: { card?: { address: string; account: CardAccount }; onCard?: (address: string) => void }) {
  const [over, setOver] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string>();
  const [res, setRes] = useState<{ v: BundleVerification; wallets: string[]; address: string }>();
  const input = useRef<HTMLInputElement>(null);

  async function run(file: File) {
    setErr(undefined);
    setRes(undefined);
    setBusy(true);
    try {
      const b = JSON.parse(await file.text()) as ProofBundle;
      if (b?.report?.kind !== "tape/private-report/v1") throw new Error("This file is not a Tape bundle.");
      let target = card;
      if (!target) {
        const addr = b.card?.address;
        if (!addr) throw new Error("This bundle does not name its card. Open the card page and check it there.");
        const account = await chain.card(addr);
        if (!account) throw new Error(`No card ${addr} on Solana devnet.`);
        target = { address: addr, account };
        onCard?.(addr);
      }
      // Yield so the "checking" state paints before the engine runs.
      await new Promise((r) => setTimeout(r, 30));
      setRes({ v: verifyBundle(b, target.account.payload), wallets: b.report.wallets, address: target.address });
    } catch (e: any) {
      setErr(e?.message ?? String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <div
        className={`drop${over ? " over" : ""}`}
        role="button"
        tabIndex={0}
        onClick={() => input.current?.click()}
        onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && input.current?.click()}
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          const f = e.dataTransfer.files[0];
          if (f) void run(f);
        }}
      >
        <strong>{busy ? "Checking…" : "Drop a Tape bundle here, or choose the file"}</strong>
        <div className="muted" style={{ marginTop: "0.35rem" }}>The file stays in this browser. Nothing is uploaded.</div>
        <input ref={input} type="file" accept="application/json,.json" hidden onChange={(e) => e.target.files?.[0] && run(e.target.files[0])} />
      </div>
      {err && <div className="error">{err}</div>}
      {res && (
        <div style={{ marginTop: "1rem" }}>
          <h3 style={{ color: res.v.ok ? "var(--green)" : "var(--red)" }}>
            {res.v.ok ? "Every number on this card checks out" : "This bundle does not match the card"}
          </h3>
          <ul className="checks">
            {res.v.checks.map((c) => (
              <li key={c.label} className={c.ok ? "ok" : "bad"}>
                <span className="mark" aria-label={c.ok ? "passed" : "failed"}>{c.ok ? "✓" : "✗"}</span>
                <span>{c.label}</span>
                <span className="detail">{c.detail}</span>
              </li>
            ))}
          </ul>
          {res.v.differences.length > 0 && (
            <table className="board" style={{ marginTop: "1rem" }}>
              <thead><tr><th>Field</th><th>On Solana</th><th>Recomputed</th></tr></thead>
              <tbody>
                {res.v.differences.map((d) => (
                  <tr key={d.field}><td>{d.field}</td><td className="n">{String(d.published)}</td><td className="n">{String(d.recomputed)}</td></tr>
                ))}
              </tbody>
            </table>
          )}
          <p className="muted" style={{ marginTop: "1rem" }}>
            The bundle reveals {res.wallets.length === 1 ? "the wallet" : `the ${res.wallets.length} wallets`} behind this card:{" "}
            <code style={{ fontFamily: "var(--figures)", fontSize: "0.8rem" }}>{res.wallets.join(", ")}</code>. Share a bundle only with people you want to know them.
          </p>
        </div>
      )}
    </div>
  );
}
