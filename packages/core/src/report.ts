import { canonicalJson, sha256Hex } from "./bytes.js";
import { ENGINE_VERSION, METHOD } from "./constants.js";
import type { Scorecard } from "./engine.js";
import type { EvidenceHeader, Evidence } from "./evidence.js";
import type { CardPayload } from "./payload.js";

/** Identifies the exact scoring method: the engine version and every method constant. */
export function engineHash(): string {
  return sha256Hex(canonicalJson({ engine: ENGINE_VERSION, method: METHOD }));
}

/**
 * The trader's private report. Returned only to the trader, never stored by the service.
 * Its hash is published in the card, so the trader can later show it to anyone and they can
 * check it is the report behind that card.
 */
export interface PrivateReport {
  kind: "tape/private-report/v1";
  wallets: string[];
  salt: string;
  commitment: string;
  profileId: string;
  handle: string;
  windowStart: number;
  windowEnd: number;
  issuedAt: number;
  engine: string;
  engineHash: string;
  scorecard: Scorecard;
  evidence: EvidenceHeader[];
  evidenceRoot: string;
  truncated: boolean;
}

export function reportHash(r: PrivateReport): string {
  return sha256Hex(canonicalJson(r));
}

/** The full bundle: the report plus every raw response, enough to re-run the computation offline. */
export interface ProofBundle {
  report: PrivateReport;
  bodies: Record<string, string>; // evidence id -> body
  card?: { address: string; payload: CardPayload; tx?: string };
}

export function bundleEvidence(b: ProofBundle): Evidence[] {
  return b.report.evidence.map((h) => ({ ...h, body: b.bodies[h.id] ?? "" }));
}
