import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";
import {
  DEFAULT_TOKEN_DRAFT,
  MAX_TOKEN_SUPPLY,
  TOKEN_DECIMALS,
  generateTokenSource,
  validateTokenDraft,
  type TokenDraft,
} from "./token-studio";

function draft(changes: Partial<TokenDraft> = {}): TokenDraft {
  return { ...DEFAULT_TOKEN_DRAFT, ...changes };
}

test("the default token draft is valid with 18 decimals", () => {
  assert.deepEqual(validateTokenDraft(DEFAULT_TOKEN_DRAFT), {});
  assert.equal(TOKEN_DECIMALS, 18);
});

test("supply boundaries are accepted without floating-point conversion", () => {
  assert.deepEqual(validateTokenDraft(draft({ supply: "1" })), {});
  assert.deepEqual(validateTokenDraft(draft({ supply: MAX_TOKEN_SUPPLY })), {});
  assert.match(
    generateTokenSource(draft({ supply: MAX_TOKEN_SUPPLY })),
    /uint256 wholeTokenSupply = 1000000000000;/,
  );
});

test("invalid or excessive supply never reaches the source generator", () => {
  for (const supply of [
    "",
    "0",
    "0000",
    "-1",
    "+1",
    "1.5",
    "1e6",
    "1_000",
    "1,000",
    "NaN",
    "Infinity",
    "1000000000001",
    "9".repeat(1000),
    "10; function mint() public {}",
  ]) {
    assert.ok(validateTokenDraft(draft({ supply })).supply, supply);
    assert.throws(() => generateTokenSource(draft({ supply })), /Invalid token draft/);
  }
});

test("unsafe token names cannot escape the Solidity string", () => {
  for (const name of [
    "",
    " ",
    "A".repeat(41),
    'Orbit\", \"ORB\") {} //',
    "Orbit\\Token",
    "Orbit\nToken",
    "Orbit\tToken",
    "Orbit\u0000Token",
    "Orbit/* comment */",
    "Orbit🚀",
    "<script>",
  ]) {
    assert.ok(validateTokenDraft(draft({ name })).name, name);
    assert.throws(() => generateTokenSource(draft({ name })), /Invalid token draft/);
  }
});

test("symbol accepts only its specified uppercase letter format", () => {
  for (const symbol of ["", "A", "ABCDEFGHI", "orb", "ORB1", "OR B", 'OR"B']) {
    assert.ok(validateTokenDraft(draft({ symbol })).symbol, symbol);
  }
  assert.deepEqual(validateTokenDraft(draft({ symbol: "AB" })), {});
  assert.deepEqual(validateTokenDraft(draft({ symbol: "ABCDEFGH" })), {});
});

test("outer whitespace and leading zeros are normalized, not interpolated", () => {
  const source = generateTokenSource(
    draft({ name: "  Orbit_Test-2  ", symbol: " ORBT ", supply: " 0001000 " }),
  );
  assert.match(source, /ERC20\("Orbit_Test-2", "ORBT"\)/);
  assert.match(source, /uint256 wholeTokenSupply = 1000;/);
  assert.doesNotMatch(source, /0001000/);
});

test("validation returns all invalid fields and does not mutate the draft", () => {
  const input = Object.freeze(draft({ name: "", symbol: "x", supply: "0" }));
  assert.deepEqual(Object.keys(validateTokenDraft(input)).sort(), ["name", "supply", "symbol"]);
  assert.equal(input.name, "");
  assert.equal(input.symbol, "x");
  assert.equal(input.supply, "0");
});

test("runtime values with invalid types are rejected rather than coerced", () => {
  const input = { name: null, symbol: 42, supply: 1000 } as unknown as TokenDraft;
  assert.deepEqual(Object.keys(validateTokenDraft(input)).sort(), ["name", "supply", "symbol"]);
});

test("generated source has constructor-only supply and uses checked unit scaling", () => {
  const source = generateTokenSource(DEFAULT_TOKEN_DRAFT);
  assert.match(source, /pragma solidity \^0\.8\.20;/);
  assert.match(source, /@openzeppelin\/contracts\/token\/ERC20\/ERC20\.sol/);
  assert.match(source, /constructor\(\) ERC20\("Orbit Token", "ORB"\)/);
  assert.match(source, /_mint\(msg\.sender, wholeTokenSupply \* \(10 \*\* uint256\(decimals\(\)\)\)\);/);
  assert.equal((source.match(/_mint\(/g) ?? []).length, 1);
  assert.doesNotMatch(source, /function\s+mint\b|Ownable|onlyOwner|blacklist|unchecked/);
  assert.match(source, /Undeployed fixed-supply token draft/);
});

test("the included starter contract matches the default export", () => {
  const starter = readFileSync(new URL("../../contracts/OrbitToken.sol", import.meta.url), "utf8");
  assert.equal(starter, generateTokenSource(DEFAULT_TOKEN_DRAFT));
});

test("the exported source compiles and exposes the standard ERC-20 interface only", () => {
  const require = createRequire(import.meta.url);
  const solc = require("solc");
  const input = {
    language: "Solidity",
    sources: { "OrbitToken.sol": { content: generateTokenSource(DEFAULT_TOKEN_DRAFT) } },
    settings: {
      optimizer: { enabled: true, runs: 200 },
      outputSelection: { "*": { "*": ["abi", "evm.bytecode.object"] } },
    },
  };
  const output = JSON.parse(
    solc.compile(JSON.stringify(input), {
      import: (importPath: string) => {
        try {
          return { contents: readFileSync(require.resolve(importPath), "utf8") };
        } catch {
          return { error: `Unresolved import: ${importPath}` };
        }
      },
    }),
  );
  const errors = (output.errors ?? []).filter(
    (issue: { severity: string }) => issue.severity === "error",
  );
  assert.deepEqual(errors, []);
  const compiled = output.contracts["OrbitToken.sol"].OrbitToken;
  assert.ok(compiled.evm.bytecode.object.length > 0);
  const functions = compiled.abi
    .filter((entry: { type: string }) => entry.type === "function")
    .map((entry: { name: string }) => entry.name)
    .sort();
  assert.deepEqual(functions, [
    "allowance", "approve", "balanceOf", "decimals", "name", "symbol",
    "totalSupply", "transfer", "transferFrom",
  ]);
});
