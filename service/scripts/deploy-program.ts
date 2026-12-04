/**
 * Deploys (or upgrades) the tape program on devnet with the upgradeable BPF loader, from
 * Node, for machines without the Solana CLI. Same steps as `solana program deploy`:
 * create a buffer, write the binary in chunks, then DeployWithMaxDataLen (or Upgrade).
 *
 *   pnpm deploy-program --so path/to/tape.so [--program ../keys/tape-program.json] [--payer ../keys/deployer.json]
 *
 * Prints the sha256 of the binary so it can be matched to the CI artifact.
 */
import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import {
  AccountRole, address, createKeyPairSignerFromBytes, createSolanaRpc, getProgramDerivedAddress, getAddressEncoder,
  type Instruction, type KeyPairSigner,
} from "@solana/kit";
import { TapeChain, sha256Hex } from "@tape/core";
import { sendTx } from "../src/send.js";

const { values: a } = parseArgs({
  options: {
    so: { type: "string" },
    program: { type: "string", default: "../keys/tape-program.json" },
    payer: { type: "string", default: "../keys/deployer.json" },
    rpc: { type: "string", default: process.env.RPC_URL || "https://api.devnet.solana.com" },
    chunk: { type: "string", default: "900" },
    "dry-run": { type: "boolean", default: false },
  },
});
if (!a.so) throw new Error("--so is required");

const LOADER = address("BPFLoaderUpgradeab1e11111111111111111111111");
const SYSTEM = address("11111111111111111111111111111111");
const RENT = address("SysvarRent111111111111111111111111111111111");
const CLOCK = address("SysvarC1ock11111111111111111111111111111111");

const load = async (p: string) => createKeyPairSignerFromBytes(Uint8Array.from(JSON.parse(readFileSync(p, "utf8"))));
const payer = await load(a.payer);
const programKp = await load(a.program);
const so = readFileSync(a.so);
const rpc = createSolanaRpc(a.rpc);
const chain = new TapeChain(a.rpc, programKp.address);

console.log(`program ${programKp.address}\nbinary ${so.length} bytes, sha256 ${sha256Hex(new Uint8Array(so))}\npayer ${payer.address}`);

const u32 = (n: number) => { const b = Buffer.alloc(4); b.writeUInt32LE(n); return b; };
const u64 = (n: number | bigint) => { const b = Buffer.alloc(8); b.writeBigUInt64LE(BigInt(n)); return b; };
const meta = (addr: string, role: AccountRole, signer?: KeyPairSigner) => ({ address: address(addr), role, ...(signer ? { signer } : {}) });

function createAccountIx(from: KeyPairSigner, to: KeyPairSigner, lamports: bigint, space: number, owner: string): Instruction {
  const data = Buffer.concat([u32(0), u64(lamports), u64(space), Buffer.from(getAddressEncoder().encode(address(owner)))]);
  return { programAddress: SYSTEM, accounts: [meta(from.address, AccountRole.WRITABLE_SIGNER, from), meta(to.address, AccountRole.WRITABLE_SIGNER, to)], data } as Instruction;
}

const rentFor = async (space: number) => BigInt(await rpc.getMinimumBalanceForRentExemption(BigInt(space)).send());
const BUFFER_META = 37; // UpgradeableLoaderState::Buffer header
const PROGRAMDATA_META = 45;
const PROGRAM_SIZE = 36;

const existing = await rpc.getAccountInfo(programKp.address, { encoding: "base64" }).send();
const upgrading = !!existing.value;
const need = (await rentFor(BUFFER_META + so.length)) + (upgrading ? 0n : (await rentFor(PROGRAMDATA_META + so.length)) + (await rentFor(PROGRAM_SIZE)));
const bal = (await rpc.getBalance(payer.address).send()).value;
console.log(`${upgrading ? "upgrade" : "first deploy"}: needs about ${(Number(need) / 1e9).toFixed(3)} SOL (+ fees), payer has ${(Number(bal) / 1e9).toFixed(3)} SOL`);
if (a["dry-run"]) process.exit(0);
if (bal < need + 50_000_000n) throw new Error("payer balance too low");

// 1. Buffer
const bufferSeed = crypto.getRandomValues(new Uint8Array(32));
const { createKeyPairSignerFromPrivateKeyBytes } = await import("@solana/kit");
const buffer = await createKeyPairSignerFromPrivateKeyBytes(bufferSeed);
console.log(`buffer ${buffer.address}`);
const initBuffer: Instruction = { programAddress: LOADER, accounts: [meta(buffer.address, AccountRole.WRITABLE), meta(payer.address, AccountRole.READONLY)], data: u32(0) } as Instruction;
await sendTx(chain, payer, [createAccountIx(payer, buffer, await rentFor(BUFFER_META + so.length), BUFFER_META + so.length, LOADER), initBuffer], [buffer]);

// 2. Write chunks, a few in flight at a time; resend any that fail.
const chunk = Number(a.chunk);
const offsets: number[] = [];
for (let o = 0; o < so.length; o += chunk) offsets.push(o);
const writeIx = (o: number): Instruction =>
  ({
    programAddress: LOADER,
    accounts: [meta(buffer.address, AccountRole.WRITABLE), meta(payer.address, AccountRole.READONLY_SIGNER, payer)],
    data: Buffer.concat([u32(1), u32(o), u64(Math.min(chunk, so.length - o)), so.subarray(o, o + chunk)]),
  }) as Instruction;
let pending = offsets;
for (let round = 0; pending.length && round < 5; round++) {
  const failed: number[] = [];
  for (let i = 0; i < pending.length; i += 12) {
    await Promise.all(
      pending.slice(i, i + 12).map((o) => sendTx(chain, payer, [writeIx(o)]).catch(() => failed.push(o))),
    );
    process.stdout.write(`\r  wrote ${Math.min(i + 12, pending.length)}/${pending.length} chunks (round ${round + 1})`);
  }
  pending = failed;
  console.log(failed.length ? `\n  ${failed.length} chunks to retry` : "");
}
if (pending.length) throw new Error("could not write every chunk; buffer left open for retry");

// Verify the buffer matches the binary before deploying.
const bufAcc = await rpc.getAccountInfo(buffer.address, { encoding: "base64" }).send();
const written = Buffer.from(bufAcc.value!.data[0], "base64").subarray(BUFFER_META);
if (!written.equals(so)) throw new Error("buffer contents do not match the binary");
console.log("buffer verified");

// 3. Deploy or upgrade
const [programData] = await getProgramDerivedAddress({ programAddress: LOADER, seeds: [getAddressEncoder().encode(programKp.address)] });
if (!upgrading) {
  const deployIx: Instruction = {
    programAddress: LOADER,
    accounts: [
      meta(payer.address, AccountRole.WRITABLE_SIGNER, payer),
      meta(programData, AccountRole.WRITABLE),
      meta(programKp.address, AccountRole.WRITABLE),
      meta(buffer.address, AccountRole.WRITABLE),
      meta(RENT, AccountRole.READONLY),
      meta(CLOCK, AccountRole.READONLY),
      meta(SYSTEM, AccountRole.READONLY),
      meta(payer.address, AccountRole.READONLY_SIGNER, payer),
    ],
    data: Buffer.concat([u32(2), u64(so.length)]),
  } as Instruction;
  const sig = await sendTx(chain, payer, [createAccountIx(payer, programKp, await rentFor(PROGRAM_SIZE), PROGRAM_SIZE, LOADER), deployIx], [programKp]);
  console.log(`deployed: ${sig}`);
} else {
  const upgradeIx: Instruction = {
    programAddress: LOADER,
    accounts: [
      meta(programData, AccountRole.WRITABLE),
      meta(programKp.address, AccountRole.WRITABLE),
      meta(buffer.address, AccountRole.WRITABLE),
      meta(payer.address, AccountRole.WRITABLE),
      meta(RENT, AccountRole.READONLY),
      meta(CLOCK, AccountRole.READONLY),
      meta(payer.address, AccountRole.READONLY_SIGNER, payer),
    ],
    data: u32(3),
  } as Instruction;
  console.log(`upgraded: ${await sendTx(chain, payer, [upgradeIx])}`);
}
console.log(`payer now has ${(Number((await rpc.getBalance(payer.address).send()).value) / 1e9).toFixed(3)} SOL`);
