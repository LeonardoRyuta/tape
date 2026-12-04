/**
 * One-time devnet setup after deploying the program:
 *   initialize (the admin key becomes config admin) and register the local dev attestor.
 *
 *   pnpm setup [--admin ../keys/deployer.json] [--fund 0.3]
 */
import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { AccountRole, address, createKeyPairSignerFromBytes, type Instruction } from "@solana/kit";
import { TapeChain } from "@tape/core";
import { devIdentity } from "../src/identity.js";
import { sendTx } from "../src/send.js";

const { values: a } = parseArgs({ options: { admin: { type: "string", default: "../keys/deployer.json" }, fund: { type: "string", default: "0.3" } } });
const admin = await createKeyPairSignerFromBytes(Uint8Array.from(JSON.parse(readFileSync(a.admin, "utf8"))));
const chain = new TapeChain(process.env.RPC_URL || "https://api.devnet.solana.com", process.env.PROGRAM_ID || undefined);
const id = await devIdentity(process.env.TAPE_KEYS_DIR || "../keys");

if (!(await chain.data(await chain.configPda()))) {
  console.log(`initialize: ${await sendTx(chain, admin, [await chain.initializeIx(admin.address)])}`);
} else console.log("config exists");

const att = await chain.attestor(id.signer.address);
if (!att) {
  console.log(`register dev attestor ${id.signer.address}: ${await sendTx(chain, admin, [await chain.registerAttestorDevIx(admin.address, id.signer.address)], [id.signer])}`);
} else console.log(`attestor ${id.signer.address} already registered (${att.mode})`);

const lamports = BigInt(Math.round(Number(a.fund) * 1e9));
if (lamports > 0n) {
  const data = new Uint8Array(12);
  new DataView(data.buffer).setUint32(0, 2, true);
  new DataView(data.buffer).setBigUint64(4, lamports, true);
  const ix = {
    programAddress: address("11111111111111111111111111111111"),
    accounts: [{ address: admin.address, role: AccountRole.WRITABLE_SIGNER, signer: admin }, { address: id.signer.address, role: AccountRole.WRITABLE }],
    data,
  } as Instruction;
  console.log(`funded attestor with ${a.fund} SOL: ${await sendTx(chain, admin, [ix])}`);
}
