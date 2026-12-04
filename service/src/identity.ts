import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { createKeyPairSignerFromBytes, createKeyPairSignerFromPrivateKeyBytes, type KeyPairSigner } from "@solana/kit";
import { bytesToHex, hexToBytes, sha256Hex } from "@tape/core";
import { parseTdxQuote, reportDataFor } from "./tdx.js";

/**
 * The attestor's two secrets:
 *  - a signing key, which signs and pays for every card transaction;
 *  - a binding secret, the HMAC key for wallet tags and profile ids.
 *
 * dev: both live in local files (keys/, gitignored). Cards say "dev".
 * tdx: inside a Phala dstack CVM (Intel TDX). The signing key is generated fresh at each boot
 *      and bound to this boot's quote via report_data, so it never exists outside this exact
 *      measured code. The binding secret comes from dstack's KMS (getKey), which derives the
 *      same key for the same app on every boot, so wallet tags stay stable across restarts
 *      and are never computable outside the enclave.
 */
export interface Identity {
  kind: "dev" | "tdx";
  signer: KeyPairSigner;
  bindingSecret: Uint8Array;
  attestation?: {
    teeType: number; // 5 = Intel TDX
    quoteHex: string;
    quoteHash: string;
    reportData: string;
    measurement: string; // RTMR3
    mrtd: string;
    eventLog?: string;
  };
  app?: { appId?: string; composeHash?: string; instanceId?: string };
}

function loadOrCreate(path: string, make: () => Uint8Array): Uint8Array {
  if (!existsSync(path)) {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, JSON.stringify([...make()]));
  }
  return Uint8Array.from(JSON.parse(readFileSync(path, "utf8")));
}

export async function devIdentity(dir: string): Promise<Identity> {
  const kp = loadOrCreate(`${dir}/attestor.json`, () => {
    // solana-keygen format: 32-byte seed then 32-byte public key. The public half is filled below.
    return new Uint8Array(64);
  });
  let signer: KeyPairSigner;
  if (kp.every((x) => x === 0)) {
    const seed = crypto.getRandomValues(new Uint8Array(32));
    const s = await createKeyPairSignerFromPrivateKeyBytes(seed, true);
    const pub = new Uint8Array(await crypto.subtle.exportKey("raw", s.keyPair.publicKey));
    writeFileSync(`${dir}/attestor.json`, JSON.stringify([...seed, ...pub]));
    signer = await createKeyPairSignerFromBytes(Uint8Array.from([...seed, ...pub]));
  } else {
    signer = await createKeyPairSignerFromBytes(kp);
  }
  const bindingSecret = loadOrCreate(`${dir}/binding-secret.json`, () => crypto.getRandomValues(new Uint8Array(32)));
  return { kind: "dev", signer, bindingSecret };
}

export async function tdxIdentity(): Promise<Identity> {
  const mod: any = await import("@phala/dstack-sdk" as string);
  // DstackClientV0 speaks the guest API every Phala TDX node serves (getKey + getQuote).
  const client = new mod.DstackClientV0();
  const key = await client.getKey("tape/binding/v1", "hmac");
  const bindingSecret: Uint8Array = (key.key as Uint8Array).slice(0, 32);

  const seed = crypto.getRandomValues(new Uint8Array(32));
  const signer = await createKeyPairSignerFromPrivateKeyBytes(seed, false);
  const reportData = reportDataFor(signer.address);
  const q = await client.getQuote(reportData);
  const quoteHex: string = q.quote.replace(/^0x/, "");
  const quote = hexToBytes(quoteHex);
  const body = parseTdxQuote(quote);
  if (body.reportData !== bytesToHex(reportData)) throw new Error("TDX quote does not carry the attestor key in report_data");
  let app: Identity["app"];
  try {
    const info = await client.info();
    app = { appId: info.app_id, composeHash: info.compose_hash ?? info.tcb_info?.compose_hash, instanceId: info.instance_id };
  } catch {
    /* optional context */
  }
  return {
    kind: "tdx",
    signer,
    bindingSecret,
    app,
    attestation: { teeType: 5, quoteHex, quoteHash: sha256Hex(quote), reportData: body.reportData, measurement: body.rtmr3, mrtd: body.mrtd, eventLog: q.event_log },
  };
}

export async function loadIdentity(): Promise<Identity> {
  if (process.env.TAPE_TEE === "dstack") return tdxIdentity();
  return devIdentity(process.env.TAPE_KEYS_DIR || "../keys");
}
