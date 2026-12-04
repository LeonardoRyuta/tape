import type { CardPayload, Challenge, OwnershipProof, ProofBundle } from "@tape/core";
import { API_URL } from "./env";

export interface AttestorInfo {
  attestor: string;
  kind: "dev" | "tdx";
  attestation?: { teeType: number; measurement: string; quoteHash: string; quoteHex?: string; mrtd?: string; reportData?: string };
  app?: { appId?: string; composeHash?: string; instanceId?: string };
  registered: { mode: string; active: boolean; expiresAt: number } | null;
  program: string;
  engine: string;
  engineHash: string;
}

export interface JobResult {
  card?: string;
  txs: string[];
  payload: CardPayload;
  bundle: ProofBundle;
  reference: Array<{ wallet: string; realizedUsd: number | null; unrealizedUsd: number | null }>;
  calls: number;
}

export interface JobState {
  status: "queued" | "running" | "done" | "failed";
  log: string[];
  error?: string;
  result?: JobResult;
}

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  let r: Response;
  try {
    r = await fetch(API_URL + path, { ...init, headers: { "content-type": "application/json", ...(init?.headers ?? {}) } });
  } catch {
    throw new Error(`The attestor at ${API_URL} is not reachable. Cards can still be viewed and checked; making one needs the attestor.`);
  }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error ?? `attestor answered ${r.status}`);
  return j as T;
}

export const api = {
  attestor: () => call<AttestorInfo>("/api/attestor"),
  session: () => call<{ challenge: Challenge }>("/api/session", { method: "POST", body: "{}" }).then((r) => r.challenge),
  prove: (body: { sessionId: string; proofs: OwnershipProof[]; windowDays: number; handle: string }) =>
    call<{ jobId: string }>("/api/prove", { method: "POST", body: JSON.stringify(body) }),
  job: (id: string) => call<JobState>(`/api/jobs/${id}`),
};
