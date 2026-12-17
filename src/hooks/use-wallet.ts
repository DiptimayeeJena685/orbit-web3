"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Address, Hex } from "viem";
import {
  getAnnouncedMetaMaskProvider,
  getLegacyMetaMaskProvider,
  parseAccounts,
  parseChainId,
  readTokenBalance,
  readWalletSnapshot,
  requestSepolia,
  sendSepoliaTransfer,
  walletErrorMessage,
  type TokenBalance,
  type WalletProvider,
} from "../lib/wallet";

export type WalletStatus = "disconnected" | "connecting" | "connected";

/** Connects only after an explicit user action. Wallet state is never persisted. */
export function useWallet() {
  const [provider, setProvider] = useState<WalletProvider | null>(null);
  const [address, setAddress] = useState<Address | null>(null);
  const [chainId, setChainId] = useState<number | null>(null);
  const [balance, setBalance] = useState<string | null>(null);
  const [status, setStatus] = useState<WalletStatus>("disconnected");
  const [error, setError] = useState<string | null>(null);
  const providerRef = useRef<WalletProvider | null>(null);
  const addressRef = useRef<Address | null>(null);
  const connectedRef = useRef(false);
  const connectingRef = useRef(false);
  const sendingRef = useRef(false);
  const mountedRef = useRef(false);
  const sessionRef = useRef(0);
  const refreshRef = useRef(0);

  const acceptProvider = useCallback((candidate: WalletProvider | null) => {
    if (!candidate || connectedRef.current || connectingRef.current) return;
    providerRef.current = candidate;
    setProvider(candidate);
  }, []);

  const clearConnection = useCallback(() => {
    sessionRef.current += 1;
    refreshRef.current += 1;
    connectedRef.current = false;
    connectingRef.current = false;
    addressRef.current = null;
    setAddress(null);
    setChainId(null);
    setBalance(null);
    setStatus("disconnected");
  }, []);

  const disconnect = useCallback(() => {
    clearConnection();
    setError(null);
  }, [clearConnection]);

  const synchronize = useCallback(async (activeProvider: WalletProvider, session: number) => {
    const refresh = ++refreshRef.current;
    const snapshot = await readWalletSnapshot(activeProvider);
    if (
      !mountedRef.current ||
      !connectedRef.current ||
      session !== sessionRef.current ||
      refresh !== refreshRef.current ||
      activeProvider !== providerRef.current
    ) return;
    addressRef.current = snapshot.address;
    setAddress(snapshot.address);
    setChainId(snapshot.chainId);
    setBalance(snapshot.balance);
    setError(snapshot.balanceError);
    setStatus("connected");
  }, []);

  const refresh = useCallback(async () => {
    const activeProvider = providerRef.current;
    if (!activeProvider || !connectedRef.current) return;
    const session = sessionRef.current;
    try {
      await synchronize(activeProvider, session);
    } catch (cause) {
      if (!mountedRef.current || session !== sessionRef.current) return;
      setBalance(null);
      setError(walletErrorMessage(cause));
    }
  }, [synchronize]);

  const connect = useCallback(async () => {
    if (connectingRef.current) return;
    if (connectedRef.current) {
      await refresh();
      return;
    }
    const activeProvider = providerRef.current ?? getLegacyMetaMaskProvider();
    if (!activeProvider) {
      setError("MetaMask was not detected. Install the browser extension or open this site in MetaMask's browser.");
      return;
    }
    providerRef.current = activeProvider;
    setProvider(activeProvider);
    const session = ++sessionRef.current;
    connectingRef.current = true;
    setStatus("connecting");
    setError(null);
    try {
      const accounts = parseAccounts(await activeProvider.request({ method: "eth_requestAccounts" }));
      if (!mountedRef.current || session !== sessionRef.current) return;
      if (!accounts.length) throw new Error("Select an account in MetaMask to connect.");
      connectedRef.current = true;
      await synchronize(activeProvider, session);
    } catch (cause) {
      if (!mountedRef.current || session !== sessionRef.current) return;
      clearConnection();
      setError(walletErrorMessage(cause));
    } finally {
      if (session === sessionRef.current) connectingRef.current = false;
    }
  }, [clearConnection, refresh, synchronize]);

  const switchToSepolia = useCallback(async () => {
    const activeProvider = providerRef.current;
    if (!activeProvider || !connectedRef.current) {
      setError("Connect MetaMask before switching networks.");
      return;
    }
    const session = sessionRef.current;
    setError(null);
    try {
      await requestSepolia(activeProvider);
      if (session === sessionRef.current) await refresh();
    } catch (cause) {
      if (mountedRef.current && session === sessionRef.current) setError(walletErrorMessage(cause));
    }
  }, [refresh]);

  const lookupToken = useCallback(async (tokenAddress: string): Promise<TokenBalance> => {
    const activeProvider = providerRef.current;
    const activeAddress = addressRef.current;
    const session = sessionRef.current;
    if (!activeProvider || !activeAddress || !connectedRef.current) {
      throw new Error("Connect MetaMask to look up a token balance.");
    }
    try {
      const token = await readTokenBalance(activeProvider, tokenAddress, activeAddress);
      if (!connectedRef.current || session !== sessionRef.current) {
        throw new Error("The wallet disconnected during this lookup. Reconnect and try again.");
      }
      return token;
    } catch (cause) {
      throw new Error(walletErrorMessage(cause, "This token could not be read on the selected network."));
    }
  }, []);

  const sendSepolia = useCallback(async (recipient: string, amount: string): Promise<Hex> => {
    const activeProvider = providerRef.current;
    const activeAddress = addressRef.current;
    const session = sessionRef.current;
    if (!activeProvider || !activeAddress || !connectedRef.current) {
      throw new Error("Connect MetaMask before sending Sepolia ETH.");
    }
    if (sendingRef.current) throw new Error("A transfer is already awaiting confirmation in MetaMask.");
    sendingRef.current = true;
    try {
      // This method is called only by the UI's reviewed-transfer confirmation.
      // No funds are moved until the user approves MetaMask's own request.
      const hash = await sendSepoliaTransfer(activeProvider, activeAddress, recipient, amount, () => (
        mountedRef.current &&
        connectedRef.current &&
        session === sessionRef.current &&
        addressRef.current === activeAddress
      ));
      void refresh();
      return hash;
    } catch (cause) {
      throw new Error(walletErrorMessage(cause));
    } finally {
      sendingRef.current = false;
    }
  }, [refresh]);

  useEffect(() => {
    mountedRef.current = true;
    const announced = (event: Event) => acceptProvider(getAnnouncedMetaMaskProvider(event));
    const detectLegacy = () => acceptProvider(getLegacyMetaMaskProvider());
    window.addEventListener("eip6963:announceProvider", announced);
    window.addEventListener("ethereum#initialized", detectLegacy);
    detectLegacy();
    window.dispatchEvent(new Event("eip6963:requestProvider"));
    const delayedDetection = window.setTimeout(detectLegacy, 500);
    return () => {
      mountedRef.current = false;
      sessionRef.current += 1;
      refreshRef.current += 1;
      window.clearTimeout(delayedDetection);
      window.removeEventListener("eip6963:announceProvider", announced);
      window.removeEventListener("ethereum#initialized", detectLegacy);
    };
  }, [acceptProvider]);

  useEffect(() => {
    if (!provider?.on) return;
    const onAccountsChanged = (rawAccounts: unknown) => {
      if (!connectedRef.current || provider !== providerRef.current) return;
      try {
        const accounts = parseAccounts(rawAccounts);
        if (!accounts.length) {
          disconnect();
          return;
        }
        refreshRef.current += 1;
        addressRef.current = accounts[0];
        setAddress(accounts[0]);
        setBalance(null);
        void refresh();
      } catch (cause) {
        clearConnection();
        setError(walletErrorMessage(cause));
      }
    };
    const onChainChanged = (rawChain: unknown) => {
      if (!connectedRef.current || provider !== providerRef.current) return;
      refreshRef.current += 1;
      setBalance(null);
      try {
        setChainId(parseChainId(rawChain));
        void refresh();
      } catch (cause) {
        setChainId(null);
        setError(walletErrorMessage(cause));
      }
    };
    const onDisconnect = () => {
      if (!connectedRef.current || provider !== providerRef.current) return;
      clearConnection();
      setError("MetaMask disconnected. Connect your wallet to continue.");
    };
    provider.on("accountsChanged", onAccountsChanged);
    provider.on("chainChanged", onChainChanged);
    provider.on("disconnect", onDisconnect);
    return () => {
      provider.removeListener?.("accountsChanged", onAccountsChanged);
      provider.removeListener?.("chainChanged", onChainChanged);
      provider.removeListener?.("disconnect", onDisconnect);
    };
  }, [clearConnection, disconnect, provider, refresh]);

  useEffect(() => {
    if (status !== "connected") return;
    const onVisible = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    const interval = window.setInterval(onVisible, 30_000);
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onVisible);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onVisible);
    };
  }, [refresh, status]);

  return {
    address,
    chainId,
    balance,
    status,
    error,
    providerAvailable: provider !== null,
    connect,
    disconnect,
    refresh,
    switchToSepolia,
    lookupToken,
    sendSepolia,
  };
}
