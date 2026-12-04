# Tape research: attestation, wallet proofs, sharing, privacy, Anchor

Researched 4 Dec 2026 (hackathon deadline 15 Dec 2026). Every claim has a source URL. Where sources disagree or I could not confirm something, the text says so. Short quotes only.

---

## TL;DR: recommendations

1. **Enclave key.** Generate the card-signing ed25519 key inside the CVM and bind it to a TDX quote. Put `report_data[0..32]` = the pubkey and `report_data[32..64]` = a recent Solana slot hash. This is the same layout Solana Confidential Compute (SCC) Mode A uses, so you can register with SCC later without changing anything. Register `{pubkey, quote_sha256, compose_hash, registered_slot}` in a Tape `Signer` PDA.
2. **Sign and pay with the enclave key.** The enclave key signs and pays for every `publish_card` tx. The user's wallet never signs or pays, so nothing onchain links the card to a wallet. The program checks `signer == registered attested key`, and the card account also stores a detached ed25519 signature over canonical card bytes so it can be verified offline.
3. **Wallet proofs.** Use SIWS (`solana:signIn`) per wallet, with one server-issued `requestId`/nonce shared across the bundle. Put the enclave pubkey in `resources` so the proofs only work for this enclave. Fallbacks, in order: `solana:signMessage` with the identical text, then `solana:signOffchainMessage` (Ledger), then a signed but never-broadcast memo tx.
4. **Commitment.** `sha256("tape/commit/v1" || salt32 || sorted(wallet_pubkeys))`, with a random salt that is returned only to the user. Without a salt, the commitment can be brute-forced against known wallets.
5. **Privacy.** Never publish exact USD PnL, exact trade counts, or token lists. Publish bucketed or rounded metrics (log-scale PnL bands, win rate to 5 pp, trade-count bands, months active). The reason: CoinGecko's own `top_traders` and `wallets/{address}/pnl` endpoints let anyone compute exact PnL for candidate wallets and match it.
6. **Sharing.** Each card gets a page with a 1200x630 OG image (`next/og` `ImageResponse` or satori + resvg) and `twitter:card=summary_large_image`. Treat Blinks as optional: X shows them only to users with a wallet extension, and only for registry-approved actions.
7. **Verification page.** In the browser, run `@phala/dcap-qvl` (pure JS) on the stored quote, check report_data against the pubkey, replay RTMR3 to get compose-hash, and compare with the published `docker-compose` (images pinned by `@sha256`). Link to `proof.t16z.com` for people who want a visual check.
8. **SCC is a stretch goal.** It is devnet, unaudited, and its TDX allowlist is controlled by the Foundation's `PolicyRegistry` authority (max 8 measurements per backend). Mention SCC compatibility in the pitch, but don't block on it.

---

## 1. Phala dstack (Intel TDX CVM)

### 1.1 SDK: `@phala/dstack-sdk`

Source: README on jsDelivr/npm, https://cdn.jsdelivr.net/npm/@phala/dstack-sdk/README.md

The SDK now has **two API generations**. Pick the one that matches the dstack OS version your CVM runs.

| | `DstackClient` (v1, "0.6.0-x targets dstack 0.6.0+") | `DstackClientV0` (deprecated, frozen) |
|---|---|---|
| Key | `getKey(domain, algorithm, rootEpoch?, appEpoch?)`. `algorithm` must be `'secp256k1'` or `'ed25519'` (no default). Returns `key` (32 B), `public_key`, `signature_chain` (2 links), epochs | `getKey(path?, purpose?, algorithm?)` returns `{ key, signature_chain }` |
| Quote | `attest(reportData)` returns a MessagePack `VersionedAttestation`. For `tdx`, `platform.data.quote` + `event_log` | `getQuote(reportData)` returns `{ quote (hex), event_log (JSON string) }` |
| TLS | `issueCert` | `getTlsKey` |
| Info | `info()` gives flat `app_id`, `compose_hash`, `app_compose`... | `info()` includes `tcb_info`, `compose_hash` |

- Older names still appear in tutorials: `deriveKey` became `getTlsKey`, and `tdxQuote` became `getQuote`. Some Phala doc snippets import `@dstack/sdk`, so check the package name before copying.
- Solana helper: `import { toKeypairSecure } from '@phala/dstack-sdk/solana'` (needs `@solana/web3.js` as an opt-in peer dep since 0.5.8). It takes **v0** responses. The unhashed `toKeypair` is migration-only and warns.
- `getComposeHash(compose)` from `@phala/dstack-sdk/get-compose-hash` is a pure function. It only matches what's attested if the **exact serialized bytes** are deployed.
- The README says not to hold assets in a getKey-derived wallet, because the key depends on the KMS root. For Tape, keep only a small devnet SOL balance on the fee payer.
- **Phala Cloud OS version is unconfirmed.** The Phala Cloud OS-image API example shows `dstack-0.5.5-...` (https://docs.phala.com/api-reference/cvms/list-available-os-images.md), so at deploy time check `await client.version()`/`info()`. If the CVM runs 0.5.x, use `DstackClientV0` + `getQuote`.

The container must mount the socket (https://docs.phala.com/phala-cloud/attestation/get-attestation.md):

```yaml
services:
  tape:
    image: ghcr.io/<org>/tape-service@sha256:<digest>   # pin by digest
    volumes:
      - /var/run/dstack.sock:/var/run/dstack.sock
```

### 1.2 `report_data` rules

- 64 bytes. The SDK **throws** above 64 B. It does not hash for you. Shorter values are zero-padded. You must pass a value (`''` if none). https://docs.phala.com/phala-cloud/attestation/get-attestation.md
- v1 `attest` behaves the same: longer input "is an error, not a truncation" (guest-api-v1 spec, https://github.com/Dstack-TEE/dstack/blob/master/docs/guest-api-v1.md).

**Recommended Tape layout (matches SCC Mode A):**

```ts
// inside CVM, at boot
import { DstackClientV0 as DstackClient } from '@phala/dstack-sdk'; // or DstackClient on 0.6+
import * as ed from '@noble/ed25519';

const sk = ed.utils.randomSecretKey();            // ephemeral, never leaves enclave
const pk = await ed.getPublicKeyAsync(sk);         // 32 bytes
const slotHash = await getRecentSlotHash();       // 32 bytes from SlotHashes sysvar / getBlock
const reportData = Buffer.concat([pk, slotHash]); // exactly 64 bytes
const { quote, event_log } = await new DstackClient().getQuote(reportData);
```

### 1.3 Stable vs. ephemeral key: a design decision

- dstack KMS app keys are **tied to `app_id`, not compose hash**: "Key derivation is tied to the `app_id`, not to the compose hash" (https://docs.phala.com/phala-cloud/key-management/updating-with-onchain-kms). A `getKey`-derived signing key therefore **stays the same across code upgrades**. That is convenient, but it means the key alone does not tell you which code version signed a card.
- **Recommendation:**
  - **Card signing key** = an ephemeral random key per boot, bound to that boot's quote. Each boot registers a new `Signer` record. Old cards stay verifiable because old records stay onchain.
  - **Stable getKey-derived secrets** are still useful for (a) an HMAC key for per-wallet nullifiers (see section 5.4), which must survive restarts, and (b) optionally sealing state.
  - Include `compose_hash` in each signed card payload, so a reader can see which build produced it.

### 1.4 KMS "signature chain"

Spec: https://github.com/Dstack-TEE/dstack/blob/master/docs/guest-api-v1.md

- `signature_chain[0]`: the app root key signs the key claim `LP("dstack-guest-v1-key-claim")||LP(alg)||LP(domain)||LP(pubkey)`. The digest is keccak256, the signature is recoverable secp256k1 (r||s||v, low-S).
- `signature_chain[1]`: the KMS root key signs `"dstack-kms-issued" || ":" || app_id || sec1_compressed(app_root_pubkey)`, again keccak256 + recoverable secp256k1.
- ed25519 keys are supported. The claim then carries the 32-byte RFC 8032 key. Link 0 is still secp256k1 (inferred from the structure; the spec doesn't say this explicitly).
- **Anchoring:** take the KMS root pubkey from an independent source, either `DstackKms.kmsInfo().k256Pubkey` onchain or a pinned value. Do **not** use a value read from the CVM under test. The SDK "no longer ships `verifySignature`/`verifySignatureChain`" (README), so you have to implement the 6-step check yourself (keccak + secp256k1 recover, e.g. `@noble/curves/secp256k1` + `@noble/hashes/sha3`).
- **Usefulness for Tape:** this chain proves "key K belongs to app_id X under KMS root R". It does **not** prove which compose/code produced K, and with Phala's hosted (non-onchain) KMS, R is Phala-operated. So it adds to the TDX quote but doesn't replace it. For the hackathon, rely on the quote. Mention the chain as a continuity proof if you use a getKey-derived signing key.

### 1.5 How a verifier checks a Tape quote

Sources: https://docs.phala.com/phala-cloud/attestation/verify-your-application, https://docs.phala.com/phala-cloud/attestation/verify-the-platform.md

1. **Quote signature / TCB.** Use one of these:
   - local: `@phala/dcap-qvl`, a pure-JS port for Node and the browser. It uses Phala's PCCS by default. Avoid `@phala/dcap-qvl-web` <= 0.3.3 and `-node` (CVE-2026-22696 / GHSA-796p-j2gh-9m2q; the advisory recommends the pure-JS package). https://osv.dev/vulnerability/CVE-2026-22696
   - Phala API: `POST https://cloud-api.phala.com/api/v1/attestations/verify` with body `{"hex": "<quote>"}`, then check `quote.verified`.
   - human UI: TEE Attestation Explorer at https://proof.t16z.com.
   - Rust: `dcap-qvl` crate (https://docs.rs/crate/dcap-qvl/0.6.1).
2. **report_data.** Check that `[0..32] == card signer pubkey` and that `[32..64]` is a slot hash at or near `registered_slot`.
3. **RTMR3 replay.** Start from 48 zero bytes. For each event with `imr == 3`, compute `rtmr = SHA384(rtmr || digest)` and compare with the quote's RTMR3. Boot events: `compose-hash`, `instance-id`, `key-provider`. The docs warn that the SDK's listed `replayRtmrs()` may not be exported; use the dstack Rust impl, trust-center, or `dstack-examples/attestation/rtmr3-based/verify.py`. Calculator: https://rtmr3-calculator.vercel.app/
4. **Compose hash.** Check that `sha256(app_compose)` equals the `compose-hash` event payload, and that every image is `@sha256:` pinned. Publish `app-compose.json` in the repo so anyone can recompute the hash.
5. **Platform (optional / stretch).** Use `dstacktee/dstack-verifier:latest` (`POST /verify`, which needs `vm_config`) to check MRTD/RTMR0-2 against the OS image. The `key-provider` event identifies the KMS. Full KMS checks are done via https://github.com/Phala-Network/trust-center
6. **Onchain governance (only with onchain KMS):** `cast call <DstackApp> "allowedComposeHashes(bytes32)" <hash>`.

**For Tape:** expose `GET /attestation` (`quote`, `event_log`, `vm_config`) and `GET /info` from the service. Pin the quote bytes too: store `sha256(quote)` onchain in the `Signer` PDA and the full quote on Arweave/IPFS or a static file. That way verification still works after the CVM is gone, which matters for judges looking after the hackathon.

### 1.6 Phala Cloud CLI deploy flow

Sources: https://unpkg.com/phala/README.md (v1.1.x), https://docs.phala.com/phala-cloud/phala-cloud-cli/deploy.md

```bash
npm i -g phala          # or: npx phala ...
phala login             # browser device flow (older docs: `phala auth login` + API key)
phala deploy            # from dir containing docker-compose.yml; --name, --region in docs
phala link              # writes phala.toml so later cmds know the CVM
phala logs
phala apps              # list CVMs
phala ps                # containers in a CVM
phala instance-types
# update existing: phala deploy --cvm-id <id> --compose ./docker-compose.yml
```

- `phala.toml` supports `public_logs = true`. Leave it off, because logs could include wallet addresses. Also make sure the service never logs addresses.
- Older syntax still in the docs: `phala cvms create --name ... --compose ... --env-file .env`. Flags have changed across versions, so run `phala deploy --help` first.
- Secrets (CoinGecko API key): use encrypted env vars (`encryptEnvVars` in the SDK encrypts them to the KMS pubkey). They are not part of compose-hash, which is correct for secrets. Document this in the verifier page: the env var is not code.

### 1.7 Cost

- `tdx.small` (1 vCPU / 2 GB / 20 GB) is about **$0.058-0.06/hr**, roughly **$1.40/day, $15 for the remaining 11 days, ~$43/month**. Storage costs $0.000139/GB/hr even when the CVM is stopped. The docs mention a 24 h minimum on restart. https://cloud.phala.com/about/instance-types, https://docs.phala.com/phala-cloud/pricing
- Free credit amount: unconfirmed. Older posts say $20 or $400, so check the dashboard.

---

## 2. Solana Confidential Compute (SCC), Solana Foundation + Nito

Launched 13 Nov 2026. Sources: https://solana.ai/blog/nito-solana-confidential-compute, https://github.com/solana-foundation/confidential-compute, https://solanacompass.com/news/solana-foundation-and-nito-launch-solana-confidential-compute-on-devnet-to-verify-private-ai-onchain

**What it does.** A CVM-generated signing key is put into a hardware report alongside a recent slot hash. An onchain program verifies the report and writes a record holding the key, the hardware type, and an expiry. Consumers then check that record, which the Foundation describes as costing "at most 1,500 compute units".

**Devnet IDs** (from the repo README):

| Item | Address |
|---|---|
| Verifier `solana-confidential-compute-verifier` | `EKfHCTnsbRQfURsdmzkmuoxUx7DVt8WsQ5X7t49ZZZh` |
| Consumer reference | `A5cSGHXvQmAejZSVu3D1HwMuaVBJnrt2khz7GVy4cUZZ` |
| PolicyRegistry PDA | `2FX8HZqEXr7x8kHzkhy4KPUuViVt9M6xqhFTB12jaDUf` |
| secp256r1 precompile (TDX path) | `Secp256r1SigVerify1111111111111111111111111` |

**Packages:**
- Rust crates: `solana-confidential-compute-core`, `-crypto`, `-cpi` (consumer helpers, solana-program 2.2), `-sdk`.
- npm: `@solana/confidential-compute`.
- Binaries: a `-cli` and a `-sidecar`; the sidecar has an `intel-tdx` mode, binds `127.0.0.1:8080`, and defaults to `DRY_RUN=true`.

**Mode A record:**
- `AttestedSignerAccount` PDA with seeds `[b"attested_signer_v2", signer_pubkey]`, 154 bytes.
- Contains `expires_slot` and `expires_unix_timestamp`.
- `EnclaveType`/source for TDX is 5.
- `REPORT_DATA[0..32]` = workload ed25519 pubkey, `[32..64]` = slot hash. Nonces older than 150 slots are rejected.

**Consuming it:** `assert_attestation_signer` (in the `-cpi` crate) checks:
- owner and discriminator
- the workload signature against the stored pubkey
- the measurement and platform that the caller pins
- that the PDA re-derives correctly
- expiry, against the Clock sysvar

There is also an Anchor zero-copy adapter. Mode B (`assert_attestation_atomic`) verifies within the same transaction via instruction introspection.

**TDX path:**
- Two steps: `issue_tdx_challenge`, then `verify_tdx_qe_report` and `verify_tdx_quote`, about 75k CU total by program-test estimate.
- The quote source checks `/var/run/dstack.sock` first, so it's dstack-friendly.
- **Caveats:**
  - The README says these TDX instructions are in the source tree and you must "Deploy a build of this tree", so the deployed devnet program may not include them.
  - The policy allowlist (`BackendPolicy`, max 8 measurements per backend) is set by the `PolicyRegistry.authority` via `set_backend_policy`, and there is no documented self-service path. A Tape measurement on Phala would not be allowlisted unless you deploy your own copy (new program ID + your own registry).

**Maturity:** "Not audited. Not for production use." Layouts "can change without notice". Crate version 0.1.0 under tag v1.0.0. Hardware evidence so far is from GCP SEV-SNP and AWS Nitro captures.

**How Tape should use it:**
- Adopt the **same report_data layout** and an ed25519 workload key now.
- Keep Tape's own `Signer` PDA as the source of truth.
- If there's time in the last few days, deploy your own SCC verifier on devnet with your own `PolicyRegistry`, and enroll Tape's TDX measurement. `publish_card` could then call `assert_attestation_signer` instead of checking an admin-registered key, which turns "admin says this key is attested" into "chain verified the quote".
- Pitch line: "SCC-compatible attestation layout; onchain quote verification when SCC TDX ships on the shared verifier."

---

## 3. Wallet ownership proofs

### 3.1 SIWS (Phantom spec, Wallet Standard `solana:signIn`)

Spec: https://github.com/phantom/sign-in-with-solana

- **Input** (`SolanaSignInInput`, all optional): `domain`, `address`, `statement` (no newlines), `uri`, `version`, `chainId` (`mainnet|devnet|...` or `solana:*`), `nonce` (>= 8 alphanumeric chars), `issuedAt`, `expirationTime`, `notBefore` (ISO 8601), `requestId`, `resources` (URIs).
- **Output:** `account`, `signedMessage`, `signature`, `signatureType` (`"ed25519"`). The wallet builds the message, so always verify the **bytes it actually signed**.
- **Message header:** `${domain} wants you to sign in with your Solana account:\n${address}`, followed by the statement and the advanced fields.
- **Helpers:** `@solana/wallet-standard-util` has `verifySignIn(input, output)`, which parses, compares to input, rebuilds the text, and verifies, and `createSignInMessageText`. The spec notes Phantom's `issuedAt` tolerance is 10 minutes.

**Tape message (per wallet):**

```
tape.example wants you to sign in with your Solana account:
<WALLET>

Prove I control this wallet for one Tape scorecard. No transaction, no fees.

URI: https://tape.example/new
Version: 1
Chain ID: mainnet
Nonce: <server nonce, 16+ chars>
Issued At: 2026-12-04T10:00:00Z
Expiration Time: 2026-12-04T10:10:00Z
Request ID: <bundle id, same for all wallets in this card>
Resources:
- tape:enclave:<base58 enclave pubkey>
- tape:program:<program id>
```

Why each field matters:
- **domain binding**: phishing resistance. Wallets warn on domain mismatch.
- **nonce**: single-use. The enclave issues it and burns it on use.
- **expiry**: 10 min.
- **requestId**: ties N wallets into one bundle.
- **`resources` naming the enclave key**: a proof captured elsewhere cannot be replayed to a different service or enclave.
- Use `Chain ID: mainnet` because the trading history is mainnet, even though cards are written to devnet.

**Multiple wallets:**
- Each wallet signs its own message with the same requestId.
- In Phantom, the user switches the active account and you call `signIn` again, or uses another wallet extension. Plan the UI as "Add another wallet", showing the list of proven addresses, all stored client-side and sent to the enclave over TLS that terminates inside the CVM. Use dstack's RA-TLS / gateway in TLS-passthrough mode if possible. Otherwise note that the Phala gateway terminates TLS, which is a trust assumption to state.
- Enforce `MAX_WALLETS` (e.g. 10) and reject duplicates.

**Server verification** (Node, inside the CVM):

```ts
import { verifySignIn } from '@solana/wallet-standard-util';
// or manual:
import * as ed from '@noble/ed25519';             // v2+: async API; sync needs ed.etc.sha512Sync set
import nacl from 'tweetnacl';
import bs58 from 'bs58';

const ok = nacl.sign.detached.verify(signedMessage, signature, bs58.decode(address));
// or: await ed.verifyAsync(signature, signedMessage, publicKeyBytes)
// then parse signedMessage text and check domain, address, nonce (unused), requestId, issuedAt/expiry
```

- noble's `verify` defaults to ZIP-215 rules (more permissive than RFC 8032 strict). That's fine for ownership proofs, but pin the library version.
- Always parse and check the text. Never trust client-side claims about which fields were included.

### 3.2 Ledger and fallbacks

Sources: https://developers.ledger.com/docs/device-interaction/references/signers/solana, Solana docs "Sign Messages & Authenticate Users" (https://solana.com/docs/frontend/messages-and-auth; rate-limited when fetched, details via search snippets)

- Ledger's Solana app only signs **off-chain messages** with the `\xffsolana offchain` header. Formats:
  - V0 (header with appDomain + format byte)
  - V1 (sRFC 38: 16-byte signing domain, version byte, signer count, sorted 32-byte signer keys, UTF-8 body), which needs app >= 1.14
  - Legacy
  
  The Ledger SDK falls back V1 to V0 to Legacy on `6a81`.
- Non-ASCII or long UTF-8 messages may need "Allow blind signing" and display only a hash. Keep the Tape message **ASCII-only and short**.
- Solana docs recommend: if the account supports `solana:signOffchainMessage` (v1), use it; otherwise use `solana:signMessage` with the same challenge. Server-side verification: `getOffchainMessageDecoder` + `verifyOffchainMessageEnvelope` from `@solana/kit` (re-exported from `@solana/offchain-messages`), plus a check that version == 1.
- **Memo-transaction fallback** (for wallets or Ledger setups with no message signing):
  1. Build a tx with fee payer = the wallet, one SPL Memo ix containing the full challenge text, and a **deliberately invalid recent blockhash** (e.g. 32 zero bytes or a hash derived from the nonce) so it can never land.
  2. Have the wallet `signTransaction` it. Do **not** call `signAndSendTransaction`.
  3. In the enclave: deserialize, check exactly one memo ix (plus optional compute-budget ixs), check fee payer == the claimed wallet, check the blockhash equals the expected bogus value, check the memo text = challenge, and verify `signatures[0]` over `message.serialize()`.
  
  Risks: some wallets simulate first and show a scary "transaction will fail" warning, and with a *valid* blockhash a malicious server could broadcast it. The bogus blockhash prevents that, which makes it a common Ledger auth workaround.
- Priority for Tape: `signIn` (SIWS), then `signMessage` (same SIWS text), then `signOffchainMessage` v1, then memo tx.

---

## 4. Sharing: Actions/Blinks and OG cards

### 4.1 Actions spec (current)

Sources: https://solana.com/docs/tools/actions, https://github.com/solana-developers/solana-actions (constants.ts), https://devrels.xyz/articles/solana-actions-and-blinks

- `actions.json` at the domain root, e.g. `{ "rules": [{ "pathPattern": "/c/*", "apiPath": "/api/actions/card/*" }] }`. One guide says `/.well-known/`, but the official docs say root, so serve both to be safe.
- **CORS** (`ACTIONS_CORS_HEADERS` in `@solana/actions`):
  - `Access-Control-Allow-Origin: *`
  - `Allow-Methods: GET,POST,PUT,OPTIONS`
  - `Allow-Headers: Content-Type, Authorization, Content-Encoding, Accept-Encoding, X-Accept-Action-Version, X-Accept-Blockchain-Ids`
  - `Expose-Headers: X-Action-Version, X-Blockchain-Ids`
  - `Content-Type: application/json`
  
  Handle OPTIONS. Send `X-Blockchain-Ids: solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1` (devnet) and `X-Action-Version`. `createActionHeaders({ chainId: 'devnet', actionVersion })` builds these.
- **GET** returns `ActionGetResponse` `{ type:"action", icon (absolute URL), title, description, label, disabled?, links?: { actions: [{ type?, href, label, parameters? }] }, error? }`.
- **POST** takes `{ account }` and returns `{ type:"transaction", transaction (base64), message?, links?: { next } }` (`createPostResponse`). Newer spec versions add more types (e.g. `external-link`, `message` signing per sRFC 33), but I could not confirm their adoption.
- **X unfurling:**
  - Only for actions registered in the Dialect registry (`registry.dial.to/v1/list`), and only for viewers with a supporting extension (Phantom/Backpack/Dialect).
  - Everyone else sees a normal link card.
  - Dialect's founder (mid-2025) said "99%+" of blink interactions were **not** on Twitter.
  - A May 2026 article says unfurling is registry-gated and wallet support is opt-in.
  - I found no 2026 deprecation, and no evidence that X renders Blinks natively.
  - Unregistered blinks still work at `https://dial.to/?action=solana-action:<url>`.
- **Tape verdict:**
  - The primary share surface is the **OG image card** on a normal URL, which every X user sees.
  - A Blink is optional and low value. Tape has no natural tx for a viewer to sign, and having *viewers* sign creates onchain activity tied to the card, which is a mild linkability risk if the trader uses their own link.
  - If you want one for the "Solana-native" checkbox, make an action like "Mint a 'verified viewer' memo" or "Get your own Tape" (link out), and don't put it on the trader's critical path.

### 4.2 Per-card share image

Sources: https://nextjs.org/docs/app/api-reference/functions/image-response, https://vercel.com/docs/og-image-generation

- `ImageResponse` from `next/og` (satori, then resvg, then PNG) works in `app/c/[id]/opengraph-image.tsx` or in a route handler. The default size is 1200x630.
- Without Next: `satori(jsx, { width:1200, height:630, fonts })` produces SVG, then `@resvg/resvg-js` converts it to PNG.
- Constraints: flexbox and a CSS subset only (no grid). Fonts must be **TTF/OTF** (WOFF2 throws). Load fonts as ArrayBuffer.
- Meta tags (absolute URLs): `og:title`, `og:image` (+ `og:image:width=1200`, `og:image:height=630`), `twitter:card=summary_large_image`, `twitter:image`.
- Cards are immutable, so key the image URL by card PDA + version and send `Cache-Control: public, max-age=31536000, immutable`. X caches card previews aggressively, so a new version needs a new URL (unconfirmed for 2026; X's card validator UI is gone).
- Image content: the bucketed metrics only, a short card id (first 4-6 chars of the PDA), "verified in TEE", and `tape.example/c/<id>` for checking. **No wallet fragments.**

---

## 5. Privacy

### 5.1 The concrete attack: matching against public PnL data

- CoinGecko exposes `GET /onchain/networks/{network}/tokens/{token}/top_traders` (realized/unrealized PnL per wallet, sorted by realized PnL; `include_address_label`) and `GET /onchain/wallets/{address}/pnl` (total realized/unrealized PnL per wallet). https://docs.coingecko.com/reference/top-token-traders-token-address, https://docs.coingecko.com/reference/wallet-pnl
- GMGN, Solana Tracker, Cielo, Nansen and others publish 1d-90d PnL and win-rate leaderboards for Solana wallets, and scrapers export them in bulk (e.g. https://apify.com/logiover/gmgn-smart-money-wallet-leaderboard).
- **So:** if a card shows "Realized PnL $48,213.77, 312 trades, 61.2% win rate, first trade 2024-03-11", an adversary can query candidate wallets (leaderboard tops, wallets that traded tokens the person tweets about) through the **same CoinGecko API** and get an exact match. Tape uses CoinGecko as its data source, so the published numbers come from the same computation an attacker can repeat. Exact matching is the default outcome unless numbers are coarsened.
- Multi-wallet cards are harder to match (the attacker must find a *subset sum* across wallets), but single-wallet cards will be common. Combinatorial search over top-K leaderboard wallets is also cheap for small sets.
- **Other linkers:**
  1. **Timing:** the card publish time vs. the wallet's last trade, or the user tweeting right after a big win.
  2. **Differencing:** repeated cards over time show deltas that match one specific trade.
  3. **Token lists or "best trade" fields:** a near-unique fingerprint.
  4. **Fee payer:** if the user's wallet pays, the link is trivial.
  5. **Unsalted commitment:** brute-force over known wallets.
  6. **Data provider:** CoinGecko sees Tape's API key querying the wallet set at time T. This is a trust assumption, so state it.
  7. **Logs/analytics:** in the CVM or the web frontend.

### 5.2 Mitigations (recommended defaults)

| Field | Publish as |
|---|---|
| Realized PnL | Sign + log-scale band (e.g. `$1k-5k`, `$5k-25k`, `$25k-100k`, `$100k-500k`, `$500k+`), or ROI band. Never exact USD |
| Win rate | Rounded to 5 pp, and only if trades >= 20; otherwise "n/a" |
| Trade count | Band (`10-49`, `50-199`, `200-999`, `1k+`) |
| Volume | Band, or omit |
| History length | Months, rounded down |
| Tokens / best trade | Omit (or category only: "memes", "majors") |
| Window | Fixed windows (30d/90d/all), with the end date **rounded to the week** |
| Wallet count | Omit or "1" / "2+" |

- **k-anonymity heuristic:** before publishing, the enclave can check how many wallets among the top_traders of the user's top tokens fall into the same band tuple. If fewer than k (e.g. 5), coarsen further or warn. This is optional and costs API calls, but it's a strong demo talking point.
- **Differential privacy:** Laplace/Gaussian noise on USD PnL needs a bounded sensitivity, which unbounded PnL doesn't have. Noise large enough to protect a whale makes small accounts meaningless, and repeated releases compose. Use **bucketing plus rate-limiting**, not DP. Mention DP only as why you chose bucketing.
- **Re-publication:** at most one card per nullifier per window (e.g. weekly). A new card **replaces** the previous one (same PDA, versioned) to make differencing harder. Optionally only publish if a band changed.
- **Fee payer / signer:** the **enclave key pays and signs** every onchain tx. The user wallet never appears in the tx, and wallet signatures are never stored onchain. Fund the enclave fee payer from an admin wallet (that link is fine, it's Tape's).
- **Commitment:** `sha256("tape/commit/v1" || salt || sort(wallets))` with a 32-byte random salt from the enclave CSPRNG. Return the salt to the user only (e.g. in a downloadable "receipt" JSON) so they can later open the commitment to a counterparty. Never store the salt server-side unencrypted.
- **Publish jitter:** queue cards and submit with a random 0-6 h delay, or in batches, if the user opts in.
- **Operational:** no wallet addresses in logs (`public_logs` off). Use no third-party analytics on the proof flow, and set `Referrer-Policy: no-referrer`.

### 5.3 Selection bias

- A trader can prove only their profitable wallets. Tape can't detect omitted wallets, so the card should say "covers N self-selected wallets".
- Per-wallet nullifiers (below) at least stop a wallet appearing in multiple cards, which blocks "best-of" splitting.

### 5.4 Nullifiers

- `nullifier = HMAC-SHA256(getKey('tape/nullifier/v1').key, wallet_pubkey)`, computed inside the enclave. The key is stable across restarts because getKey derives from app_id (section 1.3).
- Store hashes of the nullifiers in the card, or in a separate `Nullifier` PDA set via `[b"null", nullifier]`. If a nullifier already belongs to another card, the enclave rejects the request or migrates it.
- Since this key is KMS-derived, anyone with the KMS + app_id (in practice Phala's KMS or a compromised enclave) could recompute the nullifier for a candidate wallet. That's an acceptable hackathon trust assumption, but say so.

### 5.5 Prior art and how Tape differs

| Project | What it does | Difference from Tape |
|---|---|---|
| **Obscura** (Horizen, on Base/Horizen L3) https://blog.horizen.io/trade-with-proof-not-trust-how-obscura-is-making-reputation-private-and-verifiable, https://obscura.finance/ | CEX API keys + DEX wallet signatures go into an AWS Nitro enclave, then a ZK proof of aggregates (PnL, win rate, per-symbol) commits to the full trade set. Social/copy trading. Limits: up to 10 trades per proof; Phase 1 used a centralized "Sentinel" | EVM/Horizen, copy-trading product, per-symbol stats published (more linkable). Tape: Solana-native, TDX on Phala with public compose-hash verification, bucketed outputs, share-card UX, multi-wallet salted commitment |
| **Whop PnL cards** (spec draft, Aptos) https://whop-docs.vercel.app/docs/13-pnl-cards-verification | Reclaim zkTLS proof of exchange dollar PnL, onchain card object, wallet hidden via "UTT" | Reads like a vision doc; CEX-focused; exact dollar PnL. Tape: onchain DEX history, TEE instead of zkTLS, coarsened stats |
| **Reclaim Protocol / zkTLS** https://eprint.iacr.org/2026/2187 | Proves an HTTPS response (e.g. an exchange PnL page) via an attestor + Groth16 | Good fit for CEX PnL, but relies on attestors and per-site providers. Tape's input is public onchain data, so the TEE's job is privacy plus computation, not proving where the data came from |
| **Traderank / TrustCrypto** (Product Hunt) | Read-only exchange API verification, public profiles | Centralized trust, no privacy for the identity link |
| **GMGN / Kolscan / Cielo leaderboards** | Public wallet PnL | The opposite of Tape: fully linked. These are the adversary's dataset |
| Solana Privacy Hack 2026 winners (e.g. Undesk OTC, Epoch) https://arcium.substack.com/p/winners-of-solana-privacy-hack | Private trading and markets via Arcium MPC | Hide trades, not prove reputation |
| "Tickr", "zkPnL" | **No authoritative sources found** in searches | n/a |

Positioning line: *"Proves a reputation that comes from public onchain data, without revealing which wallets it came from. A trust-minimized TEE does the work, the chain anchors the result, and anyone can check it from a tweet."*

---

## 6. Anchor (1.x) notes for Tape's program

Sources: https://www.anchor-lang.com/docs/updates/release-notes/1-0-0, https://v2.anchor-lang.com/docs/updates/release-notes/

- **Versions:**
  - 1.0.0 targets **Solana 3.x (recommended 3.1.10)**.
  - The TS package is now **`@anchor-lang/core`** (was `@coral-xyz/anchor`).
  - `anchor test` uses **Surfpool** by default (`--validator legacy` for the old one).
  - Duplicate mutable accounts are rejected unless you add `dup`.
  - Legacy onchain IDL instructions are removed (Program Metadata Program instead).
  - `CpiContext` no longer has a `program` field.
  - Only one `#[error_code]` block is allowed.
  - Unsupported IDL types (tuples) now fail to compile.
  - Release notes list 1.1.x, 1.2.2 and a 2.0.0-rc.2 prerelease, so **pin whatever version `programs/tape` already uses**. Don't upgrade mid-hackathon.
- **Fixed-size accounts:** use `#[account] #[derive(InitSpace)]` with fixed arrays (`[u8; 32]`, `[u8; 64]`) and enums/u8 bands, and `space = 8 + Card::INIT_SPACE`. Put filterable fields at the **front**, in fixed order, so memcmp offsets are stable (offset 8 = after the discriminator). Avoid `String`/`Vec` (they change size and offsets). If needed, use `#[max_len]`, but prefer `[u8; N]`.

```rust
#[account]
#[derive(InitSpace)]
pub struct Card {
    pub version: u8,            // 8
    pub pnl_band: i8,           // 9   (signed band index; memcmp-filterable)
    pub winrate_bucket: u8,     // 10
    pub trades_band: u8,        // 11
    pub window: u8,             // 12  (0=30d,1=90d,2=all)
    pub commitment: [u8; 32],   // 13
    pub signer: Pubkey,         // 45  (enclave key that signed)
    pub compose_hash: [u8; 32], // 77
    pub issued_at: i64,         // 109
    pub card_sig: [u8; 64],     // 117 ed25519 over canonical card bytes
    pub bump: u8,
}
// PDA: seeds = [b"card", commitment.as_ref()], bump
#[account]
#[derive(InitSpace)]
pub struct Signer { pub pubkey: Pubkey, pub quote_sha256: [u8;32], pub compose_hash: [u8;32],
                    pub registered_slot: u64, pub revoked: bool, pub bump: u8 }
// PDA: seeds = [b"signer", pubkey.as_ref()]
```

- `publish_card` accounts:
  - `#[account(mut)] enclave: Signer<'info>` (the enclave pays)
  - `#[account(seeds=[b"signer", enclave.key().as_ref()], bump=signer_rec.bump, constraint = !signer_rec.revoked)]`
  - `card` with `init_if_needed` (feature flag) or separate `init`/`update` ixs, seeds `[b"card", commitment]`
  
  The enclave being the tx signer is the authorization. Storing `card_sig` is for offline/off-chain verifiers. You can optionally have the program verify `card_sig` via the Ed25519 precompile + instructions-sysvar introspection, but that's redundant with the signer check.
- **Leaderboard via `getProgramAccounts`:**

```ts
import { Program } from '@anchor-lang/core';
const all = await program.account.card.all([
  { memcmp: { offset: 9, bytes: bs58.encode(Uint8Array.of(band)) } }, // pnl_band == band
]);
// raw RPC equivalent: filters [{ dataSize: 8 + INIT_SPACE }, { memcmp: { offset: 0, bytes: <disc b58> } }, ...]
```

- RPC can't sort or range-filter. Filter by exact band bytes and sort client-side. At hackathon scale on devnet, fetching everything is fine. Add `dataSlice` to fetch only header bytes for list views.
- Public devnet RPC may throttle `getProgramAccounts`. Use a Helius/Triton devnet key, or cache the list in the web backend.

---

## Implementation checklist

- [ ] Service boot: on dstack >= 0.6 use `DstackClient.attest`, otherwise `DstackClientV0.getQuote`. Use an ephemeral ed25519 key with report_data = pk||slot_hash. Serve `/attestation` + `/info`. Admin tx `register_signer{pubkey, quote_sha256, compose_hash}`. Upload the quote to static storage.
- [ ] Compose: images pinned `@sha256`, `app-compose.json` committed, `public_logs` off, CoinGecko key in encrypted env.
- [ ] SIWS flow: server nonce + requestId. Per-wallet `signIn`, with `signMessage`, `signOffchainMessage` v1, and memo-tx fallbacks. Verify inside the enclave. Burn nonces.
- [ ] Compute: CoinGecko history, then aggregates, then **bucketing**, then the canonical card bytes (`borsh` of the Card header fields) and the ed25519 signature. Commitment uses a fresh salt, which goes to the user. Nullifiers via HMAC(getKey).
- [ ] Program: `Signer` + `Card` PDAs as above. Enclave is signer and fee payer.
- [ ] Web `/c/[id]`:
  - fetch Card + Signer
  - verify `card_sig` with `@noble/ed25519`
  - fetch the quote, check `sha256 == quote_sha256`, run `@phala/dcap-qvl` verify, check report_data, replay RTMR3, compare compose-hash with the repo
  - show "Open in proof.t16z.com"
  - `opengraph-image.tsx` with bucketed stats only
- [ ] Optional: Blink at `/api/actions/card/*` with `ACTIONS_CORS_HEADERS`; own SCC verifier deployment on devnet.

## Open questions / unverified

- Which dstack OS version Phala Cloud runs by default in Dec 2026 (0.5.x vs 0.6).
- Whether the shared SCC devnet program already includes the TDX handlers.
- Exact current `phala deploy` flags.
- Phala free-credit amount.
- Whether X has changed card caching in 2026.
- "Tickr" and "zkPnL": no sources found.
- The Solana "messages-and-auth" doc page returned HTTP 429. Its content is summarized from search snippets; re-read it before implementing the offchain-message path.
