import { sha256Hex, type Evidence, type EvidenceKind } from "@tape/core";

/**
 * CoinGecko Pro API client that records every response as evidence.
 *  - "pro": live, with an Analyst-or-higher key (wallet endpoints need Analyst).
 *  - "fixture": replays recorded evidence by URL, so the whole pipeline runs with no key.
 */
const PRO = "https://pro-api.coingecko.com/api/v3";

export interface CgOptions {
  apiKey?: string;
  fixture?: Evidence[];
  concurrency?: number;
  fetchImpl?: typeof fetch;
}

export class CoinGecko {
  readonly evidence: Evidence[] = [];
  private active = 0;
  private queue: Array<() => void> = [];
  private byUrl = new Map<string, Evidence>();
  calls = 0;

  constructor(private opts: CgOptions) {
    if (!opts.apiKey && !opts.fixture) throw new Error("CoinGecko needs COINGECKO_API_KEY (Analyst plan or higher) or a fixture");
    for (const e of opts.fixture ?? []) this.byUrl.set(e.url, e);
  }

  get route(): Evidence["route"] {
    return this.opts.fixture ? "fixture" : "pro";
  }

  /** GET an onchain path (relative to /onchain) and record it. */
  async get(kind: EvidenceKind, path: string, query: Record<string, string>, params: Record<string, string>): Promise<any> {
    const qs = new URLSearchParams(query).toString();
    const url = `${PRO}/onchain${path}${qs ? `?${qs}` : ""}`;
    let status: number;
    let body: string;
    let fetchedAt: string;
    if (this.opts.fixture) {
      const rec = this.byUrl.get(url);
      if (!rec) throw new Error(`fixture has no response for ${url}`);
      ({ status, body, fetchedAt } = rec);
    } else {
      fetchedAt = new Date().toISOString();
      const res = await this.limited(() => this.fetchRetry(url));
      status = res.status;
      body = await res.text();
    }
    this.calls++;
    const ev: Evidence = { id: `e${this.evidence.length}`, kind, url, fetchedAt, status, body, bodySha256: sha256Hex(body), params, route: this.route };
    this.evidence.push(ev);
    if (status !== 200) throw new CoinGeckoError(status, url, body.slice(0, 300));
    return JSON.parse(body);
  }

  private async limited<T>(fn: () => Promise<T>): Promise<T> {
    const max = this.opts.concurrency ?? 6;
    if (this.active >= max) await new Promise<void>((r) => this.queue.push(r));
    this.active++;
    try {
      return await fn();
    } finally {
      this.active--;
      this.queue.shift()?.();
    }
  }

  private async fetchRetry(url: string, tries = 5): Promise<Response> {
    const f = this.opts.fetchImpl ?? fetch;
    let last: Response | undefined;
    for (let i = 0; i < tries; i++) {
      last = await f(url, { headers: { accept: "application/json", "x-cg-pro-api-key": this.opts.apiKey! } });
      if (last.status !== 429 && last.status < 500) return last;
      const ra = Number(last.headers.get("retry-after"));
      await new Promise((r) => setTimeout(r, Number.isFinite(ra) && ra > 0 ? ra * 1000 : 1500 * 2 ** i));
    }
    return last!;
  }
}

export class CoinGeckoError extends Error {
  constructor(public status: number, public url: string, public bodyStart: string) {
    super(`CoinGecko ${status} for ${url}: ${bodyStart}`);
  }
}
