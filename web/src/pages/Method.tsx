import { ENGINE_VERSION, FLAG_TEXT, METHOD, engineHash, flagNames } from "@tape/core";

const usd = (n: number) => `$${n.toLocaleString("en-US")}`;
const pct = (n: number) => `${Math.round(n * 100)}%`;

export function Method() {
  return (
    <>
      <section className="hero" style={{ paddingBottom: "1.5rem" }}>
        <h1>Method</h1>
        <p className="lede">
          How each number on a card is computed. These rules are code ({ENGINE_VERSION}, hash <code style={{ fontFamily: "var(--figures)" }}>{engineHash().slice(0, 16)}…</code>), and every card names the engine that made it.
        </p>
      </section>

      <article className="sheet prose">
        <h2 style={{ marginTop: 0 }}>Where the data comes from</h2>
        <p>Everything comes from CoinGecko's onchain API (GeckoTerminal data), read by the attestor and hashed response by response:</p>
        <ul>
          <li><code>/onchain/networks/solana/wallets/&#123;wallet&#125;/trades</code>: every swap each wallet signed, in 30-day slices, including the ones CoinGecko marks anomalous so they can be counted and excluded openly.</li>
          <li><code>/onchain/simple/networks/solana/token_price/&#123;tokens&#125;</code> with pool reserves and last-trade times: today's marks for open positions.</li>
          <li><code>/onchain/networks/solana/tokens/&#123;token&#125;/ohlcv/day</code>: daily closes for positions held overnight, for the drawdown curve.</li>
          <li><code>/onchain/wallets/&#123;wallet&#125;/pnl</code>: CoinGecko's own all-time PnL, shown to the trader as a reference, never used in the card.</li>
        </ul>
        <p>Only swaps the wallet itself signed count. A swap someone else routed through the wallet does not.</p>

        <h2>Cost and profit</h2>
        <ul>
          <li>SOL, USDC and USDT are cash. A swap between two of them is moving money, not a trade.</li>
          <li>A swap is valued on its cash side: what was actually paid or received. A token-to-token swap uses CoinGecko's trade value for both sides.</li>
          <li>Cost basis is the weighted average cost, pooled across all of the trader's wallets, so moving a token between wallets is not a sale.</li>
          <li>Aggregator routes (SOL to A to B in one transaction) are netted into the one swap the trader made.</li>
          <li>Sales of tokens with no known purchase (airdrops, transfers in, buys before the lookback) are not counted as profit. They are left out of realized PnL and reported as the share of sales with known cost. CoinGecko's own PnL counts them as pure profit, which is the main reason the two can differ.</li>
          <li>Single trades over {usd(METHOD.maxTradeUsd)} are treated as data errors and excluded.</li>
        </ul>

        <h2>Open positions</h2>
        <p>
          Open positions are marked at what they would sell for now, not at the last price. Selling into a pool moves its price: the value is the constant-product proceeds against half of the pool's reserve. A token is worth nothing if its pools hold under {usd(METHOD.deadReserveUsd)}, it has no price, or it has not traded for {METHOD.deadAfterSecs / 86400} days. "In dead tokens" is the share of capital still sitting in such tokens.
        </p>

        <h2>Return, win rate and drawdown</h2>
        <ul>
          <li><strong>Return</strong> is total PnL over peak capital: the most money at work at once, including positions carried into the window. It cannot be inflated by recycling the same capital.</li>
          <li><strong>Win rate</strong> and <strong>profit factor</strong> count positions from flat to flat: buying a token in pieces and selling it in pieces is one position. Win rate is published only with at least 10 closed positions.</li>
          <li><strong>Max drawdown</strong> is the largest peak-to-trough fall in PnL over a daily curve built from CoinGecko's daily closes, as a share of the account at that peak (capital plus gains so far).</li>
          <li><strong>Median hold</strong> matches sales to purchases first-in, first-out, weighted by cost.</li>
        </ul>

        <h2>Flags</h2>
        <p>A card states what weakens it. The thresholds:</p>
        <ul>
          {flagNames(0xffff).map((f) => (
            <li key={f}>{FLAG_TEXT[f]}</li>
          ))}
        </ul>
        <p className="muted">
          In numbers: coverage under {pct(METHOD.lowCoverage)}, fewer than {METHOD.smallSample} closed positions, over {METHOD.automatedTradesPerDay} trades in a day, one token over {pct(METHOD.concentrated)} of gross profit, mismatched prices on over {pct(METHOD.mismatchShare)} of trades.
        </p>

        <h2>What is public and what is not</h2>
        <ul>
          <li>Public, on Solana: the rounded figures (two significant digits, win rate in 5-point steps, shares in whole percent), the window, the number of wallets, the flags, and hashes of the evidence, the private report and the engine.</li>
          <li>Not public: the wallets. The card holds a salted commitment to them. Each wallet is also bound to its trader profile under a keyed tag that only the attestor can compute, so a wallet cannot start a fresh profile or be left off a later card, and nobody else can test whether a given wallet is behind a card.</li>
          <li>The attestor signs and pays for every transaction, so no trader wallet ever appears on Solana next to a card.</li>
          <li>The trader keeps a private bundle: the CoinGecko responses, the wallets and the salt. With it, anyone can recompute the card exactly; without it, the card cannot be traced.</li>
        </ul>

        <h2>What you are trusting</h2>
        <p>
          The card's numbers are only as good as the attestor that computed them. In production the attestor runs in an Intel TDX enclave on Phala Cloud: its signing key is created inside the enclave, and its registration on Solana carries the enclave's measurement and quote hash, so anyone can check which code holds the key. A development attestor uses an ordinary key, and its cards say so. Either way, a trader who shares their bundle lets anyone verify every number without trusting the attestor at all.
        </p>
        <p>
          What no attestor can see: trades made from wallets the trader did not add. A card covers the wallets it names, and the count is public. Wallets once added can never be removed, so a trader cannot hide a losing wallet later.
        </p>
      </article>
    </>
  );
}
