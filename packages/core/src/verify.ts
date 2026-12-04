import { walletCommitment } from "./binding.js";
import { ENGINE_VERSION } from "./constants.js";
import { deriveInput } from "./derive.js";
import { FLAG, score } from "./engine.js";
import { checkEvidence } from "./evidence.js";
import { decodePayload, encodePayload, toPayload, type CardPayload } from "./payload.js";
import { bundleEvidence, engineHash, reportHash, type ProofBundle } from "./report.js";

export interface Check {
  label: string;
  ok: boolean;
  detail: string;
}

export interface BundleVerification {
  ok: boolean;
  checks: Check[];
  /** Fields where the recomputed card differs from the published one. */
  differences: Array<{ field: string; published: unknown; recomputed: unknown }>;
}

/**
 * Checks a trader's private bundle against a published card, with nothing but the bundle and
 * the card's bytes: every CoinGecko response matches its hash and the evidence root, the report
 * is the one the card commits to, the wallets open the commitment, and re-running the engine on
 * the evidence gives back the published card, byte for byte.
 */
export function verifyBundle(bundle: ProofBundle, published: CardPayload): BundleVerification {
  const r = bundle.report;
  const checks: Check[] = [];
  const add = (label: string, ok: boolean, detail: string) => checks.push({ label, ok, detail });
  const differences: BundleVerification["differences"] = [];

  const evidence = bundleEvidence(bundle);
  const ev = checkEvidence(evidence, r.evidenceRoot);
  add(
    "CoinGecko responses are intact",
    ev.ok && r.evidenceRoot === published.evidenceRoot,
    ev.badBodies.length
      ? `${ev.badBodies.length} response bodies do not match their hashes`
      : ev.root !== r.evidenceRoot
        ? "evidence root does not match the report"
        : r.evidenceRoot !== published.evidenceRoot
          ? "the card commits to different evidence"
          : `${evidence.length} responses hash to the evidence root in the card`,
  );

  const rh = reportHash(r);
  add("The report is the one behind this card", rh === published.reportHash, rh === published.reportHash ? `report hash ${rh.slice(0, 16)}…` : "report hash differs from the card");

  const cm = walletCommitment(r.salt, r.wallets);
  add(
    "The wallets open the card's commitment",
    cm === published.commitment && r.wallets.length === published.walletCount,
    cm === published.commitment ? `${r.wallets.length} wallet${r.wallets.length > 1 ? "s" : ""} with the report's salt` : "commitment differs",
  );

  const eh = engineHash();
  const sameEngine = eh === published.engineHash;
  add(
    "This verifier runs the same engine",
    sameEngine,
    sameEngine ? `${ENGINE_VERSION} (${eh.slice(0, 16)}…)` : `the card was computed by ${r.engine}; this page runs ${ENGINE_VERSION}`,
  );

  let recomputedOk = false;
  try {
    const input = deriveInput(evidence, { wallets: r.wallets, windowStart: r.windowStart, windowEnd: r.windowEnd, truncated: r.truncated });
    const s = score(input);
    const extraFlags = published.flags & (FLAG.REPLAY | FLAG.UNPROVEN);
    const mine = decodePayload(
      encodePayload(
        toPayload(s, {
          attestor: published.attestor, commitment: r.commitment, handle: r.handle, issuedAt: r.issuedAt, evidenceRoot: r.evidenceRoot,
          reportHash: rh, engineHash: eh, profileId: r.profileId, boundSince: published.boundSince, extraFlags,
        }),
      ),
    );
    for (const k of Object.keys(published) as (keyof CardPayload)[]) {
      if (k === "engineHash" && !sameEngine) continue;
      if (JSON.stringify(published[k]) !== JSON.stringify(mine[k])) differences.push({ field: k, published: published[k], recomputed: mine[k] });
    }
    recomputedOk = differences.length === 0;
    add(
      "Re-running the engine gives the same card",
      recomputedOk,
      recomputedOk ? `${s.trades} swaps, ${s.closedPositions} closed positions, every published field matches` : `${differences.length} field${differences.length > 1 ? "s" : ""} differ`,
    );
  } catch (e: any) {
    add("Re-running the engine gives the same card", false, e?.message ?? String(e));
  }

  return { ok: checks.every((c) => c.ok), checks, differences };
}
