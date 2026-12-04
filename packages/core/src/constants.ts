/** Mints treated as cash: a swap between two of these is a cash move, not a trade. */
export const SOL_MINT = "So11111111111111111111111111111111111111112";
export const USDC_MINT = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
export const USDT_MINT = "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB";

export const QUOTE_MINTS: ReadonlySet<string> = new Set([SOL_MINT, USDC_MINT, USDT_MINT]);

/** Version of the scoring method. Bump on any change that can move a number. */
export const ENGINE_VERSION = "tape-engine/1.1.0";

export const DAY = 86_400;

/** Method constants. Each one is printed on /method next to the metric it affects. */
export const METHOD = {
  /** A quote-side value and a non-quote-side value that differ by more than this are flagged. */
  priceMismatchRatio: 1.5,
  /** Trades worth more than this are treated as data errors and excluded. */
  maxTradeUsd: 25_000_000,
  /** A position whose remaining cost basis is below this is treated as closed. */
  dustUsd: 1,
  /** Fraction of the largest amount held in an episode below which the position counts as closed. */
  dustFraction: 0.001,
  /** A token is "dead" if its pools hold less than this, or it has no price at all. */
  deadReserveUsd: 1_000,
  /** ...or if its last trade is older than this. */
  deadAfterSecs: 14 * DAY,
  /** Above this many trades in one day the record is labelled automated. */
  automatedTradesPerDay: 300,
  /** Basis coverage below this is labelled low coverage. */
  lowCoverage: 0.8,
  /** Fewer closed positions than this is labelled a small sample. */
  smallSample: 20,
  /** One token providing more than this share of gross profit is labelled concentrated. */
  concentrated: 0.5,
  /** Share of priced trades with mismatched sides above which the record is flagged. */
  mismatchShare: 0.02,
  /** Drawdown percent is measured against capital plus PnL at the preceding peak. */
  drawdownBase: "account-at-peak",
} as const;
