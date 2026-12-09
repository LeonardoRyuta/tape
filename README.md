# Tape

**Post your PnL. Keep your wallet.**

Tape turns a Solana trader's swap history into a scorecard on Solana. An attestor reads every swap the trader's wallets signed from the CoinGecko API and scores the history under fixed, published rules. It then publishes rounded results, flags and hashes on chain. The wallets are never published. The trader keeps a private bundle that lets anyone recompute every number in a browser, byte for byte.

Built for the CoinGecko API x Superteam **Long Tail** hackathon, Trading & Financial Markets track.

- **App:** https://leonardoryuta.github.io/tape/ (reads cards straight from Solana devnet)
- **Program:** [`mNhXDqQG1kTaWTRABJY3tVvP7WBg79yfxBxpa8ZtYuC`](https://explorer.solana.com/address/mNhXDqQG1kTaWTRABJY3tVvP7WBg79yfxBxpa8ZtYuC?cluster=devnet) on devnet
- **Demo cards:** [launch sniper](https://leonardoryuta.github.io/tape/#/card/AZA7QbNTmsaafBsAwSpUJU2o7wspgrRFsWjDnWyUUHtM), [bot](https://leonardoryuta.github.io/tape/#/card/AVFz35UsboAmCPqSnuFCoTmi2YetRRpwVvaQJn15pS3F), [swing trader](https://leonardoryuta.github.io/tape/#/card/HUW8S4WStLwcFrYBQeGtWH6spHhXbbBNRHak8UF1XbPs), [top trader of a trending token](https://leonardoryuta.github.io/tape/#/card/4HW7uRQZDuqPDcXUB1VYKuK8ARRuwpirWTo3njf1HGJ3). Each is built from a public wallet, labelled "demo" and flagged `UNPROVEN`.

![Home page with a demo card](docs/screenshots/home.png)

## The problem

A PnL screenshot proves nothing. Terminals print PnL cards for one wallet of the trader's choosing, and the image can be edited. Bubblemaps and ZachXBT keep finding callers whose public wallet loses while linked side wallets profit. One study of copy trading found that 97% of lead traders were in profit while only 44% made money for the people copying them. Traders who are actually good have no way to show it without doxxing every wallet they own. Sources are in [docs/research](docs/research/demand-and-competitors.md).

Tape gives them that proof:

| | A PnL screenshot | A public wallet | **Tape** |
|---|---|---|---|
| Can be faked | yes | no | no: computed by an attestor, re-derivable from evidence |
| Trader picks the best wallet | yes | yes | no: a wallet once added can never be dropped from later cards |
| Reveals the wallets | no | yes | no: salted commitment only |
| Honest about weak data | no | no | yes: flags for missing cost basis, bots, small samples, concentration |

## How it works

1. **Sign, don't send.** The trader signs a plain-text challenge with each wallet (Wallet Standard `signMessage`, works with Phantom, Solflare and Backpack). Signing proves control. No transaction is involved.
2. **The attestor reads CoinGecko.** For each wallet it reads every swap in 30-day slices, plus a 60-day lookback for cost basis. It then reads current prices with pool reserves and daily OHLCV. Every response is hashed into a Merkle root.
3. **The attestor scores the history by fixed rules** ([Method](https://leonardoryuta.github.io/tape/#/method)):
   - Cost basis is the weighted average, pooled across wallets.
   - Swaps are valued on their cash side (SOL, USDC or USDT).
   - Aggregator routes are netted into the one swap the trader made.
   - Open positions are marked at their liquidation value: constant-product price impact against half of the pool reserve.
   - Dead tokens are worth zero.
   - Return is measured against peak capital.
   - Win rate and profit factor count positions from flat to flat.
   - Drawdown comes from a daily equity curve.
4. **The card goes on Solana without the wallets.**
   - The attestor binds each wallet to the trader's profile under a keyed tag, so a wallet can never start a fresh profile or be left off a later card.
   - It publishes a 328-byte card holding rounded figures, flags, the window, the wallet count, and hashes of the evidence, the private report and the engine.
   - The attestor signs and pays for everything, so no trader wallet appears next to a card.
5. **The trader keeps the proof.** The browser downloads a bundle containing every CoinGecko response, the wallets and the salt. On any card page, anyone can drop the bundle in and the page re-runs the engine locally. It checks the evidence hashes, the report hash, the wallet commitment, and every published field.

![A card page: flags, onchain facts and the bundle check](docs/screenshots/card.png)

## How CoinGecko API is used

Every number on a card comes from the CoinGecko onchain API, through the Pro endpoints with the key held by the attestor:

| Endpoint | What Tape uses it for |
|---|---|
| `GET /onchain/networks/solana/wallets/{wallet}/trades` | The core input: every swap the wallet signed. Read in 30-day `from`/`to` slices with cursor pagination (`per_page=300`). `include_anomalous=true` is set so that anomalous trades are counted and excluded in the open instead of silently missing. Only swaps whose `tx_from_address` is the wallet count. |
| `GET /onchain/simple/networks/solana/token_price/{mints}` with `include_total_reserve_in_usd` and `include_inactive_source` | Marks for open positions. Pool reserves drive the liquidation-value haircut, and `last_trade_timestamp` decides whether a token is dead. |
| `GET /onchain/networks/solana/tokens/{mint}/ohlcv/day` | Daily closes for positions held overnight, used to build the drawdown curve. |
| `GET /onchain/wallets/{wallet}/pnl?networks=solana` | CoinGecko's own all-time PnL. It is shown to the trader as a reference and never used in the card. |
| `trending_pools` and `tokens/{mint}/top_traders` | Used once, offline, to find public wallets for the labelled demo cards. |

Each response is recorded as evidence: URL, time, status, and the sha256 of the body. The Merkle root of all of it is in the card. Recorded responses also make offline replays possible (`service/fixtures/*.json.gz`). Judges can re-run every demo card without an API key.

"Data by CoinGecko API" appears on every card, on every share image and in the site footer.

**Validated against CoinGecko.** On a 90-day sample of 15 tokens, Tape's per-token realized PnL matched CoinGecko's `token_stats` exactly for 9. The other six differ for reasons the [Method](https://leonardoryuta.github.io/tape/#/method) page states:

- **Sales with no known purchase.** CoinGecko counts the proceeds as profit; Tape reports them as unknown basis.
- **Slippage.** Tape values a swap at the cash actually paid or received.

On the bot demo card, CoinGecko's all-time realized PnL is +$43.5M. Tape scores the same wallet's 30 days at −$440 with 3% basis coverage, and says so with `LOW_COVERAGE` and `AUTOMATED` flags. On the launch-sniper card, both have good data and they agree: +$3.5M from Tape, +$3.7M all-time from CoinGecko.

## How Solana is used

An Anchor program at [`programs/tape`](programs/tape/src/lib.rs) (`mNhXDqQG1kTaWTRABJY3tVvP7WBg79yfxBxpa8ZtYuC`, devnet) is the public record:

- **Attestors.** The admin registers each attestor key with an attestation mode: `Dev` (an ordinary key), `QuoteRegistered`, or `VerifierAttested`. The TDX modes carry the enclave's RTMR3 measurement, the quote hash and an expiry, set by `register_attestor_quote`. The attestor co-signs its own registration from inside the enclave.
- **Profiles and bindings.** `bind(tag, profile)` creates a PDA per wallet tag, where the tag is an HMAC of the wallet under an enclave-only secret. Each wallet can belong to one profile, and a profile's wallet count can only grow.
- **Cards.** `publish(profile, seq, payload)` stores a 328-byte, fixed-layout, little-endian card at a PDA indexed by profile and sequence number. Before accepting it, the program checks:
  - the signer is a registered, active attestor whose attestation has not expired;
  - the card covers every wallet bound to the profile;
  - `issued_at` is within 10 minutes of the chain clock;
  - the window ends before issuance;
  - the bindings predate the card.

  Cards are never closed, so a trader's whole history stays visible.
- **Reading.** The web app reads cards straight from devnet with `getProgramAccounts` filtered by size and discriminator. It needs no backend to browse, rank or verify.

The payload layout is pinned by a golden fixture shared by the TypeScript codec and the Rust decoder ([`packages/core/test/fixtures/payload_v1.hex`](packages/core/test/fixtures/payload_v1.hex)), and CI fails if either one drifts.

## Trust model, plainly

- **The numbers are only as honest as the attestor.** The production attestor runs in an Intel TDX VM on Phala Cloud (dstack).
  - Its Solana key is generated inside the enclave at each boot, and the TDX quote's `report_data` commits to that key.
  - The admin verifies the quote and then registers the key (`pnpm register-tee`).
  - Cards then carry an "attested" stamp, and the card page shows the measurement and quote hash.
- **Run in TDX on 9 Dec 2026.** The attestor ran on Phala Cloud (Intel TDX, dstack), app `a8736806825fa7be4a03c176a17c481a23e7435a`, image pinned in [`deploy/phala/docker-compose.yml`](deploy/phala/docker-compose.yml):
  - Its key [`GcjTgb8f…XA2VMni`](https://explorer.solana.com/address/GcjTgb8fCMJ8Vp3FPmrncqbQGqFLQdCrLLz38XA2VMni?cluster=devnet) was created inside the enclave.
  - The quote's `report_data` commits to that key. RTMR3 is `587dd3fc…`, and the compose hash is `3e007d66…`.
  - Intel's signature chain was checked by [Phala's DCAP verifier](https://proof.t16z.com/reports/3e49a3d037431a2b662ec62d8e1446ce2510d42165837bef7badf04a3d26cdff).
  - `register_attestor_quote` registered the key on devnet, with expiry 23 Dec.
  - Cards it signed include [demo_top_trader_tdx](https://leonardoryuta.github.io/tape/#/card/45Than7KHGDpDVMq6g2Hjtg5C8M9Lz5NVspcdn3d5txP) and [demo_swing_tdx](https://leonardoryuta.github.io/tape/#/card/8VshZ9noxfbCNTJx3sYRViBJwpqdCUX4VDTjF2e1b7Sb), both from live 30 and 90-day CoinGecko reads.
  - The CVM is stopped between demos to save credits. When it is stopped, the site still shows and verifies every card, but "Make a card" reports that the attestor is offline.
- **The development attestor is not an enclave.** It is an ordinary key, and its cards say "dev key". The demo cards were made with it.
- **Bundles remove trust in the attestor.** A trader who shares their bundle lets anyone check the card without trusting the attestor at all.
- **What no attestor can see:** wallets the trader never added. The wallet count is public, and wallets can be added but never removed.

### Restarting the TDX attestor

The signing key is fresh at every boot. The wallet-tag secret comes from dstack's KMS and is stable for the app, so existing profiles and bindings keep working. After `phala cvms start`, re-register the new key:

```bash
pnpm --filter @tape/service register-tee --url https://a8736806825fa7be4a03c176a17c481a23e7435a-8787.dstack-pha1-prod5.phala.network --fund 0.3
```

## Run it

Requires Node 22 and pnpm 10.

```bash
pnpm install
pnpm test                                   # engine, codec, verifier and tamper tests

# Replay a demo card offline from recorded CoinGecko responses (no key, no network):
pnpm --filter @tape/service prove --replay fixtures/demo-sniper-30d.json.gz

# The web app against devnet (cards, board, bundle check work without a backend):
pnpm --filter @tape/web dev                 # http://localhost:5173/tape/
```

To make real cards locally, run an attestor with a CoinGecko Pro key:

```bash
cp .env.example .env                        # set COINGECKO_API_KEY
pnpm --filter @tape/service start           # attestor API on :8787 (dev key, created in keys/)
pnpm --filter @tape/service smoke           # end to end: fresh wallet signs, card is published, forged signature and reused session are refused
```

A dev attestor has to be registered by the program admin before it can publish (`pnpm --filter @tape/service setup`, which needs the admin key). The hosted devnet program's admin is the Tape deployer. Judges who want their own instance can deploy the program to a fresh id with `pnpm --filter @tape/service deploy-program`.

## Repository

| Path | What |
|---|---|
| `packages/core` | Engine, payload codec, wallet commitments and tags, evidence Merkle tree, bundle verifier, and the chain client. Shared by the attestor and the browser. |
| `service` | Attestor: CoinGecko collector, proving pipeline, HTTP API, share pages and images, dev and TDX identity, deploy and registration scripts. |
| `web` | Vite and React app: board, card pages, make-a-card flow, in-browser bundle check, method. |
| `programs/tape` | Anchor program. |
| `deploy/phala` | Compose file for the TDX attestor, with the image pinned by digest. |
| `docs/research` | Demand, competitor, PnL-method and attestation research done for this build. |

Tests:

- 26 engine and codec tests;
- 4 verifier tamper tests: an edited response, a dropped-and-rehashed trade, and a swapped wallet set are each caught;
- 4 Rust unit tests, including the shared golden payload;
- an end-to-end smoke test against devnet.

CI builds the program with a sha256-pinned Anchor.

## What's new

Everything in this repository was written during the hackathon (from 4 Dec 2026). The TDX identity and quote-registration pattern is adapted from our earlier Long Tail entry, Glass Box (an attested trading agent). The scoring engine, the card format, the bindings and privacy scheme, the program, the verifier and the app are new.

## Limits

- Devnet only. The hosted TDX attestor runs on demand, not around the clock.
- Solana spot swaps only: no perps, no CEX, no LP positions.
- Cost basis needs the purchase inside the window plus 60 days. Older holdings show up as lower basis coverage, not as profit.
- Rounding to two significant figures blunts, but does not eliminate, matching a card to a wallet by its numbers.

Data by [CoinGecko API](https://www.coingecko.com/en/api).
