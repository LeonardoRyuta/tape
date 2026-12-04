import {
  AccountRole,
  address,
  createSolanaRpc,
  getAddressEncoder,
  getProgramDerivedAddress,
  type Address,
  type Instruction,
} from "@solana/kit";
import {
  ACCOUNT_DISC, CARD_SIZE, PROGRAM_ID, SEEDS, decodeAttestor, decodeBinding, decodeCard, decodeProfile, ixData,
  type AttestorAccount, type BindingAccount, type CardAccount, type ProfileAccount,
} from "./accounts.js";
import { b58encode, hexToBytes } from "./bytes.js";

const SYSTEM_PROGRAM = address("11111111111111111111111111111111");

function b64ToBytes(s: string): Uint8Array {
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** Read access and instruction builders for the tape program. Works in Node and the browser. */
export class TapeChain {
  readonly rpc: ReturnType<typeof createSolanaRpc>;
  readonly programId: Address;

  constructor(rpcUrl: string, programId: string = PROGRAM_ID) {
    this.rpc = createSolanaRpc(rpcUrl);
    this.programId = address(programId);
  }

  async pda(seeds: Uint8Array[]): Promise<Address> {
    const [p] = await getProgramDerivedAddress({ programAddress: this.programId, seeds });
    return p;
  }
  configPda() {
    return this.pda(SEEDS.config);
  }
  attestorPda(key: string) {
    return this.pda(SEEDS.attestor(getAddressEncoder().encode(address(key)) as Uint8Array));
  }
  profilePda(profileIdHex: string) {
    return this.pda(SEEDS.profile(hexToBytes(profileIdHex)));
  }
  bindingPda(tagHex: string) {
    return this.pda(SEEDS.binding(hexToBytes(tagHex)));
  }
  cardPda(profileIdHex: string, seq: number) {
    return this.pda(SEEDS.card(hexToBytes(profileIdHex), seq));
  }

  /** Public RPCs rate-limit: retry 429s and transport errors with backoff. */
  async retry<T>(f: () => Promise<T>, tries = 6): Promise<T> {
    for (let i = 0; ; i++) {
      try {
        return await f();
      } catch (e: any) {
        if (i >= tries - 1 || !/429|Too Many|fetch failed|Failed to fetch|ECONNRESET|ETIMEDOUT|50[23]/.test(String(e?.message ?? e))) throw e;
        await new Promise((r) => setTimeout(r, 800 * 2 ** i));
      }
    }
  }

  async data(addr: string): Promise<Uint8Array | undefined> {
    const { value } = await this.retry(() => this.rpc.getAccountInfo(address(addr), { encoding: "base64", commitment: "confirmed" }).send());
    return value ? b64ToBytes(value.data[0]) : undefined;
  }

  async attestor(key: string): Promise<AttestorAccount | undefined> {
    const d = await this.data(await this.attestorPda(key));
    return d ? decodeAttestor(d) : undefined;
  }
  async profile(id: string): Promise<ProfileAccount | undefined> {
    const d = await this.data(await this.profilePda(id));
    return d ? decodeProfile(d) : undefined;
  }
  async binding(tag: string): Promise<BindingAccount | undefined> {
    const d = await this.data(await this.bindingPda(tag));
    return d ? decodeBinding(d) : undefined;
  }
  async card(addr: string): Promise<CardAccount | undefined> {
    const d = await this.data(addr);
    return d ? decodeCard(d) : undefined;
  }

  /** Every card, for the leaderboard. */
  async allCards(): Promise<Array<{ address: string; card: CardAccount }>> {
    const res: any = await this.retry(() => this.rpc
      .getProgramAccounts(this.programId, {
        encoding: "base64",
        commitment: "confirmed",
        filters: [{ dataSize: BigInt(CARD_SIZE) }, { memcmp: { offset: 0n, bytes: b58encode(ACCOUNT_DISC.Card) as any, encoding: "base58" } }],
      })
      .send());
    const out: Array<{ address: string; card: CardAccount }> = [];
    for (const a of res) {
      try {
        out.push({ address: String(a.pubkey), card: decodeCard(b64ToBytes(a.account.data[0])) });
      } catch {
        /* skip malformed */
      }
    }
    return out;
  }

  private ix(accounts: Instruction["accounts"], data: Uint8Array): Instruction {
    return { programAddress: this.programId, accounts, data } as Instruction;
  }

  // Account metas. `signer` metas carry the address only; the caller attaches signers when sending.
  static w = (a: string) => ({ address: address(a), role: AccountRole.WRITABLE });
  static ro = (a: string) => ({ address: address(a), role: AccountRole.READONLY });
  static s = (a: string) => ({ address: address(a), role: AccountRole.READONLY_SIGNER });
  static ws = (a: string) => ({ address: address(a), role: AccountRole.WRITABLE_SIGNER });

  async initializeIx(admin: string) {
    return this.ix([TapeChain.ws(admin), TapeChain.w(await this.configPda()), TapeChain.ro(SYSTEM_PROGRAM)], ixData.initialize());
  }

  async registerAttestorDevIx(admin: string, attestor: string) {
    return this.ix(
      [TapeChain.ws(admin), TapeChain.ro(await this.configPda()), TapeChain.s(attestor), TapeChain.w(await this.attestorPda(attestor)), TapeChain.ro(SYSTEM_PROGRAM)],
      ixData.registerAttestorDev(),
    );
  }

  async registerAttestorQuoteIx(admin: string, attestor: string, a: { teeType: number; measurement: Uint8Array; quoteHash: Uint8Array; expiresAt: number }) {
    return this.ix(
      [TapeChain.ws(admin), TapeChain.ro(await this.configPda()), TapeChain.s(attestor), TapeChain.w(await this.attestorPda(attestor)), TapeChain.ro(SYSTEM_PROGRAM)],
      ixData.registerAttestorQuote(a.teeType, a.measurement, a.quoteHash, a.expiresAt),
    );
  }

  async bindIx(attestor: string, tagHex: string, profileIdHex: string) {
    return this.ix(
      [
        TapeChain.ws(attestor),
        TapeChain.w(await this.attestorPda(attestor)),
        TapeChain.w(await this.profilePda(profileIdHex)),
        TapeChain.w(await this.bindingPda(tagHex)),
        TapeChain.ro(SYSTEM_PROGRAM),
      ],
      ixData.bind(hexToBytes(tagHex), hexToBytes(profileIdHex)),
    );
  }

  async publishIx(attestor: string, profileIdHex: string, seq: number, payload: Uint8Array) {
    const card = await this.cardPda(profileIdHex, seq);
    return {
      card,
      ix: this.ix(
        [
          TapeChain.ws(attestor),
          TapeChain.w(await this.attestorPda(attestor)),
          TapeChain.w(await this.profilePda(profileIdHex)),
          TapeChain.w(card),
          TapeChain.ro(SYSTEM_PROGRAM),
        ],
        ixData.publish(hexToBytes(profileIdHex), seq, payload),
      ),
    };
  }
}
