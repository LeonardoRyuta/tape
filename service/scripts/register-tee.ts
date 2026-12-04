/**
 * Admin side of TEE registration. The attestor, running in a Phala TDX VM, publishes:
 *   GET /api/attestor      its Solana key and a TDX quote whose report_data commits to that key
 *   GET /api/registration  a register_attestor_quote transaction it has already co-signed
 * This script checks both, then signs as the config admin and sends it. Nothing is signed
 * unless every check passes.
 *
 *   pnpm register-tee --url https://<app>-8787.<gateway> [--admin ../keys/deployer.json] [--fund 0.3] [--dry-run]
 */
import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import {
  AccountRole, address, assertIsFullySignedTransaction, createKeyPairFromBytes, createKeyPairSignerFromBytes, getBase64EncodedWireTransaction,
  getBase64Encoder, getCompiledTransactionMessageDecoder, getTransactionDecoder, partiallySignTransaction, type Instruction,
} from "@solana/kit";
import { TapeChain, bytesToHex, hexToBytes, ixData, sha256Hex } from "@tape/core";
import { sendTx, withRetry } from "../src/send.js";
import { parseTdxQuote, reportDataFor } from "../src/tdx.js";

const { values: a } = parseArgs({
  options: { url: { type: "string" }, admin: { type: "string", default: "../keys/deployer.json" }, fund: { type: "string", default: "0.3" }, "dry-run": { type: "boolean", default: false } },
});
if (!a.url) throw new Error("--url is required (the attestor's public base URL)");
const base = a.url.replace(/\/+$/, "");
const get = async (p: string) => {
  const r = await fetch(`${base}${p}`);
  if (!r.ok) throw new Error(`${p}: HTTP ${r.status} ${await r.text()}`);
  return r.json() as Promise<any>;
};
const chain = new TapeChain(process.env.RPC_URL || "https://api.devnet.solana.com", process.env.PROGRAM_ID || undefined);
const adminBytes = Uint8Array.from(JSON.parse(readFileSync(a.admin!, "utf8")));
const adminKeys = await createKeyPairFromBytes(adminBytes);
const admin = await createKeyPairSignerFromBytes(adminBytes);

const fail = (m: string): never => {
  console.error(`REFUSED: ${m}`);
  process.exit(1);
};
const ok = (m: string) => console.log(`  ok  ${m}`);

console.log(`checking ${base}`);
const att = await get("/api/attestor");
if (att.kind !== "tdx" || !att.attestation?.quoteHex) fail(`attestor is not running in a TEE (kind: ${att.kind})`);
if (att.program !== String(chain.programId)) fail(`attestor is configured for program ${att.program}`);
const quote = hexToBytes(att.attestation.quoteHex);
if (sha256Hex(quote) !== att.attestation.quoteHash) fail("quote hash does not match the quote");
ok(`quote hash ${att.attestation.quoteHash.slice(0, 16)}…`);
const q = parseTdxQuote(quote);
if (q.reportData !== bytesToHex(reportDataFor(att.attestor))) fail("quote report_data does not commit to the attestor key");
ok(`quote report_data commits to attestor key ${att.attestor}`);
if (q.rtmr3 !== att.attestation.measurement) fail("published measurement is not the quote's RTMR3");
ok(`RTMR3 ${q.rtmr3.slice(0, 16)}…${att.app?.composeHash ? ` (compose hash ${String(att.app.composeHash).slice(0, 16)}…)` : ""}`);

const reg = await get(`/api/registration?admin=${admin.address}`);
if (reg.attestor !== att.attestor || reg.quoteHash !== att.attestation.quoteHash || reg.measurement !== q.rtmr3) fail("registration does not match the attestation");

const tx = getTransactionDecoder().decode(getBase64Encoder().encode(reg.tx)) as any;
const msg = getCompiledTransactionMessageDecoder().decode(tx.messageBytes) as any;
const keys: string[] = msg.staticAccounts.map(String);
if (keys[0] !== admin.address) fail("fee payer is not the admin");
if (msg.instructions.length !== 1) fail(`transaction has ${msg.instructions.length} instructions, expected 1`);
const ix = msg.instructions[0];
if (keys[ix.programAddressIndex] !== String(chain.programId)) fail("instruction is not for the tape program");
const expectedIx = await chain.registerAttestorQuoteIx(admin.address, att.attestor, {
  teeType: 5, measurement: hexToBytes(q.rtmr3), quoteHash: hexToBytes(att.attestation.quoteHash), expiresAt: Number(reg.expiresAt),
});
const accts = (ix.accountIndices ?? []).map((i: number) => keys[i]);
if (accts.join() !== expectedIx.accounts!.map((m: any) => String(m.address)).join()) fail(`unexpected accounts ${accts.join(", ")}`);
const expected = ixData.registerAttestorQuote(5, hexToBytes(q.rtmr3), hexToBytes(att.attestation.quoteHash), BigInt(reg.expiresAt));
if (bytesToHex(new Uint8Array(ix.data)) !== bytesToHex(expected)) fail("instruction data is not register_attestor_quote with these values");
if (!tx.signatures[att.attestor]) fail("attestor has not co-signed");
ok(`transaction: register_attestor_quote(TDX, RTMR3, quote hash, expires ${new Date(Number(reg.expiresAt) * 1000).toISOString().slice(0, 10)})`);

if (a["dry-run"]) {
  console.log("dry run: all checks passed, nothing signed");
  process.exit(0);
}

const signed = await partiallySignTransaction([adminKeys], tx);
assertIsFullySignedTransaction(signed);
await withRetry(() => chain.rpc.sendTransaction(getBase64EncodedWireTransaction(signed) as any, { encoding: "base64", preflightCommitment: "confirmed" }).send());
for (let i = 0; i < 40; i++) {
  await new Promise((r) => setTimeout(r, 1500));
  const st = await chain.attestor(att.attestor);
  if (st) {
    ok(`registered: attestor ${att.attestor} is ${st.mode}, expires ${new Date(st.expiresAt * 1000).toISOString().slice(0, 10)}`);
    break;
  }
}

// The attestor pays rent and fees for bindings and cards.
const lamports = BigInt(Math.round(Number(a.fund) * 1e9));
if (lamports > 0n) {
  const data = new Uint8Array(12);
  new DataView(data.buffer).setUint32(0, 2, true);
  new DataView(data.buffer).setBigUint64(4, lamports, true);
  const transfer = {
    programAddress: address("11111111111111111111111111111111"),
    accounts: [{ address: admin.address, role: AccountRole.WRITABLE_SIGNER, signer: admin }, { address: address(att.attestor), role: AccountRole.WRITABLE }],
    data,
  } as Instruction;
  console.log(`funded attestor with ${a.fund} SOL: ${await sendTx(chain, admin, [transfer])}`);
}
