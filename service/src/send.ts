import {
  appendTransactionMessageInstruction,
  createTransactionMessage,
  getBase64EncodedWireTransaction,
  getSignatureFromTransaction,
  pipe,
  setTransactionMessageFeePayerSigner,
  setTransactionMessageLifetimeUsingBlockhash,
  signTransactionMessageWithSigners,
  type Instruction,
  type Signature,
  type TransactionSigner,
} from "@solana/kit";
import type { TapeChain } from "@tape/core";

/** Attach signers to metas whose address matches one of them. */
function withSigners(ix: Instruction, signers: TransactionSigner[]): Instruction {
  return {
    ...ix,
    accounts: ix.accounts?.map((m: any) => {
      const s = signers.find((x) => x.address === m.address);
      return s && (m.role === 2 || m.role === 3) ? { ...m, signer: s } : m;
    }),
  } as Instruction;
}

/** Builds, signs, sends and waits for confirmation. Returns the signature. */
export async function sendTx(chain: TapeChain, feePayer: TransactionSigner, instructions: Instruction[], extraSigners: TransactionSigner[] = []): Promise<string> {
  const signers = [feePayer, ...extraSigners];
  const { value: blockhash } = await chain.rpc.getLatestBlockhash({ commitment: "confirmed" }).send();
  let msg: any = pipe(
    createTransactionMessage({ version: 0 }),
    (m) => setTransactionMessageFeePayerSigner(feePayer, m),
    (m) => setTransactionMessageLifetimeUsingBlockhash(blockhash, m),
  );
  for (const i of instructions) msg = appendTransactionMessageInstruction(withSigners(i, signers), msg);
  const tx = await signTransactionMessageWithSigners(msg);
  const sig = getSignatureFromTransaction(tx as any);
  try {
    await chain.rpc.sendTransaction(getBase64EncodedWireTransaction(tx as any) as any, { encoding: "base64", preflightCommitment: "confirmed" }).send();
  } catch (e: any) {
    const why: string | undefined = e?.cause?.message;
    const logs: string[] = e?.context?.logs ?? e?.cause?.context?.logs ?? [];
    throw new Error(`${e.message}${why ? `: ${why}` : ""}${logs.length ? `\n    ${logs.slice(-8).join("\n    ")}` : ""}`, { cause: e });
  }
  for (let i = 0; i < 60; i++) {
    const { value } = await chain.rpc.getSignatureStatuses([sig as Signature]).send();
    const st = value[0];
    if (st?.err) throw new Error(`transaction ${sig} failed: ${JSON.stringify(st.err, (_, v) => (typeof v === "bigint" ? v.toString() : v))}`);
    if (st?.confirmationStatus === "confirmed" || st?.confirmationStatus === "finalized") return sig;
    await new Promise((r) => setTimeout(r, 1000));
  }
  throw new Error(`transaction ${sig} not confirmed in 60s`);
}
