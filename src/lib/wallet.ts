import {
  createPublicClient,
  createWalletClient,
  custom,
  erc20Abi,
  formatEther,
  formatUnits,
  getAddress,
  isAddress,
  parseEther,
  zeroAddress,
  type Address,
  type EIP1193Provider,
  type Hex,
} from "viem";
import { sepolia } from "viem/chains";

export const SEPOLIA_CHAIN_ID = sepolia.id;

/** The application uses the public provider only; it never receives a private key. */
export interface WalletProvider {
  request(args: {
    method: string;
    params?: readonly unknown[] | Record<string, unknown>;
  }): Promise<unknown>;
  on?(event: string, listener: (...args: unknown[]) => void): unknown;
  removeListener?(event: string, listener: (...args: unknown[]) => void): unknown;
  isMetaMask?: boolean;
  selectedAddress?: string | null;
  providers?: WalletProvider[];
}

export interface TokenBalance {
  address: Address;
  name: string;
  symbol: string;
  decimals: number;
  balance: string;
  rawBalance: string;
  chainId: number;
}

export interface WalletSnapshot {
  address: Address;
  chainId: number;
  balance: string | null;
  balanceError: string | null;
}

export function isWalletProvider(value: unknown): value is WalletProvider {
  return (
    typeof value === "object" &&
    value !== null &&
    "request" in value &&
    typeof value.request === "function"
  );
}

export function getLegacyMetaMaskProvider(): WalletProvider | null {
  if (typeof window === "undefined") return null;
  const candidate = (window as Window & { ethereum?: unknown }).ethereum;
  if (!isWalletProvider(candidate)) return null;
  const providerList = Array.isArray(candidate.providers) ? candidate.providers : [];
  const metamask = providerList.find(
    (item) => isWalletProvider(item) && item.isMetaMask === true,
  );
  return metamask ?? (candidate.isMetaMask === true ? candidate : null);
}

export function getAnnouncedMetaMaskProvider(event: Event): WalletProvider | null {
  const detail: unknown = (event as CustomEvent<unknown>).detail;
  if (typeof detail !== "object" || detail === null) return null;
  const announcement = detail as { info?: { rdns?: unknown }; provider?: unknown };
  if (
    announcement.info?.rdns === "io.metamask" &&
    isWalletProvider(announcement.provider)
  ) {
    return announcement.provider;
  }
  return null;
}

export function parseChainId(value: unknown): number {
  if (typeof value !== "string" || !/^0x[\da-f]+$/i.test(value)) {
    throw new Error("MetaMask returned an invalid network identifier.");
  }
  const result = Number(BigInt(value));
  if (!Number.isSafeInteger(result) || result <= 0) {
    throw new Error("This network identifier is not supported.");
  }
  return result;
}

export function parseAccounts(value: unknown): Address[] {
  if (!Array.isArray(value)) {
    throw new Error("MetaMask returned an invalid account list.");
  }
  return value
    .filter((account): account is string => typeof account === "string" && isAddress(account))
    .map((account) => getAddress(account));
}

export async function readWalletIdentity(provider: WalletProvider) {
  const [rawAccounts, rawChain] = await Promise.all([
    provider.request({ method: "eth_accounts" }),
    provider.request({ method: "eth_chainId" }),
  ]);
  const accounts = parseAccounts(rawAccounts);
  const address = accounts[0];
  if (!address) throw new Error("Connect an account in MetaMask to continue.");
  return { address, chainId: parseChainId(rawChain) };
}

function providerTransport(provider: WalletProvider) {
  return custom(provider as unknown as EIP1193Provider, { retryCount: 0 });
}

export async function readWalletSnapshot(provider: WalletProvider): Promise<WalletSnapshot> {
  const identity = await readWalletIdentity(provider);
  const client = createPublicClient({ transport: providerTransport(provider) });
  let balance: string | null = null;
  let balanceError: string | null = null;
  try {
    const rawBalance = await client.getBalance({ address: identity.address });
    const finalIdentity = await readWalletIdentity(provider);
    if (
      finalIdentity.chainId !== identity.chainId ||
      finalIdentity.address !== identity.address
    ) {
      throw new Error("Your account or network changed. Refresh the wallet to continue.");
    }
    balance = formatEther(rawBalance);
  } catch (error) {
    balanceError = walletErrorMessage(error, "The balance could not be loaded. Try refreshing.");
  }
  return { ...identity, balance, balanceError };
}

function cleanMetadata(value: string, fallback: string, maxLength: number) {
  return value.replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, maxLength) || fallback;
}

export async function readTokenBalance(
  provider: WalletProvider,
  tokenAddress: string,
  expectedAccount: Address,
): Promise<TokenBalance> {
  const input = tokenAddress.trim();
  if (!isAddress(input) || input.toLowerCase() === zeroAddress) {
    throw new Error("Enter a valid ERC-20 contract address.");
  }
  const address = getAddress(input);
  const initialIdentity = await readWalletIdentity(provider);
  if (initialIdentity.address !== expectedAccount) {
    throw new Error("Your account changed. Refresh the wallet and try again.");
  }
  const client = createPublicClient({ transport: providerTransport(provider) });
  const [name, symbol, decimals, rawBalance] = await Promise.all([
    client.readContract({ address, abi: erc20Abi, functionName: "name" }).catch(() => "ERC-20 token"),
    client.readContract({ address, abi: erc20Abi, functionName: "symbol" }).catch(() => "TOKEN"),
    client.readContract({ address, abi: erc20Abi, functionName: "decimals" }),
    client.readContract({
      address,
      abi: erc20Abi,
      functionName: "balanceOf",
      args: [expectedAccount],
    }),
  ]);
  const finalIdentity = await readWalletIdentity(provider);
  if (
    finalIdentity.chainId !== initialIdentity.chainId ||
    finalIdentity.address !== expectedAccount
  ) {
    throw new Error("Your account or network changed during this lookup. Please try again.");
  }
  if (!Number.isInteger(decimals) || decimals < 0 || decimals > 255) {
    throw new Error("This token returned an unsupported decimal count.");
  }
  return {
    address,
    name: cleanMetadata(name, "ERC-20 token", 80),
    symbol: cleanMetadata(symbol, "TOKEN", 16),
    decimals,
    balance: formatUnits(rawBalance, decimals),
    rawBalance: rawBalance.toString(),
    chainId: initialIdentity.chainId,
  };
}

export function validateSepoliaTransfer(recipient: string, amount: string) {
  const destination = recipient.trim();
  if (!isAddress(destination) || destination.toLowerCase() === zeroAddress) {
    throw new Error("Enter a valid recipient wallet address.");
  }
  const normalizedAmount = amount.trim();
  if (!/^(?:0|[1-9]\d{0,30})(?:\.\d{1,18})?$/.test(normalizedAmount)) {
    throw new Error("Enter a positive ETH amount with up to 18 decimal places.");
  }
  const value = parseEther(normalizedAmount);
  if (value <= 0n) throw new Error("The amount must be greater than zero.");
  return { to: getAddress(destination), value };
}

export async function sendSepoliaTransfer(
  provider: WalletProvider,
  expectedAccount: Address,
  recipient: string,
  amount: string,
  isCurrentSession: () => boolean = () => true,
): Promise<Hex> {
  const { to, value } = validateSepoliaTransfer(recipient, amount);
  if (!isCurrentSession()) throw new Error("The wallet session changed. Review the transfer again.");
  const identity = await readWalletIdentity(provider);
  if (identity.chainId !== SEPOLIA_CHAIN_ID) {
    throw new Error("Switch MetaMask to Ethereum Sepolia before sending test ETH.");
  }
  if (identity.address !== expectedAccount) {
    throw new Error("Your account changed. Review this transfer again before sending.");
  }
  const publicClient = createPublicClient({
    chain: sepolia,
    transport: providerTransport(provider),
  });
  const available = await publicClient.getBalance({ address: expectedAccount });
  if (value >= available) {
    throw new Error("Leave enough Sepolia ETH in your wallet to cover the network fee.");
  }
  // Recheck after all asynchronous reads. The wallet client also pins the chain
  // and sends the reviewed account explicitly to MetaMask's confirmation prompt.
  const finalIdentity = await readWalletIdentity(provider);
  if (
    finalIdentity.chainId !== SEPOLIA_CHAIN_ID ||
    finalIdentity.address !== expectedAccount ||
    !isCurrentSession()
  ) {
    throw new Error("Your account or network changed. Review the transfer again.");
  }
  const guardedProvider: WalletProvider = {
    request: async (args) => {
      if (args.method === "eth_sendTransaction" || args.method === "wallet_sendTransaction") {
        if (!isCurrentSession()) throw new Error("The wallet session changed. Review the transfer again.");
        const latestIdentity = await readWalletIdentity(provider);
        if (
          latestIdentity.chainId !== SEPOLIA_CHAIN_ID ||
          latestIdentity.address !== expectedAccount ||
          !isCurrentSession()
        ) {
          throw new Error("Your account or network changed. Review the transfer again.");
        }
        const params = args.params;
        if (!Array.isArray(params) || typeof params[0] !== "object" || params[0] === null) {
          throw new Error("The transfer request could not be prepared.");
        }
        // Carry the reviewed chain into the wallet request as well as checking
        // the active network. This prevents a pending request being rebound to
        // another chain if the wallet changes networks during confirmation.
        return provider.request({
          ...args,
          params: [{ ...params[0], chainId: "0xaa36a7" }],
        });
      }
      return provider.request(args);
    },
  };
  const walletClient = createWalletClient({
    account: expectedAccount,
    chain: sepolia,
    transport: providerTransport(guardedProvider),
  });
  return walletClient.sendTransaction({
    account: expectedAccount,
    chain: sepolia,
    to,
    value,
  });
}

export async function requestSepolia(provider: WalletProvider): Promise<void> {
  try {
    await provider.request({
      method: "wallet_switchEthereumChain",
      params: [{ chainId: "0xaa36a7" }],
    });
  } catch (error) {
    if (getErrorCode(error) !== 4902) throw error;
    await provider.request({
      method: "wallet_addEthereumChain",
      params: [{
        chainId: "0xaa36a7",
        chainName: "Ethereum Sepolia",
        nativeCurrency: { name: "Sepolia Ether", symbol: "ETH", decimals: 18 },
        rpcUrls: [...sepolia.rpcUrls.default.http],
        blockExplorerUrls: [sepolia.blockExplorers.default.url],
      }],
    });
    await provider.request({
      method: "wallet_switchEthereumChain",
      params: [{ chainId: "0xaa36a7" }],
    });
  }
}

export function getErrorCode(error: unknown): number | null {
  let current = error;
  for (let index = 0; index < 7; index += 1) {
    if (typeof current !== "object" || current === null) return null;
    const item = current as Record<string, unknown>;
    if (typeof item.code === "number") return item.code;
    current = item.cause ?? item.error ?? (
      typeof item.data === "object" && item.data !== null
        ? (item.data as Record<string, unknown>).originalError
        : null
    );
  }
  return null;
}

export function walletErrorMessage(
  error: unknown,
  fallback = "The wallet request could not be completed. Please try again.",
): string {
  const code = getErrorCode(error);
  if (code === 4001) return "The request was declined in MetaMask. You can try again.";
  if (code === -32002) return "A MetaMask request is already open. Check your wallet extension.";
  if (code === 4100) return "Allow this account to connect in MetaMask, then try again.";
  if (code === 4900 || code === 4901) return "MetaMask is disconnected from the network. Reconnect and try again.";
  if (code === 4902) return "This network is not available in MetaMask yet.";
  if (typeof error === "object" && error !== null) {
    const item = error as { shortMessage?: unknown; message?: unknown };
    const message = typeof item.shortMessage === "string" ? item.shortMessage : item.message;
    if (typeof message === "string") {
      if (/insufficient funds/i.test(message)) return "There is not enough Sepolia ETH to cover the amount and network fee.";
      if (/user rejected|user denied/i.test(message)) return "The request was declined in MetaMask. You can try again.";
      return message.slice(0, 240);
    }
  }
  return fallback;
}
