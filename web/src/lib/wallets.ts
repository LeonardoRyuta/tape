import { getWallets } from "@wallet-standard/app";
import type { Wallet, WalletAccount } from "@wallet-standard/base";
import { SolanaSignMessage, type SolanaSignMessageFeature } from "@solana/wallet-standard-features";
import { b58encode } from "@tape/core";
import { useEffect, useState } from "react";

/** Wallets that can connect and sign a plain message on Solana (Phantom, Solflare, Backpack…). */
export function useSolanaWallets(): readonly Wallet[] {
  const [list, setList] = useState<readonly Wallet[]>([]);
  useEffect(() => {
    const ws = getWallets();
    const pick = () => setList(ws.get().filter(usable));
    pick();
    const offs = [ws.on("register", pick), ws.on("unregister", pick)];
    return () => offs.forEach((off) => off());
  }, []);
  return list;
}

function usable(w: Wallet): boolean {
  return "standard:connect" in w.features && SolanaSignMessage in w.features && w.chains.some((c) => c.startsWith("solana:"));
}

export async function connect(w: Wallet): Promise<readonly WalletAccount[]> {
  const f = w.features["standard:connect"] as { connect: (i?: { silent?: boolean }) => Promise<{ accounts: readonly WalletAccount[] }> };
  const { accounts } = await f.connect();
  return accounts.filter((a) => a.chains.some((c) => c.startsWith("solana:")));
}

export async function signMessage(w: Wallet, account: WalletAccount, message: string): Promise<string> {
  const f = (w.features as unknown as SolanaSignMessageFeature)[SolanaSignMessage];
  const [out] = await f.signMessage({ account, message: new TextEncoder().encode(message) });
  return b58encode(out.signature);
}
