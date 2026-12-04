import { gunzipSync } from "node:zlib";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { verifyBundle, type ProofBundle } from "@tape/core";
import { CoinGecko } from "../src/coingecko.js";
import { devIdentity } from "../src/identity.js";
import { prove } from "../src/prove.js";

const fixture = JSON.parse(gunzipSync(readFileSync(new URL("../fixtures/demo-7mtiv8-90d.json.gz", import.meta.url))).toString("utf8"));

async function bundle(): Promise<ProofBundle> {
  const identity = await devIdentity(mkdtempSync(join(tmpdir(), "tape-")));
  const r = await prove(
    { wallets: fixture.wallets, windowDays: fixture.windowDays, windowEnd: fixture.windowEnd, demo: true, handle: "fixture" },
    { identity, cg: new CoinGecko({ fixture: fixture.evidence }) },
  );
  return JSON.parse(JSON.stringify(r.bundle)); // as the trader would download it
}

/** The trades response with the most swaps (some 30-day slices are empty). */
const busiest = (b: ProofBundle) =>
  b.report.evidence.filter((e) => e.kind === "trades").sort((x, y) => JSON.parse(b.bodies[y.id]).data.length - JSON.parse(b.bodies[x.id]).data.length)[0];

test("a trader's bundle re-derives the published card byte for byte", async () => {
  const b = await bundle();
  const v = verifyBundle(b, b.card!.payload);
  assert.equal(v.ok, true, JSON.stringify(v.checks.filter((c) => !c.ok)));
  assert.equal(v.differences.length, 0);
});

test("an edited CoinGecko response is caught", async () => {
  const b = await bundle();
  const id = busiest(b).id;
  const edited = b.bodies[id].replace(/"volume_in_usd":"(\d)/, '"volume_in_usd":"9$1');
  assert.notEqual(edited, b.bodies[id]);
  b.bodies[id] = edited;
  const v = verifyBundle(b, b.card!.payload);
  assert.equal(v.ok, false);
  assert.equal(v.checks[0].ok, false);
});

test("a dropped losing trade is caught even if hashes are recomputed", async () => {
  const b = await bundle();
  // Remove a trade and re-hash honestly: the evidence root then no longer matches the card.
  const { sha256Hex } = await import("@tape/core");
  const e = busiest(b);
  const body = JSON.parse(b.bodies[e.id]);
  body.data = body.data.slice(1);
  b.bodies[e.id] = JSON.stringify(body);
  e.bodySha256 = sha256Hex(new TextEncoder().encode(b.bodies[e.id]));
  const v = verifyBundle(b, b.card!.payload);
  assert.equal(v.ok, false);
});

test("claiming a different wallet set is caught", async () => {
  const b = await bundle();
  b.report.wallets = ["9GQLG94XLPwcb1AQtudXekA75iTP7gvwBekb1Wt4X4SN"];
  const v = verifyBundle(b, b.card!.payload);
  assert.equal(v.ok, false);
});
