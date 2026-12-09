/**
 * Tape attestor HTTP API.
 *
 *   GET  /api/attestor            the attestor key, how it is attested, program, engine
 *   POST /api/session             a challenge for the trader's wallets to sign
 *   POST /api/prove               start a proving job { sessionId, proofs, windowDays, handle }
 *   GET  /api/jobs/:id            progress, then the card and the trader's private bundle
 *   POST /api/demo                (operator only, DEMO_TOKEN) a labelled demo card for a public wallet
 *   GET  /api/registration        (TDX) a co-signed register_attestor_quote transaction for the admin
 *   GET  /c/:card                 share page with Open Graph tags, redirects to the web app
 *   GET  /og/:card.png            share image
 *
 * Nothing about a trader is stored: sessions and jobs live in memory and are dropped after
 * 15 minutes, and a finished job's bundle is deleted the first time it is fetched.
 */
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { parseArgs } from "node:util";
import { ENGINE_VERSION, TapeChain, engineHash, type Challenge, type OwnershipProof } from "@tape/core";
import { CoinGecko } from "./coingecko.js";
import { loadIdentity, type Identity } from "./identity.js";
import { prove, ProveError } from "./prove.js";
import { renderOg, sharePage } from "./og.js";

const { values: args } = parseArgs({ options: { port: { type: "string", default: process.env.PORT || "8787" } } });
const env = process.env;
const RPC_URL = env.RPC_URL || "https://api.devnet.solana.com";
const WEB_URL = (env.WEB_URL || "https://leonardoryuta.github.io/tape/").replace(/\/?$/, "/");
const PUBLIC_URL = env.PUBLIC_URL?.replace(/\/$/, "");
/** Our own public base URL: configured, or as the request reached us (through Phala's gateway, for example). */
function publicBase(req: IncomingMessage): string {
  if (PUBLIC_URL) return PUBLIC_URL;
  const proto = String(req.headers["x-forwarded-proto"] ?? "").split(",")[0] || (req.headers.host?.startsWith("localhost") ? "http" : "https");
  return `${proto}://${req.headers.host ?? `localhost:${args.port}`}`;
}
const ORIGINS = (env.WEB_ORIGINS || "https://leonardoryuta.github.io,http://localhost:5173").split(",").map((s) => s.trim());
const TTL = 15 * 60_000;
const MAX_JOBS = Number(env.MAX_JOBS || 2);

const identity: Identity = await loadIdentity();
const chain = new TapeChain(RPC_URL, env.PROGRAM_ID || undefined);
console.log(`attestor ${identity.signer.address} (${identity.kind}) on ${RPC_URL}`);

interface Session {
  challenge: Challenge;
  created: number;
}
interface Job {
  id: string;
  status: "queued" | "running" | "done" | "failed";
  log: string[];
  created: number;
  result?: unknown;
  error?: string;
}
const sessions = new Map<string, Session>();
const jobs = new Map<string, Job>();
let running = 0;
const queue: Array<() => void> = [];

setInterval(() => {
  const now = Date.now();
  for (const [k, s] of sessions) if (now - s.created > TTL) sessions.delete(k);
  for (const [k, j] of jobs) if (now - j.created > TTL) jobs.delete(k);
}, 60_000).unref();

const rid = () => Buffer.from(crypto.getRandomValues(new Uint8Array(16))).toString("hex");

function cors(req: IncomingMessage, res: ServerResponse) {
  const o = req.headers.origin;
  if (o && ORIGINS.includes(o)) {
    res.setHeader("access-control-allow-origin", o);
    res.setHeader("vary", "origin");
    res.setHeader("access-control-allow-headers", "content-type");
    res.setHeader("access-control-allow-methods", "GET,POST,OPTIONS");
  }
}

function json(res: ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { "content-type": "application/json", "cache-control": "no-store" });
  res.end(JSON.stringify(body));
}

async function readJson(req: IncomingMessage, limit = 64 * 1024): Promise<any> {
  let size = 0;
  const chunks: Buffer[] = [];
  for await (const c of req) {
    size += c.length;
    if (size > limit) throw new ProveError("request too large");
    chunks.push(c);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}");
  } catch {
    throw new ProveError("invalid JSON");
  }
}

async function runJob(job: Job, body: any, session: Session | null) {
  if (running >= MAX_JOBS) await new Promise<void>((r) => queue.push(r));
  running++;
  job.status = "running";
  try {
    const cg = new CoinGecko({ apiKey: env.COINGECKO_API_KEY });
    const proofs: OwnershipProof[] = body.proofs ?? [];
    const req = session
      ? { wallets: proofs.map((p) => p.wallet), challenge: session.challenge, proofs, windowDays: Number(body.windowDays), handle: body.handle }
      : { wallets: [String(body.wallet)], windowDays: Number(body.windowDays), handle: body.handle, demo: true };
    const r = await prove(
      req,
      { identity, cg, chain, onProgress: (m) => job.log.push(m) },
    );
    job.result = { card: r.card, txs: r.txs, payload: r.payload, bundle: r.bundle, reference: r.reference, calls: cg.calls };
    job.status = "done";
  } catch (e: any) {
    job.status = "failed";
    job.error = e instanceof ProveError ? e.message : "proving failed; nothing was published";
    console.error(`job ${job.id} failed:`, e?.message ?? e);
  } finally {
    running--;
    queue.shift()?.();
  }
}

const server = createServer(async (req, res) => {
  cors(req, res);
  if (req.method === "OPTIONS") return res.writeHead(204).end();
  const url = new URL(req.url ?? "/", "http://local");
  const path = url.pathname;
  try {
    if (req.method === "GET" && path === "/api/health") return json(res, 200, { ok: true });

    if (req.method === "GET" && path === "/api/attestor") {
      const onchain = await chain.attestor(identity.signer.address).catch(() => undefined);
      return json(res, 200, {
        attestor: identity.signer.address,
        kind: identity.kind,
        attestation: identity.attestation,
        app: identity.app,
        registered: onchain ?? null,
        program: String(chain.programId),
        rpc: RPC_URL,
        engine: ENGINE_VERSION,
        engineHash: engineHash(),
      });
    }

    if (req.method === "POST" && path === "/api/session") {
      const origin = req.headers.origin && ORIGINS.includes(req.headers.origin) ? new URL(req.headers.origin).host : new URL(WEB_URL).host;
      const now = Date.now();
      const challenge: Challenge = {
        domain: origin,
        sessionId: rid(),
        attestor: identity.signer.address,
        issuedAt: new Date(now).toISOString(),
        expiresAt: new Date(now + 10 * 60_000).toISOString(),
      };
      sessions.set(challenge.sessionId, { challenge, created: now });
      return json(res, 200, { challenge });
    }

    if (req.method === "POST" && path === "/api/prove") {
      const body = await readJson(req);
      const session = sessions.get(body.sessionId);
      if (!session) throw new ProveError("session expired; start again");
      if (!Array.isArray(body.proofs) || !body.proofs.length) throw new ProveError("sign with at least one wallet");
      if (!env.COINGECKO_API_KEY) throw new ProveError("this attestor has no CoinGecko key configured");
      sessions.delete(body.sessionId); // single use
      const job: Job = { id: rid(), status: "queued", log: [], created: Date.now() };
      jobs.set(job.id, job);
      void runJob(job, body, session);
      return json(res, 202, { jobId: job.id });
    }

    if (req.method === "POST" && path === "/api/demo") {
      // Demo cards are labelled UNPROVEN on chain; the token only stops strangers spending our CoinGecko quota.
      const body = await readJson(req);
      if (!env.DEMO_TOKEN || body.token !== env.DEMO_TOKEN) return json(res, 403, { error: "demo cards are made by the operator" });
      if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(String(body.wallet))) throw new ProveError("wallet is not a Solana address");
      const job: Job = { id: rid(), status: "queued", log: [], created: Date.now() };
      jobs.set(job.id, job);
      void runJob(job, body, null);
      return json(res, 202, { jobId: job.id });
    }

    const jm = path.match(/^\/api\/jobs\/([0-9a-f]{32})$/);
    if (req.method === "GET" && jm) {
      const job = jobs.get(jm[1]);
      if (!job) return json(res, 404, { error: "no such job (results are kept for 15 minutes)" });
      const out = { status: job.status, log: job.log, error: job.error, result: job.result };
      if (job.status === "done" || job.status === "failed") jobs.delete(job.id); // hand over once, keep nothing
      return json(res, 200, out);
    }

    if (req.method === "GET" && path === "/api/registration") {
      const { registrationTx } = await import("./registration.js");
      return json(res, 200, await registrationTx(identity, chain, url.searchParams.get("admin") ?? ""));
    }

    const og = path.match(/^\/og\/([1-9A-HJ-NP-Za-km-z]{32,44})\.png$/);
    if (req.method === "GET" && og) {
      const card = await chain.card(og[1]);
      if (!card) return json(res, 404, { error: "no such card" });
      const png = await renderOg(og[1], card);
      res.writeHead(200, { "content-type": "image/png", "cache-control": "public, max-age=86400, immutable" });
      return res.end(png);
    }

    const share = path.match(/^\/c\/([1-9A-HJ-NP-Za-km-z]{32,44})$/);
    if (req.method === "GET" && share) {
      const card = await chain.card(share[1]);
      if (!card) return json(res, 404, { error: "no such card" });
      res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "public, max-age=300" });
      return res.end(sharePage(share[1], card, { webUrl: WEB_URL, publicUrl: publicBase(req) }));
    }

    json(res, 404, { error: "not found" });
  } catch (e: any) {
    if (e instanceof ProveError) return json(res, 400, { error: e.message });
    console.error(e);
    json(res, 500, { error: "internal error" });
  }
});

server.listen(Number(args.port), () => console.log(`listening on :${args.port}`));
