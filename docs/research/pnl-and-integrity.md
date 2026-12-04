# Tape research: PnL methodology, track-record standards and anti-gaming

*Research date: 2026-12-04. This feeds Tape's metric spec. The judging question is "are the numbers right, and is the risk handled?"*

Quoted text is kept under 15 words; everything else is paraphrased. Each claim links to its source. **Caveat:** a few sources are third-party summaries, news reprints or non-peer-reviewed reports, and they are flagged where it matters.

---

## TL;DR: what Tape should do

1. **Cost basis: weighted average cost, in USD, priced at the trade's own execution price.** Most data vendors use this method (Codex, Nansen, Alchemy, Bitquery). CoinGecko's own PnL endpoint also returns `average_buy_price_usd`, so it can serve as a cross-check.
2. **SOL and stablecoins are cash (quote assets), not positions.** Solana Tracker does the same. A position is any other SPL token.
3. **Tokens with no cost basis (transfers in, airdrops) are excluded from realized PnL.** Do not book them at a cost of $0, and publish the share of sell volume that had no basis. In one 2026 study, 51% of six-figure memecoin "wins" came from selling tokens the wallet never bought.
4. **Mark open positions at liquidation value, not at spot × quantity.** Use the executable quote for selling the whole position (Jupiter quote, or the constant-product formula on pool reserves), less fees. Positions with no route are marked at 0. Dead tokens count as losses, and "paper" moonbags get no credit.
5. **The headline return is PnL divided by peak capital at risk.** This mirrors Binance's `MaxBaseBalance` approach and is not distorted by deposits. Never annualize windows shorter than a year (a GIPS rule). Hide Sharpe and Sortino below about 30 active days and 30 closed positions, as Binance does below 30 days.
6. **Report a full window and every bound wallet. No cherry-picking of windows or wallets.** A wallet set is append-only once committed (the GIPS "terminated portfolios stay in the composite" principle). The window always ends at attestation time, at a fixed length of 30, 90 or 180 days.
7. **Split track records into "retrospective" and "forward-verified".** Wallets registered before the window and tracked forward are the only defence against hindsight selection of the luckiest wallets.
8. **Integrity flags go on the scorecard:** share of PnL from tokens the trader deployed or was funded by the deployer for, launch-block (bundle) and first-5-block (sniper) buys, transfer-in sells, wash/bump loops, `is_anomalous` trades, and the top-1 token's share of PnL. Exclude or haircut each one, and show it.
9. **State what Tape cannot prove.** It cannot prove that a trader disclosed *all* their wallets, and it cannot detect hidden wallets that dump on followers, as in the Cupsey case. It proves a lower bound of honesty about the wallets that were shown.

---

## 1. How existing tools compute wallet PnL

### 1.1 Comparison table

| Tool | Cost basis method | Quote assets (SOL/stables) | Transfers in / unknown basis | Realized vs unrealized | Source |
|---|---|---|---|---|---|
| **CoinGecko onchain** (`/onchain/wallets/{addr}/pnl`) | Not documented. Returns per-token `average_buy_price_usd` and `average_sell_price_usd`, so average cost is implied. | Not documented | Not documented | All-time `total_realized_pnl_usd` and `total_unrealized_pnl_usd`. Per-token unrealized is **nullable**. | [CoinGecko wallet PnL](https://docs.coingecko.com/reference/wallet-pnl) |
| **CoinGecko trades** (`/onchain/networks/{net}/wallets/{addr}/trades`) | n/a (raw swaps) | n/a | n/a | Window ≤ 30 days. Defaults to the last 7 days. `include_anomalous` defaults to **false**, and the criteria for the flag are undocumented. Numbers come back as strings. | [CoinGecko wallet trades](https://docs.coingecko.com/reference/wallet-trades) |
| **Codex** | Weighted average cost. Realized = sell USD − avg cost × tokens sold. | Native-token trades are included by default. `ExNative` variants exclude them. | **Excluded from PnL**, and Codex explicitly refuses to assume a zero basis. Burns are booked as $0 sales. | Realized. Gas is tracked separately. | [Codex wallet PnL](https://docs.codex.io/concepts/wallet-pnl) |
| **Nansen** | Average purchase price, recalculated after each transaction (weighted average). | Not stated | **Transfers carry a basis** valued at the transfer-time price. Nansen warns that ignoring transfers gives recipients a $0 basis. | Realized + unrealized at current market price. Prefers the actual execution (counterparty) price over market price. | [Nansen PnL guide](https://www.nansen.ai/post/understanding-nansens-pnl-tracking-a-guide-for-crypto-traders), [Nansen API](https://docs.nansen.ai/api/profiler/address-pnl-and-trade-performance) |
| **Solana Tracker (PnL v2, powers the Kolscan-style KOL boards)** | Method not named on the overview page. Three `pnlMode` settings: **strict** (default) drops positions where recorded sells exceed recorded buys, **adjusted** recalculates basis, **raw** applies no filter. | **SOL and stablecoins are "quote assets"** and are excluded from positions. | Implicitly handled by the strict mode, which drops sells with no matching buys. | Realized from completed sales. Unrealized = open value − remaining basis. Arbitrage wallets are excluded by default. | [Solana Tracker PnL v2](https://docs.solanatracker.io/guides/pnl-v2/overview), [KOL leaderboard](https://docs.solanatracker.io/data-api/pnl-v2/leaderboard/get-kol-leaderboard) |
| **GMGN** | Average cost: `avg_cost` is derived as `accu_cost / balance`. | Not stated. Gas, priority fee and tip are reported as "friction". | `transferIn` and `transferOut` rows are airdrops and internal moves, "not trades", and should be excluded from ratios. | Realized from completed sells. Unrealized at current price. `pnl` = realized_profit / total_cost. Win rate is the share of profitable trades, and GMGN itself says it ignores the size of wins. | [GMGN skills doc](https://raw.githubusercontent.com/GMGNAI/gmgn-skills/HEAD/skills/gmgn-portfolio/SKILL.md) |
| **Birdeye** | Computed server-side from swap activity. Method not public. | Not stated | Not stated | Realized, unrealized and ROI (`/wallet/v2/pnl/details`) | [Birdeye changelog](https://docs.birdeye.so/changelog/20250826-release-wallet-pnl-api), [3rd-party guide](https://dev.to/moiapi/solana-portfolio-tracker-the-easy-4-step-build-guide-1j4l) |
| **Cielo** | Not documented. The glossary defines only generic PnL, realized, unrealized, win rate (% profitable trades) and ROI. | Not stated | Not stated | Generic | [Cielo glossary](https://docs.cielo.finance/guides/copy-trading/glossary) |
| **Axiom / Photon** | No public methodology was found. One open-source Axiom tracker infers PnL from SOL balance deltas paired with the token moved, and does not backfill history. | Implicitly SOL-denominated | n/a | n/a | [Hone tracker](https://hone-20t.pages.dev/docs) |
| **Zerion** (for contrast) | **FIFO** by default. Other matching on request. | n/a | n/a | n/a | [Zerion PnL API](https://zerion.io/api/endpoints/wallet-pnl) |
| **Binance** (CEX contrast) | n/a | n/a | **Airdrop and launchpool assets have a cost of 0**, so the full value counts as profit. | n/a | [Binance spot PnL FAQ](https://www.binance.com/en/support/faq/detail/178e5c736a0c42529ac1ea2e89b0dc88) |

### 1.2 Takeaways

- **Average cost vs FIFO.** The choice changes realized PnL on partially closed positions. Bitquery's guide says to pick one method and apply it consistently ([Bitquery](https://docs.bitquery.io/docs/trading/crypto-trades-api/wallet-pnl/)). Average cost dominates in crypto analytics and matches CoinGecko's own `average_buy_price_usd` field, so Tape can reconcile its numbers against `/pnl`. Total PnL over a fully closed position is identical under both methods; only the realized/unrealized split differs.
- **Quote-asset treatment.** Treating SOL as cash means a trader is not credited for SOL beta. The catch is that PnL in USD still moves with SOL's price between buy and sell. That is acceptable: Tape measures the USD value of the trading decision. Tape could also publish a SOL-denominated PnL, which Codex's `ExNative` and Solana Tracker's currency option both accommodate.
- **Transfers-in are the single biggest integrity hole.** Assigning a basis of $0 (the Binance airdrop approach, or a naive tracker without transfer handling) turns every sale into pure profit. Codex excludes these sales, and Solana Tracker's default strict mode drops such positions. Nansen instead imports the basis at transfer-time price, but that needs the sender's history and is a vector for manufacturing basis between your own wallets. **For Tape: exclude them, and disclose the excluded share.**
- **Unrealized on dead tokens.** No vendor documents liquidation-value marking. CoinGecko's `unrealized_pnl_usd` can be null, which in practice often happens for tokens with no price. Tape must not treat null as zero gain while keeping the cost: it should book the full cost as an unrealized loss (see §5).
- **Execution price vs market price.** Nansen prefers the price actually realized in the swap ([Nansen](https://www.nansen.ai/post/understanding-nansens-pnl-tracking-a-guide-for-crypto-traders)). Tape should derive the trade price from `from/to_token_amount` combined with the quote-side USD price, rather than from a token's oracle price. This automatically includes slippage.

---

## 2. Professional track-record standards

### 2.1 GIPS (CFA Institute)

- **Composites.** All actual, discretionary, fee-paying portfolios must sit in at least one composite, and composite return is an asset-weighted average ([CFA refresher reading](https://www.cfainstitute.org/insights/professional-learning/refresher-readings/2025/overview-of-the-global-investment-performance-standards)). Model or simulated results cannot be linked to actual composite performance ([same](https://www.cfainstitute.org/insights/professional-learning/refresher-readings/2025/overview-of-the-global-investment-performance-standards)).
- **Anti-cherry-picking.** Composites exist so firms cannot show only their best accounts. Inclusion criteria are set *ex ante*. **Terminated portfolios stay in history**, because removing them creates survivorship bias, and moving portfolios between composites is restricted ([AnalystPrep summary of GIPS](https://analystprep.com/study-notes/cfa-level-iii/composites-inclusion-and-exclusion-of-portfolios/)). *Tape analogue:* a "wallet" is a portfolio and a trader's scorecard is a composite, so a bound wallet cannot be dropped later.
- **Time-weighted returns are required.** Money-weighted returns are allowed only if the firm controls external cash flows and the vehicle is closed-end, fixed-life, fixed-commitment, or holds significant illiquid investments ([CFA](https://www.cfainstitute.org/insights/professional-learning/refresher-readings/2025/overview-of-the-global-investment-performance-standards)).
- **Required presentation items** for a time-weighted (TWR) composite ([CFA](https://www.cfainstitute.org/insights/professional-learning/refresher-readings/2025/overview-of-the-global-investment-performance-standards)):
  - at least 5 years of annual returns, building to 10
  - benchmark returns
  - number of portfolios, if there are 6 or more
  - composite and firm assets
  - internal dispersion
  - 3-year annualized ex-post standard deviation
- **No annualizing short periods.** Returns for periods under one year "MUST NOT be annualized" ([GIPS Advertising Guidelines comparison](https://www.gipsstandards.org/wp-content/uploads/2021/02/gips_advertising_guidelines_comparison_for_firms.pdf)). Partial periods must be disclosed exactly ([GIPS Q&A 383](https://www.gipsstandards.org/?GIPSID=383)). New firms may show since-inception performance ([GIPS Q&A 370](https://www.gipsstandards.org/?GIPSID=370)). Spaulding's rationale is that extrapolating a short return to a year is unsupported ([Spaulding Group](https://spauldinggrp.com/why-dont-we-annualize-returns-of-less-than-one-year/)).

**TWR vs MWR when deposits vary.** TWR splits the period at each external flow and links the sub-period returns. It measures the manager as if they did not control flows. MWR (IRR) captures the timing and size of the investor's own flows ([AnalystPrep](https://analystprep.com/cfa-level-1-exam/quantitative-methods/using-money-weighted-rate-return-evaluate-performance-investment/), [Thinking Ahead Institute](https://www.thinkingaheadinstitute.org/news/article/whose-performance-matters-more-the-investors-or-the-managers/)).

A self-custodial trader controls their own flows, so neither measure is a clean fit:

- **Pure TWR** rewards a trader who made +500% on $50 and then lost 50% on $50k. The linked return looks great even though dollar PnL is very negative.
- **MWR** captures dollar reality but is unstable on short, lumpy histories.

**Recommendation:** headline **dollar PnL** plus **return on peak capital at risk** (below), with TWR as a secondary figure that is always shown next to dollar PnL.

### 2.2 How copy-trading platforms define metrics

| Platform | ROI | Max drawdown | Win rate | Sharpe / other |
|---|---|---|---|---|
| **Binance (copy trading)** | **ROI = PnL / MaxBaseBalance**, where BaseBalance = initial plus net deposits, updated on each transfer. All lead portfolios were recalculated this way from 2026-05-08. The older method adjusted NAV at each transfer so that flows were not profit. | (Peak NAV − subsequent trough) / peak | **Two inconsistent formulas on the same page**: win days / active days, and profit days / days since first trade | Annualized, with risk-free rate 0. **Hidden below 30 days of trading.** | [Binance FAQ](https://www.binance.com/en/support/faq/1ae9c68fcd0247408c9345e55ab54939) |
| **Bybit (Classic copy trading)** | Profit / (prior equity + new deposits) | Max *unrealized* loss over the last 30 days. The leaderboard requires MDD ≤ 40% over 30 days. | One page counts open positions with positive unrealized PnL as wins. Another uses closed trades only. | Composite ranking scores | [Bybit help](https://www.bybit.com/en/help-center/article/How-to-Understand-Master-Trader-Performance), [Bybit rankings](https://www.bybit.com/en/help-center/article/How-Can-Master-Traders-Rank-in-The-Different-Categories) |
| **eToro** | Monthly returns adjusted for deposits and withdrawals, compounded into yearly figures. Modified Dietz was dropped earlier for complexity. | Daily, weekly and all-time | % profitable trades and % profitable weeks | Risk score 1–10 from annualized volatility, calculated daily | [eToro stats](https://www.etoro.com/help/programs-and-products/what-statistics-does-etoro-track-and-where-can-i-find-them/), [eToro risk score](https://www.etoro.com/help/copy-trading-and-smart-portfolios/how-does-etoro-calculate-and-present-risk/), [eToro blog](https://etoro.com/blog/from-etoro/new-user-stats-page) |
| **Hyperliquid vaults** | Vault-share NAV. The leader takes a 10% profit share. | n/a | n/a | **Skin in the game:** the leader must keep ≥ 5% of the vault at all times | [Hyperliquid docs](https://hyperliquid.gitbook.io/hyperliquid-docs/hypercore/vaults/for-vault-leaders) |

**Lessons:**

- Even large exchanges publish inconsistent win-rate definitions. Tape should **publish exact formulas** in the scorecard metadata.
- Counting open, unrealized winners as "wins" (as one Bybit variant does) is gameable: a trader can hold losers and sell winners. Count **closed positions** only, plus open positions marked at liquidation value as a separate line.
- Binance's MaxBaseBalance solves the deposit problem in a way that suits Tape well.
- Binance's 30-day minimum for showing Sharpe is a reasonable precedent.

### 2.3 Which metrics mean anything on 30–180 days of memecoin trading

- **Sharpe/Sortino are statistically weak on short histories.** Lo shows that annualizing by √12 is wrong unless returns are serially uncorrelated, and that it can overstate Sharpe by up to 65% in his hedge-fund example ([Lo 2002, FAJ](https://rpc.cfainstitute.org/research/financial-analysts-journal/2002/the-statistics-of-sharpe-ratios), [PDF](https://traders.studentorg.berkeley.edu/papers/The-Statistics-of-Sharpe-Ratios.pdf)). Bailey and López de Prado's **Minimum Track Record Length** and **Probabilistic Sharpe Ratio** show that skewed, fat-tailed returns (which describes memecoins) need much longer records for the same confidence ([Sharpe ratio efficient frontier](https://risk.net/node/2223785), [Deflated Sharpe Ratio](https://papers.ssrn.com/abstract=2460551), [explainer](https://arxiv.org/pdf/2101.07217)). The **Deflated Sharpe Ratio** also corrects for selection across many trials. That corresponds directly to "I made 50 wallets and showed the best one".
- **Win rate alone is misleading.** Memecoin PnL is dominated by a few outliers, and GMGN's own docs note that win rate ignores the size of wins ([GMGN](https://raw.githubusercontent.com/GMGNAI/gmgn-skills/HEAD/skills/gmgn-portfolio/SKILL.md)). Pair it with **profit factor** (gross wins / gross losses), **median position return**, and **top-1 and top-3 token share of PnL**.
- **More robust on short windows:** dollar PnL (realized, plus liquidation-value unrealized), return on peak capital, max drawdown on the daily equity curve, number of closed positions, profit factor, concentration, and the share of active days that were profitable.
- **Show a "significance" badge, not a Sharpe.** Example: "positive mean position return, t-stat > 1.645 over ≥ 30 closed positions". arXiv 2601.08641 used this same t-statistic threshold to screen "smart money" ([arXiv 2601.08641](https://arxiv.org/html/2601.08641v2)).

---

## 3. How a wallet-based track record gets faked, and the mitigations

### 3.1 Evidence base

- **Most big memecoin "wins" are not replicable trading.** Bitquery examined 3,170 wallet-token positions with gains of at least $100k (Oct 2025 – Aug 2026, $752.5M in total) ([CryptoSlate](https://cryptoslate.com/pump-funs-biggest-winners-may-be-impossible-to-copy-as-752-million-study-exposes-hidden-trading-gap/), [KuCoin flash](https://www.kucoin.com/news/flash/bitquery-study-reveals-74-of-pump-fun-gains-cannot-be-replicated-by-copy-traders)):
  - Only **26%** passed its checks for conventional trading.
  - **51%** involved selling tokens received by transfer.
  - **13%** showed coordinated trading.
  - 1,104 of the 1,579 transfer-dominated winners traced back to creator-linked addresses.
  - 15 of the top 25 gains met its wash-loop criteria.

  *This is an industry report, not peer-reviewed.*
- **Hidden-wallet front-running of followers.** Bubblemaps (reported 10 Nov 2026) linked about 30 wallets to trader Cupsey's public wallet. The linked wallets bought first and sold into follower and copy-bot demand, netting about $1.74M across about 3,000 tokens. A separate case (Daumen) showed about 95% synchronized-entry overlap ([AiCoin/Foresight reprint](https://www.aicoin.com/en/article/556687), [AiCoin](https://www.aicoin.com/en/article/558643)). *These are secondary reprints, and the accused had not responded at publication.*
- **ZachXBT** linked 11 wallets holding about $24M to promoter Murad Mahmudov, with the stated goal of letting followers watch for dumps ([The Block](https://www.theblock.co/post/320472/zachxbt-murad-mahmudov-memecoins), [Cointelegraph](https://cointelegraph.com/news/zachxbt-reveals-claimed-murad-mahmudov-24-million-memecoin-wallets)). His own memecoin-gift cash-out shows that "gifted" tokens become realized "profit" ([The Block](https://www.theblock.co/post/336014/zachxbts-address-apparently-cashes-out-nearly-4-million-on-memecoin)).
- **Insider and bundled launches.**
  - Bubblemaps tied LIBRA, MELANIA and others to one cluster that sniped launches through side wallets ([Bubblemaps LIBRA](https://blog.bubblemaps.io/how-hayden-davis-rugged-libra-for-100m-with-president-milei/), [The Block](https://www.theblock.co/post/341238/bubblemaps-links-single-entity-to-libra-and-melania-memecoins)).
  - HAWK launched with about 96% of supply in one cluster ([Bubblemaps HAWK](https://blog.bubblemaps.io/hawk-anatomy-of-a-celebrity-rug/)).
  - 14 wallets linked to Hayden Davis made about $12M sniping YZY ([The Block](https://www.theblock.co/post/368164/libra-token-facilitator-earns-12-million-sniping-kanye-west-memecoin-bubblemaps)).

  To a PnL tracker, those wallets look like elite traders.
- **Deployer-funded snipers on pump.fun.** Pine Analytics found that over half of tokens are sniped in their creation block. Its filtered subset of deployer-funded snipers (about 1.75% of launches) was 87% profitable, and most exited within minutes. Funding chains are often 5–7 hops deep ([Pine Analytics](https://pineanalytics.substack.com/p/exit-liquidity-machines)). *Not peer-reviewed.*
- **Academic work on manipulation.**
  - arXiv 2601.08641 (Luo, Feng, Xu, Liu) catalogues the following and gives detection rules ([arXiv 2601.08641](https://arxiv.org/html/2601.08641v2)):
    - **bundle bots**: launch-block buys, found in about a quarter of projects
    - **gradual bundles**: fresh funded wallets buying over several blocks
    - **snipers**: buys in the first 5 blocks
    - **bump bots**: flip-to-net-position ratio > 50
    - **comment bots**
  - Mongardini and Mei find that 82.8% of high-return (>100%) meme coins show artificial growth via wash trading or LP-based price inflation ([arXiv 2507.01963](https://arxiv.org/abs/2507.01963)).
  - MemeTrans provides bundle-level traces linking same-entity accounts across more than 41k Solana launches ([arXiv 2602.13480](https://arxiv.org/html/2602.13480)).
  - A Sydney study of 6,000 pump.fun projects finds wash bots in about 4% of projects, raising creator profit ([SBFC 2025](https://sbfc.sydney.edu.au/2025/papers/SBFC2025_4G3_P154.pdf)).
  - On older DEXes, more than 30% of tokens on IDEX and EtherDelta saw wash trading ([Victor & Weintraud, arXiv 2102.07001](https://arxiv.org/abs/2102.07001v1)).
  - Wash-trading detection for AMMs is covered in [arXiv 2411.08720](https://arxiv.org/pdf/2411.08720).
  - *Note:* the "1,012 sniper rings" paper ([arXiv 2607.02795](https://arxiv.org/abs/2607.02795)) has **withdrawn its numerical results** pending correction. Do not cite its figures.
- **Fake PnL screenshots** are a common lure. Scam guides note that edited screenshots or demo-account cards prove nothing ([CryptoAdventure](https://cryptoadventure.com/crypto-impersonation-scams-how-to-spot-fake-accounts-fake-screenshots-fake-proof/), [Cointelegraph on GMGN trending abuse](https://cointelegraph.com/news/scammers-memecoin-trending-researcher)). This is the problem Tape's attestation solves. On-chain wallet PnL, however, is also gameable via self-transfers ([Gemstone guide, low quality](https://xxxdimacion.gitbook.io/gemstone-labs/ultimate-memecoin-guide/fake-profitable-wallets)).

### 3.2 Attack → mitigation matrix for Tape

| # | Attack | What it does to the numbers | Tape rule |
|---|---|---|---|
| A1 | **Survivorship by wallet.** Run N wallets and disclose only the winners. | Inflates every metric. This is multiple testing, the problem the Deflated Sharpe Ratio addresses ([DSR](https://papers.ssrn.com/abstract=2460551)). | (a) A **wallet set is an append-only commitment**: a wallet, once bound, is in every future scorecard (GIPS terminated-portfolio principle). (b) **Forward-verified track** = PnL only from trades *after* the wallet was bound. This kills hindsight selection, and it is the headline badge. (c) The retrospective track is labelled as self-selected. (d) Show the wallet count and each wallet's bind date. (e) Optionally show the share of total SOL inflow per wallet from outside the set, to hint at undisclosed siblings. |
| A2 | **Window cherry-picking.** Pick the best 30 days. | Same as A1, across time. | Windows are fixed lengths (30/90/180 days) **ending at attestation time**. No custom start date. Rolling re-attestation keeps history, and old scorecards stay onchain. |
| A3 | **Wash trading / self-dealing between own wallets.** | Creates fake volume, wins and price marks. | Treat the bound set as **one entity**: net out transfers between bound wallets. Flag same-token round trips across bound wallets within N blocks. Apply a bump-bot score (flips / net position change > 50, per [arXiv 2601.08641](https://arxiv.org/html/2601.08641v2)) and exclude flagged tokens. |
| A4 | **Selling transferred-in or gifted tokens** (creator allocations, KOL "gifts", airdrops) | $0-basis sales look like pure profit. This was 51% of big wins in [Bitquery](https://cryptoslate.com/pump-funs-biggest-winners-may-be-impossible-to-copy-as-752-million-study-exposes-hidden-trading-gap/). | Realized PnL uses only quantity with a matched DEX buy (the Codex rule; [Codex](https://docs.codex.io/concepts/wallet-pnl)). Sells beyond the bought quantity are excluded, as in Solana Tracker's strict mode. Publish an **"unbacked sell share"** field. If it exceeds 20% of sell USD, mark the scorecard. |
| A5 | **Own launches / insider buys / bundles.** Deploy a token, buy it in the launch block, dump on retail. | Enormous "trading" PnL that is really issuer extraction. | Flag a token when **any bound wallet is the deployer**, was **funded by the deployer** (1-hop at minimum; more hops if feasible), or **bought in the creation block**. Also flag **first-5-block** buys (sniper). Exclude deployer and bundle tokens from headline PnL. Report sniper PnL share separately. Get the pool creation time from CoinGecko pool data or RPC. |
| A6 | **Dust / airdrop inflation.** Many tiny "wins" pad the win rate and trade count. | Inflated win rate and N. | Set a minimum position size (e.g., ≥ $25 cost). Exclude `is_anomalous` trades, the CoinGecko default ([CoinGecko](https://docs.coingecko.com/reference/wallet-trades)), but report their count. Weight win rate by closed positions, never by trades. |
| A7 | **Unrealized PnL on illiquid tokens.** Hold 40% of a thin pool and mark it at spot. | Fictional equity and hidden drawdown. | Mark at **liquidation value** (§5). A position whose liquidation value is below 50% of its spot mark is marked at liquidation value and also flagged. Cap the headline at realized PnL plus liquidation-value unrealized. |
| A8 | **Hiding losers as "unrealized".** Never sell dead tokens. | Win rate looks perfect. | Mark open positions at liquidation value, which is ≈ 0 for dead tokens. After 30 days with no route or liquidity under $1k, **book them as a realized loss at 0**. Include open losers in the win/loss count. |
| A9 | **Fresh-wallet farming.** Spin up wallets and keep the ones that hit. | A1 plus lucky outliers. | Minimum wallet age and a minimum of 30 closed positions for any ranked badge. Show a significance badge (t-stat), not raw ROI. Show top-1 token share of PnL; if it exceeds 50%, label the record "single-hit record". |
| A10 | **Hidden wallets front-running followers** (the Cupsey pattern) | The disclosed wallet may look honest, or even mediocre. The profit sits in undisclosed wallets. | **Cannot be detected from disclosed wallets alone.** Be explicit that Tape attests *only* to the disclosed set. Possible extension: the TEE privately checks entry-timing overlap between the trader's public wallet and a token's earliest buyers, without revealing addresses. |
| A11 | **Arbitrage / MEV bots** presented as discretionary trading | High win rate, tiny edge per trade, huge N | Detect same-transaction multi-hop round trips and exclude them. Solana Tracker excludes arbitrage wallets by default ([Solana Tracker](https://docs.solanatracker.io/guides/pnl-v2/overview)). |
| A12 | **Capital-base manipulation.** Small base, big percentage, then scale up. | ROI looks great, dollar PnL is negative. | Headline dollar PnL. ROI = PnL / **peak capital at risk** (max concurrent cost basis of open positions), as with Binance's MaxBaseBalance ([Binance](https://www.binance.com/en/support/faq/1ae9c68fcd0247408c9345e55ab54939)). Never show TWR without dollar PnL beside it. |

---

## 4. What the research says about copy trading and signal sellers

- **Copying raises risk-taking.** In a lab experiment, letting people see and copy others' success increased risk-taking, and the authors argue copy trading produces *excessive* risk-taking. Visible winners may simply have taken more risk ([Apesteguia, Oechssler, Weidenholzer, Management Science 2020](https://econpapers.repec.org/RePEc:inm:ormnsc:v:66:y:12:i:2020:p:5608-5622), [working paper](https://bse.eu/research/publications/copy-trading)). *Implication:* rank traders on risk-adjusted figures and drawdown, never on raw ROI alone.
- **Followers pick on popularity, not performance.** On a large social-trading platform, investors chose whom to copy mainly by popularity. Popularity is only weakly related to performance, which leads to widespread underperformance ([Joseph, Riedl, Pentland, Moro, arXiv 2507.01817](https://arxiv.org/abs/2507.01817)). eToro network research also finds that leaders attract followers through social engagement ([Deng, Yang, Pelster, Tan](https://wiwi.uni-paderborn.de/fileadmin-wiwi/cetar/TAF_Working_Paper_Series/TAF_WP_074_DengYangPelsterTan2023_rev.pdf)). A verifiable *performance* signal is the missing piece, which supports Tape's thesis.
- **Leader returns vs copier returns (memecoins).** In arXiv 2601.08641, smart-money wallets averaged about **14%** per meme-coin trade, but an estimated copier earned about **3%** after frictions. Statistic-only copy models produced *negative* copier returns. The gap arises because a copier always trades against a worse AMM reserve ([arXiv 2601.08641](https://arxiv.org/html/2601.08641v2)). *Implication:* Tape should show an optional **"copyability" metric**, e.g., PnL recomputed with entries delayed by N seconds or one slot. This is future work.
- **Influencer calls.** Pacelli, Merkley, Piorkowski and Williams studied about 35.6k tweets from 180 crypto influencers. The first day after a call averaged **+1.83%**, followed by **−2.2% at day 10, −6.5% at day 30 and about −19% at three months**. Self-styled "experts" did worse ([HBS Working Knowledge](https://www.library.hbs.edu/working-knowledge/when-celebrity-crypto-influencers-rake-in-cash-investors-lose-big)).
- **Pump-and-dump groups.**
  - Xu and Livshits studied 220 Telegram-organised pumps ([arXiv 1811.10109](https://arxiv.org/pdf/1811.10109v1)).
  - Hamrick et al. counted 2,469 Telegram and 952 Discord pumps over six months of 2018 ([Hamrick et al.](https://discovery.ucl.ac.uk/10133232/1/SSRN-id3303365%20%281%29.pdf)).
  - "The Doge of Wall Street" built real-time detection over roughly 900 events ([arXiv 2105.00733](https://arxiv.org/html/2105.00733v2)).

  Organisers profit at participants' expense.
- **Telegram signal channels.** No peer-reviewed net-of-fee study was found. One self-published test of 22,632 calls found no channel beating luck after fees over 72 hours ([Bitcointalk post, unverified](https://bitcointalk.org/index.php?topic=5599721.0)). Vendor claims of 85–95% win rates are unaudited. **This evidence gap is itself a point for the pitch.**

---

## 5. Valuing an illiquid position at liquidation value

### 5.1 Standards and literature

- **Accounting fair value (IFRS 13 / US GAAP)** *prohibits* a blockage discount. Level 1 positions are measured at quoted price × quantity, whatever the position size ([IASB staff paper on blockage factors](https://www.ifrs.org/content/dam/ifrs/meetings/2008/september/iasb/fair-value-measurement/ap3b-blockage-factors.pdf), [IASB portfolio paper](https://www.ifrs.org/content/dam/ifrs/meetings/2015/april/iasb/fair-value-measurement/ap6-illustrative-example-for-ifrs13-portfolio.pdf)). That rule suits financial statements, but it is **exactly the wrong rule for a track record** on thin memecoin pools.
- **Bank prudential valuation (EU CRR Art. 105 and the EBA RTS)** requires additional valuation adjustments (AVAs) for **close-out costs** and **concentrated positions**. These target a 90% confidence "prudent value" below fair value ([EBA RTS on prudent valuation](https://www.eba.europa.eu/sites/default/documents/files/documents/10180/642449/1d93ef17-d7c5-47a6-bdbc-cfdb2cf1d072/EBA-RTS-2014-06%20RTS%20on%20Prudent%20Valuation.pdf?retry=1), [Delegated Reg. 2016/101](https://eur-lex.europa.eu/eli/reg_del/2016/101/oj/eng)). **This is the right precedent for Tape: a conservative exit value.**
- **Liquidity-adjusted VaR.** Bangia, Diebold, Schuermann and Stroughair add the half-spread cost (exogenous liquidity) to mid-price VaR. Ignoring it understated emerging-market risk by up to 25–30% ([NYU working paper](https://archive.nyu.edu/handle/2451/27135)).
- **Market impact and liquidation value.** Mark-to-market sums prices linearly, but liquidation value is non-linear in size. The empirical "square-root law" models impact as roughly σ·√(Q/V) ([Risk.net, "why mark-to-market values are wrong"](https://risk.net/risk-management/market-risk/2165163/liquidation-cost-why-mark-market-values-are-wrong), [Caccioli et al., impact-adjusted valuation, arXiv 1204.0922](https://arxiv.org/pdf/1204.0922), [Almgren–Chriss](https://en.wikipedia.org/wiki/Almgren%E2%80%93Chriss_model)).
- **AMMs make this exact rather than statistical.** For a constant-product pool, the output of selling Δx into reserves (x, y) with fee f is **Δy = y·(1−f)Δx / (x + (1−f)Δx)**. Price impact is the gap between mid price and execution price ([Uniswap v2 docs](https://docs.uniswap.org/contracts/v2/concepts/protocol-overview/how-uniswap-works), [Uniswap glossary](https://docs.uniswap.org/contracts/v2/concepts/protocol-overview/glossary), [Raydium CPMM docs](https://docs.raydium.io/algorithms/constant-product)). Concentrated-liquidity pools need tick-walk math or an aggregator quote.

### 5.2 Recommended procedure for Tape

1. For each open position of quantity Q, request a **sell quote for the full Q → USDC/SOL** from an aggregator. Jupiter's quote returns `outAmount` and `priceImpactPct`, the latter as a fraction ([Jupiter docs](https://developers.jup.ag/docs/api-reference/swap/v1/quote), [Jupiter custom swap guide](https://developers.jup.ag/docs/guides/how-to-build-a-custom-swap-with-metis)). Note that the Metis v1 endpoint is superseded by Swap V2. If no quote is available, use the CPMM formula on the deepest pool's reserves (`reserve_in_usd` from CoinGecko pools).
2. **Liquidation value LV = quoted out-amount × quote-asset USD price**, minus an estimated priority fee. Do not split the order over time: a single-shot exit is conservative and verifiable.
3. **No route, or pool liquidity under $1k: LV = 0.**
4. Publish both the **spot mark** and the **LV mark**, plus the **liquidity haircut** = 1 − LV / spot mark. Use LV in all headline metrics.
5. Freeze quotes at attestation time, and include the quote hash or slot in the attested payload so the figures are reproducible.

---

## 6. Proposed Tape metric definitions (v1)

All values are in USD and cover the union of bound wallets for a fixed window W ∈ {30, 90, 180} days ending at attestation slot T.

- **Trade price.** USD value of a swap = quote-side amount × quote-asset USD price (`price_from_in_usd` or `price_to_in_usd` for SOL/USDC), i.e. the execution price, as Nansen does.
- **Position.** Each (token) across the wallet set, where the token is not SOL, wSOL or a stablecoin. Bound wallets are consolidated.
- **Cost basis.** Weighted average cost of DEX-bought quantity. Quantity received by transfer or airdrop has **no basis**, and its sale is excluded from realized PnL and tallied in `unbacked_sell_usd`.
- **Realized PnL** = Σ (sell USD − avg cost × qty sold), over backed quantity only.
- **Unrealized PnL (LV)** = Σ (liquidation value − remaining basis) for open positions (§5).
- **Total PnL** = realized + unrealized (LV). **This is the headline.** Positions opened before W use their basis as of W-start, carried over from earlier history; the API allows 30-day pages, so fetch prior pages to establish the basis. Alternatively, label them "inherited".
- **Peak capital at risk** = max over t of Σ open cost basis. **Return on capital = Total PnL / peak capital at risk.** Not annualized.
- **Equity curve** = cumulative realized PnL + daily LV-unrealized. **Max drawdown** = max peak-to-trough decline of the equity curve, divided by (peak capital at risk + equity peak).
- **Closed positions N.** A position is closed when its remaining quantity is ≤ 1% of peak quantity, or when its LV is ≤ $1. **Win rate** = share of closed positions with positive PnL. **Profit factor** = Σ wins / |Σ losses|. Also report the **median position return**.
- **Concentration.** Top-1 and top-3 tokens' share of total PnL.
- **Significance.** t-stat of the per-position return mean, shown only when N ≥ 30. Sharpe and Sortino are computed on daily equity returns and shown only when there are ≥ 30 active days. They are never annualized for W < 365 days.
- **Integrity block.**
  - Wallet count, and each wallet's bind date bucket
  - Forward-verified share of PnL
  - `unbacked_sell_share`
  - Deployer-linked token PnL (excluded)
  - Launch-block / first-5-block PnL share
  - Wash/bump-flagged tokens (excluded)
  - `is_anomalous` trades excluded (count)
  - Liquidity haircut on open positions
  - Data-source caveats: CoinGecko's `kind` and anomaly criteria are undocumented ([CoinGecko](https://docs.coingecko.com/reference/wallet-trades)), so Tape should recompute buy/sell from token addresses rather than trust `kind`.
- **Reconciliation.** Cross-check realized PnL per token against CoinGecko `/onchain/wallets/{addr}/pnl` (`realized_pnl_usd`, `average_buy_price_usd`) and report the deviation. A large gap signals transfer, anomaly or method differences ([CoinGecko](https://docs.coingecko.com/reference/wallet-pnl)).

---

## 7. Honest limitations to state in the submission

- Tape cannot prove that a trader disclosed **all** of their wallets, and it cannot see hidden front-running wallets (§3.2 A10). It can make omission costly (append-only sets, forward tracking) and visible (inflow-from-outside share).
- Deployer-funding detection beyond 1–2 hops is incomplete. Pine Analytics found chains 5–7 hops deep ([Pine](https://pineanalytics.substack.com/p/exit-liquidity-machines)).
- CoinGecko trade classification and anomaly flags are undocumented black boxes, and the 30-day window limit forces pagination for 90- and 180-day windows ([CoinGecko](https://docs.coingecko.com/reference/wallet-trades)).
- Liquidation quotes are point-in-time. They are a conservative snapshot, not a guarantee.
- Past performance in memecoins is weak evidence: short windows, fat tails, and copier returns well below leader returns ([arXiv 2601.08641](https://arxiv.org/html/2601.08641v2)).
