import {
  DAY, ENGINE_VERSION, FLAG, demoProfileId, demoTag, encodePayload, engineHash, evidenceRootHex, newProfileId,
  randomSaltHex, reportHash, score, sortWallets, toPayload, verifyOwnership, walletCommitment, walletTag,
  type CardPayload, type Challenge, type OwnershipProof, type PrivateReport, type ProofBundle, type Scorecard, type TapeChain,
} from "@tape/core";
import type { CoinGecko } from "./coingecko.js";
import { cgReference, collect, DEFAULT_COLLECT } from "./collect.js";
import type { Identity } from "./identity.js";
import { sendTx } from "./send.js";

export const WINDOWS = [30, 90, 180] as const;
export const MAX_WALLETS = 16;

export interface ProveRequest {
  wallets: string[];
  /** Required unless `demo`: one signature per wallet over the session challenge. */
  challenge?: Challenge;
  proofs?: OwnershipProof[];
  windowDays: number;
  handle?: string;
  /**
   * Demo card from a public wallet without an ownership proof. Labelled UNPROVEN on the card,
   * and bound in a separate demo namespace so it never blocks the real owner from binding.
   */
  demo?: boolean;
  /** Fixed window end, for replaying a recording. Defaults to now. */
  windowEnd?: number;
}

export interface ProveDeps {
  identity: Identity;
  cg: CoinGecko;
  /** Omit to compute without publishing (local mode). */
  chain?: TapeChain;
  now?: () => number;
  onProgress?: (msg: string) => void;
  collectOptions?: Partial<typeof DEFAULT_COLLECT>;
}

export interface ProveResult {
  scorecard: Scorecard;
  payload: CardPayload;
  bundle: ProofBundle;
  card?: string;
  txs: string[];
  reference: ReturnType<typeof cgReference>;
}

export class ProveError extends Error {}

const BASE58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

export function cleanHandle(h: string | undefined): string {
  const s = (h ?? "").trim().replace(/[^\p{L}\p{N}_.@-]/gu, "");
  let out = "";
  for (const ch of s) {
    if (new TextEncoder().encode(out + ch).length > 32) break;
    out += ch;
  }
  return out;
}

export async function prove(req: ProveRequest, deps: ProveDeps): Promise<ProveResult> {
  const now = deps.now ?? (() => Math.floor(Date.now() / 1000));
  const log = deps.onProgress ?? (() => {});
  const { identity, cg, chain } = deps;
  const attestor = identity.signer.address;

  // 1. Who is asking, and do they control these wallets?
  if (!WINDOWS.includes(req.windowDays as any)) throw new ProveError(`window must be one of ${WINDOWS.join(", ")} days`);
  const wallets = sortWallets(req.wallets.map((w) => w.trim()));
  if (!wallets.length) throw new ProveError("add at least one wallet");
  if (wallets.length > MAX_WALLETS) throw new ProveError(`at most ${MAX_WALLETS} wallets`);
  for (const w of wallets) if (!BASE58.test(w)) throw new ProveError(`not a Solana address: ${w}`);
  if (!req.demo) {
    if (!req.challenge || !req.proofs) throw new ProveError("ownership proofs are required");
    if (req.challenge.attestor !== attestor) throw new ProveError("challenge was issued for another attestor");
    for (const w of wallets) {
      const p = req.proofs.find((x) => x.wallet === w);
      if (!p) throw new ProveError(`missing signature for ${w}`);
      const v = verifyOwnership(req.challenge, p);
      if (!v.ok) throw new ProveError(`${w}: ${v.reason}`);
    }
    log(`verified ownership of ${wallets.length} wallet${wallets.length > 1 ? "s" : ""}`);
  }

  // 2. Which profile do these wallets belong to?
  const tagOf = (w: string) => (req.demo ? demoTag(identity.bindingSecret, w) : walletTag(identity.bindingSecret, w));
  const tags = wallets.map(tagOf);
  let profileId = req.demo ? demoProfileId(identity.bindingSecret, wallets) : newProfileId(identity.bindingSecret, wallets);
  let seq = 0;
  let boundSince = now();
  const newTags: string[] = [...tags];
  if (chain) {
    const bindings = await Promise.all(tags.map((t) => chain.binding(t)));
    const profiles = new Set(bindings.filter(Boolean).map((b) => b!.profile));
    if (profiles.size > 1) throw new ProveError("these wallets are bound to different Tape profiles; a wallet can belong to one trader only");
    if (profiles.size === 1) {
      profileId = [...profiles][0];
      const p = await chain.profile(profileId);
      if (!p) throw new ProveError("profile account missing");
      const bound = bindings.filter((b) => b?.profile === profileId);
      if (bound.length < p.walletCount) {
        throw new ProveError(
          `this profile has ${p.walletCount} wallets bound and you signed with ${bound.length} of them. Wallets can be added, never removed: sign with all of them.`,
        );
      }
      seq = p.cards;
      boundSince = Math.min(...bound.map((b) => b!.boundAt));
      newTags.length = 0;
      tags.forEach((t, i) => !bindings[i] && newTags.push(t));
      log(`existing profile: ${p.walletCount} wallets bound since ${new Date(boundSince * 1000).toISOString().slice(0, 10)}, ${p.cards} earlier cards`);
    }
  }

  // 3. Read the history and score it.
  const windowEnd = req.windowEnd ?? now();
  const windowStart = windowEnd - req.windowDays * DAY;
  const { input, truncated } = await collect(cg, wallets, { windowStart, windowEnd, ...DEFAULT_COLLECT, ...deps.collectOptions, onProgress: log });
  const scorecard = score(input);
  log(`scored ${scorecard.trades} swaps over ${scorecard.tokens} tokens: ${scorecard.closedPositions} closed positions`);

  // 4. Commit, hash and sign.
  const salt = randomSaltHex();
  const commitment = walletCommitment(salt, wallets);
  const headers = cg.evidence.map(({ body: _b, ...h }) => h);
  const evidenceRoot = evidenceRootHex(headers);
  const handle = cleanHandle(req.handle);
  const issuedAt = now();
  const eh = engineHash();
  const report: PrivateReport = {
    kind: "tape/private-report/v1",
    wallets, salt, commitment, profileId, handle, windowStart, windowEnd, issuedAt,
    engine: ENGINE_VERSION, engineHash: eh, scorecard, evidence: headers, evidenceRoot, truncated,
  };
  const extraFlags = (cg.route === "fixture" ? FLAG.REPLAY : 0) | (req.demo ? FLAG.UNPROVEN : 0);
  const payload = toPayload(scorecard, {
    attestor, commitment, handle, issuedAt, evidenceRoot, reportHash: reportHash(report), engineHash: eh, profileId, boundSince, extraFlags,
  });
  const bytes = encodePayload(payload);
  const bundle: ProofBundle = { report, bodies: Object.fromEntries(cg.evidence.map((e) => [e.id, e.body])) };
  const reference = cgReference(cg);

  // 5. Publish: bind new wallets, then the card. The attestor signs and pays; no trader wallet appears.
  const txs: string[] = [];
  let card: string | undefined;
  if (chain) {
    for (let i = 0; i < newTags.length; i += 3) {
      const ixs = await Promise.all(newTags.slice(i, i + 3).map((t) => chain.bindIx(attestor, t, profileId)));
      txs.push(await sendTx(chain, identity.signer, ixs));
    }
    if (newTags.length) log(`bound ${newTags.length} new wallet${newTags.length > 1 ? "s" : ""} to the profile`);
    // issued_at must be fresh when the card lands.
    const pub = await chain.publishIx(attestor, profileId, seq, bytes);
    txs.push(await sendTx(chain, identity.signer, [pub.ix]));
    card = pub.card;
    bundle.card = { address: card, payload, tx: txs[txs.length - 1] };
    log(`card ${seq + 1} published`);
  } else {
    bundle.card = { address: "", payload };
  }
  return { scorecard, payload, bundle, card, txs, reference };
}
