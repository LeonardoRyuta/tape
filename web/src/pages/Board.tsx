import { FLAG, fmtBps, fmtDate, fmtUsd } from "@tape/core";
import { useEffect, useMemo, useState } from "react";
import { KindTag, cardKind } from "../components/Tape";
import { allCards, latestPerProfile, type CardRow } from "../lib/env";

type Key = "pnl" | "roi" | "dd" | "win" | "date";
const COLS: Array<[Key, string]> = [
  ["pnl", "PnL"],
  ["roi", "Return"],
  ["win", "Win rate"],
  ["dd", "Max drawdown"],
  ["date", "Window end"],
];

const val = (r: CardRow, k: Key): number => {
  const p = r.card.payload;
  switch (k) {
    case "pnl": return p.realizedPnlUsd + p.unrealizedPnlUsd;
    case "roi": return p.roiBps ?? -Infinity;
    case "win": return p.winRateBps ?? -Infinity;
    case "dd": return -(p.maxDrawdownBps ?? Infinity);
    case "date": return p.windowEnd;
  }
};

export function BoardTable({ rows, sortable = false }: { rows: CardRow[]; sortable?: boolean }) {
  const [key, setKey] = useState<Key>("date");
  const sorted = useMemo(() => (sortable ? [...rows].sort((a, b) => val(b, key) - val(a, key)) : rows), [rows, key, sortable]);
  return (
    <div className="scroll-x">
      <table className="board">
        <thead>
          <tr>
            <th scope="col">Trader</th>
            <th scope="col">Days</th>
            {COLS.map(([k, label]) => (
              <th key={k} scope="col" aria-sort={sortable && key === k ? "descending" : undefined}>
                {sortable ? <button onClick={() => setKey(k)}>{label}</button> : label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {sorted.map((r) => {
            const p = r.card.payload;
            const pnl = p.realizedPnlUsd + p.unrealizedPnlUsd;
            return (
              <tr key={r.address}>
                <td>
                  <a href={`#/card/${r.address}`}>{p.handle || "Anonymous"}</a>
                  <KindTag card={r.card} />
                </td>
                <td className="n">{Math.round((p.windowEnd - p.windowStart) / 86400)}</td>
                <td className={`n ${pnl < 0 ? "neg" : ""}`}>{fmtUsd(pnl, { sign: true })}</td>
                <td className={`n ${p.roiBps !== null && p.roiBps < 0 ? "neg" : ""}`}>{fmtBps(p.roiBps, { sign: true })}</td>
                <td className="n">{fmtBps(p.winRateBps)}</td>
                <td className="n">{fmtBps(p.maxDrawdownBps)}</td>
                <td className="n">{fmtDate(p.windowEnd)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export function Board() {
  const [rows, setRows] = useState<CardRow[] | null>(null);
  const [err, setErr] = useState<string>();
  const [showDemo, setShowDemo] = useState(true);
  useEffect(() => {
    allCards(true).then(setRows, (e) => setErr(String(e?.message ?? e)));
  }, []);
  const latest = rows ? latestPerProfile(rows).filter((r) => !(r.card.payload.flags & FLAG.NO_ACTIVITY)) : [];
  const shown = latest.filter((r) => showDemo || cardKind(r.card) !== "demo");
  const hidden = rows ? latestPerProfile(rows).length - latest.length : 0;
  return (
    <>
      <section className="hero">
        <h1>Board</h1>
        <p className="lede">
          The latest card of every trader, read straight from Solana. Sort by any column. A trader cannot delete a card, only publish a newer one.
        </p>
      </section>
      <div className="actions" style={{ marginTop: 0, marginBottom: "1rem" }}>
        <label style={{ display: "inline-flex", gap: "0.5rem", alignItems: "center" }}>
          <input type="checkbox" checked={showDemo} onChange={(e) => setShowDemo(e.target.checked)} />
          Include demo cards (public wallets, ownership not proven)
        </label>
      </div>
      {err && <div className="error">Could not read cards from Solana: {err}</div>}
      {!rows && !err && <p className="muted">Reading cards from Solana…</p>}
      {rows && (shown.length ? <BoardTable rows={shown} sortable /> : <p className="muted">No cards yet. <a href="#/prove">Make the first one.</a></p>)}
      {hidden > 0 && <p className="muted">{hidden} card{hidden > 1 ? "s" : ""} with no trades in the window {hidden > 1 ? "are" : "is"} not listed.</p>}
    </>
  );
}
