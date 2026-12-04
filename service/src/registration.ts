import {
  address, appendTransactionMessageInstruction, createNoopSigner, createTransactionMessage, getBase64EncodedWireTransaction,
  partiallySignTransactionMessageWithSigners, pipe, setTransactionMessageFeePayerSigner, setTransactionMessageLifetimeUsingBlockhash,
  type Instruction,
} from "@solana/kit";
import { hexToBytes, type TapeChain } from "@tape/core";
import type { Identity } from "./identity.js";
import { ProveError } from "./prove.js";

/**
 * For a TDX attestor: a register_attestor_quote transaction that the attestor has already
 * co-signed inside the enclave. The admin checks the quote (scripts/register-tee.ts), signs as
 * fee payer and sends it. The enclave key never leaves the enclave.
 */
export async function registrationTx(identity: Identity, chain: TapeChain, admin: string) {
  if (identity.kind !== "tdx" || !identity.attestation) throw new ProveError("this attestor is not running in a TEE");
  if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(admin)) throw new ProveError("?admin=<address> is required");
  const days = Number(process.env.ATTESTATION_DAYS || 14);
  const expiresAt = Math.floor(Date.now() / 1000) + days * 86400;
  const ix = await chain.registerAttestorQuoteIx(admin, identity.signer.address, {
    teeType: identity.attestation.teeType,
    measurement: hexToBytes(identity.attestation.measurement),
    quoteHash: hexToBytes(identity.attestation.quoteHash),
    expiresAt,
  });
  const withSigner = { ...ix, accounts: ix.accounts!.map((m: any) => (m.address === identity.signer.address ? { ...m, signer: identity.signer } : m)) } as Instruction;
  const { value: blockhash } = await chain.rpc.getLatestBlockhash({ commitment: "confirmed" }).send();
  const msg = pipe(
    createTransactionMessage({ version: 0 }),
    (m) => setTransactionMessageFeePayerSigner(createNoopSigner(address(admin)), m),
    (m) => setTransactionMessageLifetimeUsingBlockhash(blockhash, m),
    (m) => appendTransactionMessageInstruction(withSigner, m),
  );
  const tx = await partiallySignTransactionMessageWithSigners(msg as any);
  return {
    attestor: identity.signer.address,
    admin,
    measurement: identity.attestation.measurement,
    quoteHash: identity.attestation.quoteHash,
    expiresAt,
    tx: getBase64EncodedWireTransaction(tx as any),
  };
}
