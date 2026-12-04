/**
 * End-to-end check of the ownership path against a running attestor:
 * a fresh wallet asks for a challenge, signs it, and asks for a card. The wallet has no
 * trades, so the card comes back flagged NO_ACTIVITY, but every step is the real one:
 * challenge, ed25519 signature, CoinGecko reads, scoring, bind and publish on devnet.
 *
 *   pnpm smoke [--api http://localhost:8787]
 */
import { parseArgs } from "node:util";
import { ed25519 } from "@noble/curves/ed25519.js";
import { b58encode, flagNames, ownershipMessage, type Challenge } from "@tape/core";

const { values: a } = parseArgs({ options: { api: { type: "string", default: "http://localhost:8787" }, days: { type: "string", default: "30" } } });
const api = a.api!.replace(/\/$/, "");
const post = async (p: string, body: unknown) => {
  const r = await fetch(api + p, { method: "POST", headers: { "content-type": "application/json", origin: "http://localhost:5173" }, body: JSON.stringify(body) });
  const j = await r.json();
  if (!r.ok) throw new Error(`${p}: ${j.error}`);
  return j;
};

const sk = ed25519.utils.randomSecretKey();
const wallet = b58encode(ed25519.getPublicKey(sk));
console.log(`fresh wallet ${wallet}`);
const { challenge } = (await post("/api/session", {})) as { challenge: Challenge };
const message = ownershipMessage(challenge, wallet);
const signature = b58encode(ed25519.sign(new TextEncoder().encode(message), sk));
const { jobId } = await post("/api/prove", { sessionId: challenge.sessionId, proofs: [{ wallet, signature }], windowDays: Number(a.days), handle: "smoke_test" });
for (;;) {
  await new Promise((r) => setTimeout(r, 1500));
  const j = await (await fetch(`${api}/api/jobs/${jobId}`)).json();
  if (j.status === "failed") throw new Error(j.error);
  if (j.status === "done") {
    console.log(j.log.map((l: string) => `  · ${l}`).join("\n"));
    console.log(`card ${j.result.card}\nflags ${flagNames(j.result.payload.flags).join(", ")}`);
    console.log(`bundle: ${j.result.bundle.report.evidence.length} evidence items, report ${j.result.bundle.report.kind}`);
    break;
  }
}

// Negative checks: a signature from another key, and a reused session, must both be refused.
async function expectRefusal(label: string, f: () => Promise<unknown>) {
  try {
    const r: any = await f();
    if (r?.jobId) {
      for (;;) {
        await new Promise((res) => setTimeout(res, 1000));
        const j = await (await fetch(`${api}/api/jobs/${r.jobId}`)).json();
        if (j.status === "failed") return console.log(`refused (${label}): ${j.error}`);
        if (j.status === "done") throw new Error(`${label} was accepted`);
      }
    }
    throw new Error(`${label} was accepted`);
  } catch (e: any) {
    if (String(e.message).endsWith("was accepted")) throw e;
    console.log(`refused (${label}): ${e.message}`);
  }
}
const s2 = ((await post("/api/session", {})) as { challenge: Challenge }).challenge;
const other = ed25519.utils.randomSecretKey();
await expectRefusal("signature from another key", () =>
  post("/api/prove", { sessionId: s2.sessionId, proofs: [{ wallet, signature: b58encode(ed25519.sign(new TextEncoder().encode(ownershipMessage(s2, wallet)), other)) }], windowDays: 30 }),
);
await expectRefusal("reused session", () => post("/api/prove", { sessionId: challenge.sessionId, proofs: [{ wallet, signature }], windowDays: 30 }));
console.log("smoke ok");
