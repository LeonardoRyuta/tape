/** Display helpers shared by the web app, the share image and the CLI. */

export function fmtUsd(x: number | null | undefined, opts: { sign?: boolean } = {}): string {
  if (x === null || x === undefined || !Number.isFinite(x)) return "n/a";
  const sign = x < 0 ? "−" : opts.sign && x > 0 ? "+" : "";
  const a = Math.abs(x);
  let s: string;
  if (a >= 1e9) s = `${trim(a / 1e9)}B`;
  else if (a >= 1e6) s = `${trim(a / 1e6)}M`;
  else if (a >= 1e4) s = `${trim(a / 1e3)}k`;
  else s = a.toLocaleString("en-US", { maximumFractionDigits: a < 10 ? 2 : 0 });
  return `${sign}$${s}`;
}

function trim(v: number): string {
  return v >= 100 ? v.toFixed(0) : v >= 10 ? v.toFixed(1).replace(/\.0$/, "") : v.toFixed(2).replace(/\.?0+$/, "");
}

export function fmtBps(bps: number | null | undefined, opts: { sign?: boolean } = {}): string {
  if (bps === null || bps === undefined) return "n/a";
  const pct = bps / 100;
  const sign = pct < 0 ? "−" : opts.sign && pct > 0 ? "+" : "";
  const a = Math.abs(pct);
  return `${sign}${a >= 100 ? a.toFixed(0) : a >= 10 ? a.toFixed(0) : a.toFixed(1).replace(/\.0$/, "")}%`;
}

export function fmtPct(x: number | null | undefined, opts: { sign?: boolean } = {}): string {
  return x === null || x === undefined || !Number.isFinite(x) ? "n/a" : fmtBps(x * 10_000, opts);
}

export function fmtDuration(secs: number | null | undefined): string {
  if (secs === null || secs === undefined || !Number.isFinite(secs)) return "n/a";
  if (secs < 60) return `${Math.round(secs)}s`;
  if (secs < 3600) return `${Math.round(secs / 60)}m`;
  if (secs < 86400 * 2) return `${(secs / 3600).toFixed(secs < 36000 ? 1 : 0).replace(/\.0$/, "")}h`;
  return `${Math.round(secs / 86400)}d`;
}

export function fmtDate(unix: number): string {
  return new Date(unix * 1000).toISOString().slice(0, 10);
}

export function fmtProfitFactor(pfX100: number | null | "inf"): string {
  if (pfX100 === null) return "n/a";
  if (pfX100 === "inf") return "∞";
  return (pfX100 / 100).toFixed(2);
}
