# Orbit token source

Token Studio exports an undeployed Solidity source file for a fixed-supply ERC-20 token. Exporting the file does not create a token or send a blockchain transaction.

The included example defines **Orbit Token (ORB)** with **1,000,000 whole tokens** and **18 decimal places**. Its constructor allocates the complete supply to the deploying account. It has no public mint function or administrative roles.

## Dependencies and units

The source targets Solidity `^0.8.20` and imports the standard ERC-20 implementation from OpenZeppelin Contracts **5.x**. Resolve and lock the exact OpenZeppelin version in the project used to compile the file; the Next.js app does not need Solidity dependencies to generate or download it.

OpenZeppelin ERC-20 defaults to 18 decimals. The constructor converts the configured whole-token supply into base units by multiplying by `10 ** 18`. Solidity 0.8 arithmetic is checked, and the generator caps the whole-token supply at 1,000,000,000,000.

## Generator validation

- Name: 1–40 ASCII letters, digits, spaces, underscores, or hyphens.
- Symbol: 2–8 uppercase letters.
- Supply: a positive integer string, at most 1,000,000,000,000 whole tokens.

Outer whitespace is trimmed. Leading supply zeros are normalized. Source-code fragments, quotes, decimal supplies, and scientific notation are rejected before generation. The exported contract name stays `OrbitToken`, independently of its display name.

Token Studio produces source for review. It has no deployment controls and does not describe the token as deployed or audited.

## Verification

The default export compiled with **Solidity 0.8.39** and **OpenZeppelin Contracts 5.6.1**, with no compiler errors or warnings. The automated token-studio tests also compile the generated source and check its public function list. The dependency lockfile records the installed versions. These checks compile source locally; they do not deploy a contract.

## References

- [OpenZeppelin ERC-20](https://docs.openzeppelin.com/contracts/5.x/erc20)
- [OpenZeppelin fixed supply](https://docs.openzeppelin.com/contracts/5.x/erc20-supply)
- [Solidity checked arithmetic](https://docs.soliditylang.org/en/v0.8.20/control-structures.html#checked-or-unchecked-arithmetic)
