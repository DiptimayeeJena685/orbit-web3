import assert from "node:assert/strict";
import test from "node:test";
import { encodeFunctionResult, erc20Abi } from "viem";
import {
  SEPOLIA_CHAIN_ID,
  getAnnouncedMetaMaskProvider,
  parseAccounts,
  parseChainId,
  readTokenBalance,
  readWalletSnapshot,
  requestSepolia,
  sendSepoliaTransfer,
  validateSepoliaTransfer,
  walletErrorMessage,
  type WalletProvider,
} from "../src/lib/wallet";

const ACCOUNT = "0x1111111111111111111111111111111111111111";
const RECIPIENT = "0x2222222222222222222222222222222222222222";
const TOKEN = "0x3333333333333333333333333333333333333333";
const SEPOLIA_HEX = "0xaa36a7";

function mockProvider(overrides: {
  chain?: string;
  accounts?: string[];
  balance?: string;
  request?: WalletProvider["request"];
} = {}) {
  const calls: string[] = [];
  const provider: WalletProvider = {
    request: async (args) => {
      calls.push(args.method);
      if (overrides.request) return overrides.request(args);
      if (args.method === "eth_chainId") return overrides.chain ?? SEPOLIA_HEX;
      if (args.method === "eth_accounts") return overrides.accounts ?? [ACCOUNT];
      if (args.method === "eth_getBalance") return overrides.balance ?? "0xde0b6b3a7640000";
      if (args.method === "eth_sendTransaction") return `0x${"ab".repeat(32)}`;
      throw new Error(`Unexpected RPC method: ${args.method}`);
    },
  };
  return { provider, calls };
}

test("Sepolia transfer amounts preserve single-wei precision", () => {
  assert.equal(validateSepoliaTransfer(RECIPIENT, "0.000000000000000001").value, 1n);
  assert.equal(validateSepoliaTransfer(RECIPIENT, "1.234567890123456789").value, 1_234_567_890_123_456_789n);
});

test("invalid and silently-roundable transfer amounts are rejected", () => {
  for (const value of ["0", "0.0", "-1", "1e3", "1,000", "NaN", "Infinity", "", ".", "01", "1.0000000000000000001"]) {
    assert.throws(() => validateSepoliaTransfer(RECIPIENT, value), Error, value);
  }
  assert.throws(() => validateSepoliaTransfer("0x0", "1"));
  assert.throws(() => validateSepoliaTransfer(`0x${"0".repeat(40)}`, "1"));
});

test("a mainnet provider never receives a send transaction request", async () => {
  const { provider, calls } = mockProvider({ chain: "0x1" });
  await assert.rejects(sendSepoliaTransfer(provider, ACCOUNT, RECIPIENT, "0.1"), /Sepolia/);
  assert.equal(calls.includes("eth_sendTransaction"), false);
  assert.equal(calls.includes("eth_getBalance"), false);
});

test("the reviewed sender must still match the connected account", async () => {
  const { provider, calls } = mockProvider({ accounts: [RECIPIENT] });
  await assert.rejects(sendSepoliaTransfer(provider, ACCOUNT, RECIPIENT, "0.1"), /account changed/i);
  assert.equal(calls.includes("eth_sendTransaction"), false);
});

test("a network change during the balance read cancels a transfer", async () => {
  let chain = SEPOLIA_HEX;
  const { provider, calls } = mockProvider({
    request: async ({ method }) => {
      if (method === "eth_accounts") return [ACCOUNT];
      if (method === "eth_chainId") return chain;
      if (method === "eth_getBalance") {
        chain = "0x1";
        return "0xde0b6b3a7640000";
      }
      throw new Error(`Unexpected request: ${method}`);
    },
  });
  await assert.rejects(sendSepoliaTransfer(provider, ACCOUNT, RECIPIENT, "0.1"), /network changed/i);
  assert.equal(calls.includes("eth_sendTransaction"), false);
});

test("a full-balance transfer is blocked to leave room for gas", async () => {
  const { provider, calls } = mockProvider();
  await assert.rejects(sendSepoliaTransfer(provider, ACCOUNT, RECIPIENT, "1"), /network fee/i);
  assert.equal(calls.includes("eth_sendTransaction"), false);
});

test("read-only wallet snapshots preserve the actual current chain", async () => {
  const { provider, calls } = mockProvider({ chain: "0x1" });
  assert.deepEqual(await readWalletSnapshot(provider), {
    address: ACCOUNT,
    chainId: 1,
    balance: "1",
    balanceError: null,
  });
  assert.equal(calls.includes("eth_requestAccounts"), false);
  assert.equal(calls.includes("wallet_switchEthereumChain"), false);
});

test("a balance RPC outage does not fabricate a zero balance", async () => {
  const { provider } = mockProvider({
    request: async ({ method }) => {
      if (method === "eth_accounts") return [ACCOUNT];
      if (method === "eth_chainId") return SEPOLIA_HEX;
      throw new Error("Balance request unavailable");
    },
  });
  const snapshot = await readWalletSnapshot(provider);
  assert.equal(snapshot.balance, null);
  assert.equal(snapshot.chainId, SEPOLIA_CHAIN_ID);
  assert.ok(snapshot.balanceError);
});

test("an explicit Sepolia transfer carries the reviewed sender, recipient, amount, and chain", async () => {
  let submitted: Record<string, string> | undefined;
  const { provider } = mockProvider({
    request: async ({ method, params }) => {
      if (method === "eth_accounts") return [ACCOUNT];
      if (method === "eth_chainId") return SEPOLIA_HEX;
      if (method === "eth_getBalance") return "0xde0b6b3a7640000";
      if (method === "eth_sendTransaction") {
        submitted = (params as [Record<string, string>])[0];
        return `0x${"ab".repeat(32)}`;
      }
      throw new Error(`Unexpected request: ${method}`);
    },
  });
  assert.equal(await sendSepoliaTransfer(provider, ACCOUNT, RECIPIENT, "0.1"), `0x${"ab".repeat(32)}`);
  assert.equal(submitted?.from, ACCOUNT);
  assert.equal(submitted?.to, RECIPIENT);
  assert.equal(submitted?.chainId, SEPOLIA_HEX);
  assert.equal(BigInt(submitted?.value ?? "0"), 100_000_000_000_000_000n);
});

test("disconnecting during the balance read cancels the pending transfer", async () => {
  let active = true;
  const { provider, calls } = mockProvider({
    request: async ({ method }) => {
      if (method === "eth_accounts") return [ACCOUNT];
      if (method === "eth_chainId") return SEPOLIA_HEX;
      if (method === "eth_getBalance") {
        active = false;
        return "0xde0b6b3a7640000";
      }
      throw new Error(`Unexpected request: ${method}`);
    },
  });
  await assert.rejects(sendSepoliaTransfer(provider, ACCOUNT, RECIPIENT, "0.1", () => active), /changed/i);
  assert.equal(calls.includes("eth_sendTransaction"), false);
});

test("token lookup uses the contract decimals and account balance", async () => {
  const { provider } = mockProvider({
    request: async ({ method, params }) => {
      if (method === "eth_accounts") return [ACCOUNT];
      if (method === "eth_chainId") return SEPOLIA_HEX;
      if (method === "eth_call") {
        const transaction = (params as [{ data: string }])[0];
        const selector = transaction.data.slice(0, 10);
        if (selector === "0x06fdde03") return encodeFunctionResult({ abi: erc20Abi, functionName: "name", result: "Example USD" });
        if (selector === "0x95d89b41") return encodeFunctionResult({ abi: erc20Abi, functionName: "symbol", result: "EUSD" });
        if (selector === "0x313ce567") return encodeFunctionResult({ abi: erc20Abi, functionName: "decimals", result: 6 });
        if (selector === "0x70a08231") return encodeFunctionResult({ abi: erc20Abi, functionName: "balanceOf", result: 12_345_678n });
      }
      throw new Error(`Unexpected request: ${method}`);
    },
  });
  assert.deepEqual(await readTokenBalance(provider, TOKEN, ACCOUNT), {
    address: TOKEN,
    name: "Example USD",
    symbol: "EUSD",
    decimals: 6,
    balance: "12.345678",
    rawBalance: "12345678",
    chainId: SEPOLIA_CHAIN_ID,
  });
});

test("token lookup rejects invalid addresses before RPC requests", async () => {
  const { provider, calls } = mockProvider();
  await assert.rejects(readTokenBalance(provider, "not-a-contract", ACCOUNT), /contract address/i);
  assert.equal(calls.length, 0);
});

test("network addition is only requested when Sepolia is unknown", async () => {
  const methods: string[] = [];
  let firstSwitch = true;
  const provider: WalletProvider = {
    request: async ({ method }) => {
      methods.push(method);
      if (firstSwitch) {
        firstSwitch = false;
        throw { code: 4902 };
      }
      return null;
    },
  };
  await requestSepolia(provider);
  assert.deepEqual(methods, ["wallet_switchEthereumChain", "wallet_addEthereumChain", "wallet_switchEthereumChain"]);
});

test("declining a network switch does not trigger an add-network request", async () => {
  const methods: string[] = [];
  const provider: WalletProvider = {
    request: async ({ method }) => {
      methods.push(method);
      throw { code: 4001 };
    },
  };
  await assert.rejects(requestSepolia(provider));
  assert.deepEqual(methods, ["wallet_switchEthereumChain"]);
});

test("EIP-6963 only selects a valid MetaMask announcement", () => {
  const { provider } = mockProvider();
  const valid = new CustomEvent("eip6963:announceProvider", { detail: { info: { rdns: "io.metamask" }, provider } });
  const unrelated = new CustomEvent("eip6963:announceProvider", { detail: { info: { rdns: "com.other" }, provider } });
  assert.equal(getAnnouncedMetaMaskProvider(valid), provider);
  assert.equal(getAnnouncedMetaMaskProvider(unrelated), null);
  assert.equal(getAnnouncedMetaMaskProvider(new Event("eip6963:announceProvider")), null);
});

test("provider responses and errors have useful validation", () => {
  assert.equal(parseChainId(SEPOLIA_HEX), 11155111);
  assert.throws(() => parseChainId("11155111"));
  assert.throws(() => parseChainId("0x0"));
  assert.deepEqual(parseAccounts([ACCOUNT, "broken"]), [ACCOUNT]);
  assert.match(walletErrorMessage({ cause: { code: 4001 } }), /declined/i);
  assert.match(walletErrorMessage({ code: -32002 }), /already open/i);
});
