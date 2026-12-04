# Tape: Demand & Competitor Research

*Researched 4 Dec 2026 for the CoinGecko x Superteam Long Tail hackathon (Trading & Financial Markets track, deadline 15 Dec 2026).*
*Method: web search plus direct page reads. Every claim links to a source. Where a number only appeared in a search-engine summary and I could not open the page, it is marked **[unverified]**. Quotes are kept under 15 words.*

---

## Pitch facts (the strongest quotable numbers)

| # | Fact | Source |
|---|------|--------|
| 1 | **97%** of copy-trading lead traders had positive personal PnL, but only **43.61%** delivered positive returns to their followers. Only **48.48%** of followers were profitable. (YieldFund study, 100k+ outcomes on Binance, Bybit and MEXC, cited by KuCoin) | [KuCoin blog, 10 Jul 2026](https://www.kucoin.com/blog/is-crypto-copytrading-profitable-in-2026) |
| 2 | Only **26%** of **$752.5M** in six-figure Pump.fun wallet gains passed checks for normal market trading. **74%** could not be replicated by copy traders. | [Bitquery study via KuCoin News, 25 Oct 2026](https://www.kucoin.com/news/flash/bitquery-study-reveals-74-of-pump-fun-gains-cannot-be-replicated-by-copy-traders) |
| 3 | Bubblemaps tied **30 wallets** to Cupsey's public Pump.fun wallets. Side wallets allegedly sold into copy traders for about **$1.74M**, plus **$331k** in callout rewards. | [AirdropAlert, 9 Nov 2026](https://airdropalert.com/blogs/cupsey-bubblemaps-side-wallets/) |
| 4 | Bubblemaps alleges KOL Anglio's **5 linked wallets** bought before **61%** of his calls, about **20 seconds** early. Bubblemaps: "Side wallets have become a business model." | [crypto.news, 7 Nov 2026](https://crypto.news/bubblemaps-hidden-wallets-crypto-influencers/) |
| 5 | KOL Solstice's public wallet showed a **-$70k** loss while connected wallets showed **+$270k**. A public wallet is not the real track record. | [crypto.news, 7 Nov 2026](https://crypto.news/bubblemaps-hidden-wallets-crypto-influencers/) |
| 6 | ZachXBT: about **160** influencers accepted paid promos paid to Solana wallets, and "fewer than five" labeled them as ads. | [The Block, 1 Sep 2025](https://www.theblock.co/post/368956) |
| 7 | fomo (social trading with public profiles) raised **$75M at a $550M valuation** (Jun 2026). It reported about **3.6M registered users** and **$32B** cumulative volume (Nov 2026). | [The Block, 22 Jun 2026](https://www.theblock.co/post/405563/); [Analytics Insight](https://www.analyticsinsight.net/cryptocurrency-analytics-insight/why-did-fomo-raise-usd-75-million-for-its-crypto-trading-app) |
| 8 | Coinbase bought Solana social-trading app **Vector.fun** (Nov 2025). Pump.fun bought the KOL tracker **Kolscan** (Jul 2025). Incumbents are paying for social-trading and trader-reputation products. | [The Block, 21 Nov 2025](https://www.theblock.co/post/379964/coinbase-vector-fun-tensor-solana-everything-exchange-vision); [DL News, 11 Jul 2025](https://www.dlnews.com/articles/defi/memecoin-kols-bag-millions-as-pump-fun-buys-kolscan-tracker/) |
| 9 | CoinGecko shipped **PnL and Trades by Wallet Address** endpoints on **23 Sep 2026**. On **1 Dec 2026**, "all four Wallets endpoints now cover Solana." | [CoinGecko API changelog](https://docs.coingecko.com/changelog) |
| 10 | Whop, the main storefront for paid trading groups, is estimated at **$171M** annualized revenue at end-2025 (Sacra). Trading and crypto groups are its original segment. **[figure from search summary; Sacra report is paywalled]** | [Sacra](https://sacra.com/research/whop-revenue-growth-valuation) |

**One-line framing:** Lead traders win while followers lose, public wallets are decoys, and the only "proof" in use today is a screenshot or a wallet the trader can choose to show. Tape replaces both with an attested scorecard that covers every wallet the trader signs for and still reveals no addresses.

---

## 1. Evidence of demand

### 1.1 Fake or unverifiable PnL
- **Every major terminal now ships PnL cards.** Examples are Axiom ([custom PnL cards](https://medium.com/@blog_crypto/axiom-pro-39b9016b468c)), [TealStreet](https://docs.tealstreet.io/docs/trade/pnl-cards), [Insilico](https://docs.insilicoterminal.com/documentation/application-elements/pnl-cards), [vTerminal's "PnL & Card Generator"](https://vterminal.gitbook.io/virtualsterminal/terminal-overview/pnl-and-card-generator) and [ApeBot](https://apebot-documentation.gitbook.io/apebotsol/apebot-features/pnl-cards). A card is a picture of a number. It has no link to the full wallet set and can be picked from your best wallet or edited.
- **Fake-portfolio image generators exist openly.** Kapwing advertises that it can "generate images of fake stock portfolios" ([Kapwing](https://www.kapwing.com/kai/create/stock-portfolio-image-generator)), pitched as memes.
- **Documented fakes.**
  - ZachXBT (8 Nov 2025) accused influencer Brandon Hong of fabricating profit screenshots. Hong claimed a $700k to $20M run and ran a paid community ([KuCoin News](https://www.kucoin.com/news/flash/zachxbt-accuses-brandon-hong-of-fabricating-investment-profit-screenshots)).
  - A "#1 ranked" crypto analyst was accused of editing a BTC profit screenshot from 7 to 15.59 BTC ([Invezz, Mar 2020](https://invezz.com/news/2020/03/16/crypto-analyst-under-fire-for-allegedly-faking-trade-screenshots/)).
  - Australian fact-checkers found altered images promoting a claimed crypto trader ([AAP FactCheck](https://www.aap.com.au/factcheck/images-altered-to-boost-claimed-crypto-trader)).
- **Fake "smart money" wallets.** Scammers buy their own token across several wallets and make one look like it sniped the launch, to bait copy traders ([Gemstone Labs guide](https://xxxdimacion.gitbook.io/gemstone-labs/ultimate-memecoin-guide/fake-profitable-wallets); low-authority source). Bitquery found that 51% of sampled six-figure gains came from wallets selling tokens transferred in, not bought. 1,104 of 1,579 such positions traced back to token creators ([KuCoin News](https://www.kucoin.com/news/flash/bitquery-study-reveals-74-of-pump-fun-gains-cannot-be-replicated-by-copy-traders)). **Design implication:** Tape's scorecard should separate PnL from *bought* tokens from PnL on *transferred-in* tokens, or flag it.
- **Sentiment.** A security guide says PnL screenshots should be "treated as marketing" unless the trade can be verified ([CryptoAdventure](https://cryptoadventure.com/crypto-impersonation-scams-how-to-spot-fake-accounts-fake-screenshots-fake-proof/)). A TradingView idea is titled "Most traders on social media are liars" ([TradingView](https://tw.tradingview.com/chart/FARTCOINUSDT/2Gq2n91C-Most-traders-on-social-media-are-liars)). A product on Product Hunt (TrustCrypto) pitches that anyone can fake a $50K screenshot "in 30 seconds" ([Product Hunt](https://www.producthunt.com/p/trustcrypto); page now 404, from search snippet). I found no strong Reddit thread through search. The X posts from ZachXBT and Bubblemaps are the strongest sentiment evidence.

### 1.2 KOL and caller scandals (Solana, 2025-2026)
- **ZachXBT paid-promo leak, 1 Sep 2025.** More than 200 influencers were approached and about 160 accepted. Payments went to **Solana wallet addresses**, and fewer than five posts were labeled as ads ([The Block](https://www.theblock.co/post/368956); [Crypto Times](https://www.cryptotimes.io/2025/09/02/zachxbt-reveals-over-160-secret-paid-crypto-promotions/)).
- **Bubblemaps side-wallet series, Nov 2026** ([crypto.news, 7 Nov 2026](https://crypto.news/bubblemaps-hidden-wallets-crypto-influencers/)):
  - **Ethan:** 49 promotions, about $125k ($45k trading, $80k promo rewards). Wallets started selling within 3 minutes of each call.
  - **Anglio:** 5 linked wallets bought before 61% of 534 calls, about 20 seconds ahead. About $130k. Bubblemaps says Anglio acknowledged using these methods.
  - **Solstice:** public wallet showed -$70k, connected wallets +$270k.
  - **Kimchi:** TRUMP profit estimated at about $6M, against a circulated $40M claim. This is an inflated-PnL claim.
  - Bubblemaps also criticized launchpads that pay callout rewards without checking for connected wallets.
- **Cupsey, Nov 2026** ([AirdropAlert, 9 Nov 2026](https://airdropalert.com/blogs/cupsey-bubblemaps-side-wallets/)): 30 wallets were tied to his public wallets. Four operational wallets buy early and pass tokens to 12 side wallets. The public wallet buys, copy traders follow, and the side wallets sell. About $1.74M in side-wallet profit plus $331k in callout rewards. These are allegations, and no response from Cupsey was found. Cupsey regularly tops third-party KOL leaderboards ([MadeOnSol](https://madeonsol.com/blog/top-solana-kol-wallets-to-copy-trade)).
- **Takeaway for Tape.** These scandals show two opposite failures:
  - **The public wallet hides activity** (side wallets front-run followers). Tape answers this by making the trader sign for *all* wallets, with no addresses revealed.
  - **The public wallet is cherry-picked** (show the winner, hide the losers). This is the same problem. Tape's credibility depends on how completely wallets are bound (see section 4).

### 1.3 Paid trading groups
- **Whop**, the main storefront for paid trading Discords and Telegrams:
  - Sacra estimates annualized revenue of $16M (end-2023), $56M (end-2024) and $171M (end-2025), with a $432M projection for Oct 2026. **[search summary; [Sacra](https://sacra.com/research/whop-revenue-growth-valuation) is paywalled]**
  - Sacra describes growth as "driven by controversial but lucrative verticals like ... crypto trading signals." **[search summary]**
  - Bankless (1 Apr 2026) reports Whop's claims of about $3B earned by sellers last year and 18.4M accounts, plus a $200M investment from Tether ([Bankless](https://www.bankless.com/read/whops-crypto-play)).
  - ZachXBT: Whop must stop associating with "paid group, course, and e-commerce guru grifters" (via Bankless).
- **Pricing examples.** Solana memecoin VIP groups list at about $55.50/month ([Whop listing](https://whop.com/solana100xcall/1month-vip-access/)). Alpha Discords run about $97-99/month (Potion Alpha, The Alpha Club; [review page](https://sites.google.com/view/lumenguide80/potion-alpha), promotional). Crypto and forex signal groups are reported at $49-297/month. **[affiliate listing, weak]**
- **Implication.** Group operators sell on track record. A verifiable, private scorecard is a sales asset for honest callers, and its absence becomes a warning sign for buyers. This mirrors how Myfxbook became expected in forex.

### 1.4 Copy-trading scale and follower outcomes
- **KuCoin, 10 Jul 2026** ([blog](https://www.kucoin.com/blog/is-crypto-copytrading-profitable-in-2026)), citing the YieldFund multi-exchange study (late 2025, 90 days, 100k+ outcomes):

  | Platform | Follower win rate | Leaders with positive follower returns |
  |---|---|---|
  | Binance | 66.50% | 72.45% |
  | Bybit | 43.65% | 40.34% |
  | MEXC | 57.79% | below 50% |
  | Blended | 48.48% | **43.61%** |

  The 97% figure is leader *personal* PnL. Leader PnL and follower PnL diverge, which is the gap Tape addresses. (The brief's "43.6% followers" is precisely the share of *leaders* whose followers profited, 43.61%. Cite it that way.)
- **Bitget** reports 800k+ followers and 190k+ elite traders. An Aug 2025 headline says 1.1M followers ([MPost](https://mpost.io/bitget-copy-trading-followers-surge-to-1-1m-adding-over-100000-users-in-july-report-highlights/)). Bitget says 44% of copy traders are under 25 ([Bitget](https://www.bitget.com/blog/articles/bitget-report-44-percent-of-copy-traders-are-gen-z)). I found no credible independent market-size figure.
- **Onchain copy trading.** GMGN has one-click copy trading of KOL and smart-money wallets ([GMGN tutorial](https://gmgn-app.gitbook.io/gmgn-app-tutorial/tutorial/copy-trade)). Cielo bought the OdinBot copy-trade bot in Jul 2026 and claims about 500k users ([Solana Compass](https://solanacompass.com/projects/cielo)). An arXiv paper (Jan 2026) finds memecoin copy trading is exposed to manipulative bots and KOL coordination ([arXiv 2601.08641](https://arxiv.org/abs/2601.08641)).

### 1.5 Trust in finfluencers
- BaFin (Germany, 2024): more than half of 1,000 recent investors had used finfluencers for information ([Finance Magnates](https://www.financemagnates.com/cryptocurrency/crypto-young-investors-bafin-study-reveals-over-50-trust-social-media-and-finfluencers/)).
- Australia: 52% of Gen Z respondents said they trusted finfluencers ([AAP](https://aapnews.aap.com.au/news/alarm-as-gen-z-turns-to-finfluencers-for-money-advice)).
- UK: 33% regret taking social-media finfluencer advice ([The Star](https://www.thestar.co.uk/read-this/a-third-of-uk-adults-believe-they-have-been-misled-by-online-finance-experts-3629488)).
- Ontario Securities Commission: investors are wary of finfluencers in general but trust the ones they follow ([OSC](https://www.osc.ca/en/investors/investor-research-and-reports/social-media-and-retail-investing-rise-finfluencers)).
- The pattern is high reliance and low verifiability. I found no survey specific to crypto PnL claims.

---

## 2. Why traders hide wallets

- **Being tracked means being copied and front-run.**
  - GMGN labels wallets Smart Money, KOL, Sniper, Insider and so on, and exposes a follower count per wallet ([GMGN-explained](https://www.datawallet.com/crypto/gmgn-explained); [Apify GMGN leaderboard field `followCount`](https://apify.com/logiover/gmgn-smart-money-wallet-leaderboard)).
  - Cielo fires "KOL Cluster Buy" alerts, free on all plans, filterable by win rate and PnL ([Solana Compass](https://solanacompass.com/projects/cielo)).
  - Kolscan ranks wallets tied to a public identity by realized PnL, win rate and ROI ([Kalkine, 16 Jul 2026](https://kalkinemedia.com/education/guides/kolscan-how-solanas-smart-money-gets-ranked)).
  - Once a wallet is public, every entry gets mirrored. That erodes the trader's edge and fills (copiers buy alongside or ahead).
- **Side wallets are normal.** Kalkine notes that sophisticated traders run multiple wallets and some are "deliberately left unlabeled." So a public KOL wallet "may not show their full activity."
- **The current equilibrium is bad for everyone.**
  - Honest traders who want credibility must dox a wallet, which loses alpha, invites front-running and exposes their net worth.
  - Dishonest traders exploit the reveal: a decoy public wallet with side wallets that sell into followers (Cupsey, Anglio, Ethan).
  - Followers can't tell the two apart.
- **Explicit trader quotes ("I won't share my wallet").** I found no citable article quote. This is common sentiment on X but did not surface in search. **Recommendation:** collect 3-5 real X posts manually before demo day. The Obscura launch post states the problem directly: proving profitability today means you must "expose your full history" ([Horizen blog, 25 Feb 2026](https://blog.horizen.io/trade-with-proof-not-trust-how-obscura-is-making-reputation-private-and-verifiable)).

---

## 3. Competitors and prior art

| Product | What it is | Verifies? | Private? | Solana? | Gap vs Tape |
|---|---|---|---|---|---|
| **Kolscan** (Pump.fun, acquired Jul 2025) | KOL wallet leaderboard: realized PnL, win rate, ROI over 1-90 day windows ([DL News](https://www.dlnews.com/articles/defi/memecoin-kols-bag-millions-as-pump-fun-buys-kolscan-tracker/); [Solana Tracker API](https://docs.solanatracker.io/guides/kol-tracking)) | Onchain data, but only for **labeled public wallets** | No, fully doxxed | Yes | Misses side wallets and requires doxxing. Owned by a venue it ranks. |
| **GMGN / Cielo / Solana Tracker / MadeOnSol** | Smart-money tags, wallet PnL, copy-trade bots | Onchain, per address | No | Yes | Same: address-level and doxxed. These are the tools traders hide *from*. |
| **fomo** (fomo.family) | Social trading app with public profiles (balance, open and closed positions), returns leaderboard, follow and copy ([Bankless, 15 Oct 2025](https://www.bankless.com/read/trading-in-public-with-fomo)). $75M Series B at $550M (Jun 2026) ([The Block](https://www.theblock.co/post/405563/)) | Only for trades made **inside fomo** | No, trading in public is the product | Yes, plus Base, BNB and Monad | Walled garden. Can't prove external wallets or Axiom/GMGN/Phantom history. Proves strong demand for trader profiles. |
| **Vector.fun** (Tensor, Coinbase acquired Nov 2025) | Solana SocialFi memecoin trading. Apps shut down after the acquisition ([The Block](https://www.theblock.co/post/379964/coinbase-vector-fun-tensor-solana-everything-exchange-vision)) | In-app | No | Yes | Gone, leaving a gap in Solana social trading. |
| **Obscura** (Horizen) | Private trader reputation: CEX API keys or DEX wallet signatures go into an AWS Nitro TEE, then a ZK proof of total realized PnL, trade count and win rate over 30/60/90 days. Commits to the full trade set so omissions break the proof. Up to 10 trades per proof. MDD and Sharpe on the roadmap ([Horizen blog, 25 Feb 2026](https://blog.horizen.io/trade-with-proof-not-trust-how-obscura-is-making-reputation-private-and-verifiable)) | Yes | Yes | **No** (Horizen L3 on Base) | **Closest prior art.** Tape's edge: Solana-native, memecoin-specific metrics (rug exposure, hold time, unrealized PnL), CoinGecko pricing, Blink distribution. Cite Obscura as validation. |
| **Tickr** (Nillion) | Prove performance without revealing account or wallet, and sell alpha subscriptions. Binance PnL (24h/7d/30d) via Primus zkTLS, Hyperliquid via API, processed in the nilCC TEE ([Nillion docs, 7 Aug 2025](https://docs.nillion.com/articles/tickr-app)) | Yes | Yes | No (NIL payments) | CEX and Hyperliquid only, no Solana spot. Pairs reputation with monetization, worth borrowing for the pitch. |
| **"Verifiable PnL Cards" (Whop x Aptos)** | Spec for PnL cards with Reclaim zkTLS exchange PnL, onchain entry timestamps and chart replays. Track record with win rate, Sharpe and MDD, wallet kept private ([doc](https://whop-docs.vercel.app/docs/13-pnl-cards-verification)) | Claimed | Yes | No (Aptos) | Undated, unofficial-looking (vercel.app), likely a hackathon concept. Shows the "verified PnL card" idea is in the air. |
| **Hyperliquid vaults / leaderboard** | Public per-address PnL, vault TVL, APR. Third parties compute MDD and Sharpe ([Dwellir](https://www.dwellir.com/guides/hyperliquid-vaults-leaderboard)) | Onchain | No | No | Displayed PnL is distorted by deposits and withdrawals, and vault names are self-reported. |
| **Polymarket profiles** | Public profile PnL and a leaderboard ranked by realized profit after fees ([Polymarket API](https://docs.polymarket.com/api-reference/boards/get-the-trader-leaderboard.md)). Arkham tags high-PnL wallets ([Arkham](https://info.arkm.com/polymarket-analytics)) | Onchain | Pseudonymous but linkable | No | Same doxx-to-prove tradeoff. |
| **Myfxbook / FX Blue** (forex) | Broker-connected verified track records (section 4) | Yes, via broker | Partially: read-only investor password, figures public | n/a | The template that set the standard. |
| **Carrotfunding** (Oasis ROFL), **Striker** (Base Sepolia TEE), **Provus** (0G) | TEE-scored prop or agent trading reputation ([dev.to](https://dev.to/caerlower/verifiable-compute-for-onchain-prop-trading-how-carrotfunding-uses-rofl-38j2); [lablab](https://lablab.ai/ai-hackathons/ai-trading-agents/thespanishdevs/striker-ai-agent-trader); [HackQuest](https://hackquest.io/projects/Provus-Protocol)) | TEE | Partly | No | Shows TEE-attested trading reputation is an accepted pattern, but none target Solana memecoin traders. |

**Colosseum and Solana hackathon prior art.** Search found no Colosseum winner focused on private, verifiable trader PnL. The nearest entries:
- **DevCred** (Colosseum Agent Hackathon): reputation for pump.fun *deployers*, not traders ([Colosseum](https://colosseum.com/agent-hackathon/projects/devcred-developer-reputation-for-solana)).
- **SOLPRISM**: verifiable AI reasoning reputation ([Colosseum](https://colosseum.com/agent-hackathon/projects/axiom-protocol)).

Arena search pages aren't indexable. **Recommendation:** run the `colosseum-copilot` skill (needs a token) on "trader PnL reputation / proof of PnL / KOL verification" to confirm the gap before submission.

**Positioning summary.** Existing tools pick two of three: *onchain-verified* (Kolscan, GMGN), *private* (screenshots), or *Solana-native* (fomo). The only products with verified and private together (Obscura, Tickr) are off-Solana and CEX or perps focused. Tape is the first to combine verified, private and Solana memecoin-native, with Blink-shareable proof.

---

## 4. Lessons from Myfxbook and FX verified track records

**How it works**
- The trader connects their broker account with a **read-only "investor password."** Myfxbook pulls history directly from the broker server ([BabyPips guide](https://forums.babypips.com/t/a-guide-to-using-and-recognising-myfxbook-accounts/52656)).
- **"Track Record verified"** means the history shown matches the broker's records. Any deposit, withdrawal or trade that does not match removes the tick (BabyPips; [Myfxbook help, "Why Verify?"](https://www.myfxbook.com/help/verification)).
- **"Trading Privileges verified"** means the person publishing actually controls the account. It stops someone showing another trader's results using a leaked investor password (BabyPips).

**Why it became the standard**
- It is third-party and broker-sourced, so cherry-picking or editing is detectable.
- Signal buyers learned to ask "is it Myfxbook-verified?" and treat no badge as a red flag ([EarnForex forum](https://www.earnforex.com/forum/threads/ways-to-recognize-fake-and-real-accounts-on-myfxbook.33417/latest)).
- Guides treat **6+ months** of verified history as a minimum and **12+** as stronger ([JP Trading Capital](https://www.jptradingcapital.com/blog/en/myfxbook-verified-signals), vendor blog).

**Known limits**
- It confirms "the trades happened," not how risky they were ([dev.to review](https://dev.to/xauusdrobot/how-to-read-a-myfxbook-record-before-trusting-any-trading-ea-cc7)).
- Demo accounts and fake broker servers can game it (EarnForex).
- Verification is not a regulatory licence.

**Design lessons for Tape**
1. **Ship two separate badges, like Myfxbook.**
   - *"Wallets controlled"*: the trader signed with each wallet. This is the analogue of Trading Privileges.
   - *"History complete"*: the enclave pulled the full CoinGecko trade and PnL history for those wallets with nothing omitted. This is the analogue of Track Record.
2. **Completeness is the hard part.** Myfxbook verifies one account, while Tape faces the side-wallet problem (section 1.2). Options:
   - Show "N wallets bound" plus total volume, so a 1-wallet scorecard reads weaker.
   - Detect funding links between bound wallets and unbound wallets that trade the same tokens (Bubblemaps-style). Let the enclave flag "same-token trading by unbound wallets funded from bound wallets" without revealing addresses.
   - Track record age and continuity, like Myfxbook's 6-12 month heuristic.
3. **Show risk, not just return.** This was the main criticism of Myfxbook badges. Tape already plans max drawdown, rug exposure and hold time. Lead with these.
4. **Publish the method.** Myfxbook's credibility rests on a known data source (the broker). Tape's equivalent is CoinGecko onchain data plus the TEE attestation and code hash. State "Data by CoinGecko API" (also a hackathon rule).
5. **Make the badge expected, not optional.** The forex norm became "no Myfxbook, no subscription." Pitch Tape links in X bios, Whop listings and Telegram group descriptions to create the same norm.

---

## 5. CoinGecko context (wallet endpoints)

**Endpoint timeline** ([changelog](https://docs.coingecko.com/changelog))
- **9 Sep 2026:** Introducing Wallet Endpoints (Token Balances and Transfers by Wallet Address). EVM chains first. Analyst plan and above.
- **23 Sep 2026:** **New Endpoints: PnL and Trades by Wallet Address.** Endpoints are `/onchain/wallets/{address}/pnl` (realized and unrealized, per network and per token) and `/onchain/networks/{network}/wallets/{address}/trades` (cursor-paginated). Analyst plan and above.
- **25 Oct / 20 Nov 2026:** more chains (Monad, Unichain, zkSync, World Chain, HyperEVM).
- **1 Dec 2026:** Solana balances and transfers added. The changelog says "all four Wallets endpoints now cover Solana."

**PnL endpoint details** ([reference](https://docs.coingecko.com/reference/wallet-pnl.md))
- Returns `total_realized_pnl_usd`, `total_unrealized_pnl_usd`, `total_tokens`, and per-token `average_buy_price_usd`, `average_sell_price_usd`, buy and sell counts, and `total_buy_usd`/`total_sell_usd`.
- One VM family per call: Solana must be queried separately from EVM.
- Unrealized PnL can be null.
- The docs state **no ROI field, no cost-basis method and no freshness interval**. Tape must compute ROI (for example, realized PnL / total buy USD), win rate, drawdown and hold time from the trades endpoint.

**How CoinGecko promotes the endpoints**
- The CoinGecko Learn guide (2 Oct 2026, updated 1 Dec 2026) pushes portfolio dashboards, tax tools and wallet analytics ([CoinGecko Learn](https://www.coingecko.com/learn/track-crypto-wallet-transactions-balances-pnl)).
- Analytics Insight coverage (5 Oct 2026) says the same ([link](https://www.analyticsinsight.net/cryptocurrency-analytics-insight/coingecko-api-combines-wallet-trades-transfers-balances-and-pnl)).
- Neither mentions trader reputation or verification. That is the opening for Tape: **a use case CoinGecko hasn't marketed yet that showcases the brand-new PnL endpoint on Solana, which only got full coverage on 1 Dec 2026.**

**Hackathon signal** ([Solana Compass](https://solanacompass.com/news/solana-perps-and-prediction-markets-hackathon-offers-51k-as-superteam-and-coingecko-open-the-long-tail-hackathon))
- The Trading & Financial Markets track asks for "trading bots, backtesters, and tools for sizing and managing positions."
- Registered builders get the Analyst plan free until 31 Dec, which unlocks the wallet endpoints.
- Bobby Ong (1 Dec 2026): "Surprise us with what you can build."
- Rules: must ship on Solana, show "Data by CoinGecko API", and no reskinned recipes.

---

## Gaps and caveats
- No primary source was found for a dedicated "fake Axiom/GMGN PnL card editor". The evidence is indirect: built-in card generators, fake-portfolio image tools and documented edited screenshots. If a specific generator site is needed for the pitch, search X/Telegram manually.
- Whop revenue figures come from Sacra via a search summary (paywalled). Pricing for paid groups comes from promotional listings.
- The KuCoin follower statistics come from an exchange blog citing a third-party study whose methodology was not reviewed. The blended figure doesn't match a simple average (KuCoin does not explain it).
- Bubblemaps findings are allegations.
- The Colosseum prior-art check is not exhaustive. Confirm with Colosseum Copilot.
