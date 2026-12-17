# Orbit

An interactive 3D React and Next.js Web3 workspace with MetaMask connection, native and ERC-20 balance reads, Sepolia test transfers, and a Solidity token studio.

## Features

- Responsive dark dashboard with a clearly labelled sample portfolio.
- MetaMask discovery through EIP-6963 and the injected provider fallback.
- Connection requested only after the user clicks the connect action.
- Native balance reads from the wallet's current network.
- ERC-20 contract lookup for name, symbol, decimals, and account balance.
- Explicit refresh updates native and imported token balances.
- Wallet/account/network events invalidate pending views and stale reads.
- Public address copy and receive QR code.
- Sepolia-only ETH transfer form with review and separate MetaMask approval.
- Local submitted transaction history, scoped to sending account and network.
- Asset search, balance privacy preference, and CSV export.
- ERC-20 Token Studio: name, symbol, fixed supply, source preview, Solidity download.
- Interactive Three.js coin scene with drag and keyboard rotation, pause/reset, and three color themes.
- Live 3D token preview that reflects your custom symbol.
- Reduced-motion support, offscreen animation pausing, and an interactive CSS 3D fallback when WebGL2 is unavailable.

The default dashboard is a demonstration. Fiat amounts, historical graphs, token prices, allocation, and sample activity are illustrative. Connecting MetaMask replaces those holdings with real balance reads. The app does not fetch live prices or historical portfolio data.

## Stack

- Next.js 16.5.1 with App Router and static export
- React 19.3.1 and TypeScript
- Three.js 0.187 for procedural WebGL scenes
- viem, Lucide React, and qrcode
- Solidity and OpenZeppelin ERC-20
- Node's built-in test runner, tsx, and solc

The lockfile records exact installed dependency versions.

## Run locally

Use Node.js 22 or 24 and npm.

    npm ci
    npm run dev

Open the printed terminal URL, normally http://localhost:3000.

No API key, environment file, database, or wallet secret is required.

For a production export:

    npm run build
    npm run preview

The out directory contains the static app. The preview command serves it on port 3000. Deploy the contents of out to a static host that supports directory indexes.

## Wallet use

1. Open the site in a browser with MetaMask installed, or in the MetaMask mobile browser.
2. Click Connect wallet, then Continue with MetaMask.
3. Approve the connection in the wallet.
4. Read your native balance, add ERC-20 contract addresses, or share your receive address.
5. For a test transfer, select Ethereum Sepolia, enter a recipient and amount, review, and approve separately in MetaMask.

This version uses the extension/in-app provider directly. Mobile-to-desktop QR relay connection is not included.

The dashboard reads the wallet's selected EVM network. Sending is restricted to Ethereum Sepolia (chain ID 11155111). MetaMask displays network fees before approval. A submitted hash is not proof of confirmation: check the linked Sepolia explorer for the result.

Disconnecting ends the local application session. Site permissions can be revoked in MetaMask.

## Token Studio

Configure a token name, uppercase symbol, and whole-token supply. The export:

- Uses the OpenZeppelin ERC-20 implementation.
- Uses 18 decimals.
- Mints the fixed supply to the deploying account in the constructor.
- Has no public mint method, ownership privilege, or blacklist.
- Is source code only: the app does not deploy it or assign a price.

Names are limited to safe ASCII letters, digits, spaces, underscores, and hyphens. Symbols contain 2–8 uppercase letters. Supply is an integer from 1 through 1,000,000,000,000.

See contracts/README.md for details. Generated source is compiled in the automated tests with the installed Solidity compiler and OpenZeppelin dependencies.

## Local storage

The app stores the balance privacy preference and public metadata for submitted transfers: hash, account, recipient, amount, network, and timestamp.

It does not store private keys, recovery phrases, or wallet authorization tokens. Wallet connection state is not persisted. Local history is not a full blockchain index and does not sync between browsers.

## Validation

    npm run typecheck
    npm test
    npm run build

The 27 automated tests cover exact decimal-to-wei amounts, invalid input, mainnet transfer prevention, account/network/disconnect races, wallet rejection, provider discovery, ERC-20 decimals and read errors, token source interpolation, supply bounds, fixed supply, and actual Solidity compilation.

Desktop and 320px/390px responsive layouts were inspected in a browser. Asset search, mobile navigation, contract validation/download initiation, and the missing-wallet state were exercised. The interactive CSS 3D scene was checked for drag/keyboard rotation, pause/reset, color changes, and live token symbols. The preview browser does not expose WebGL2, so primary GPU rendering could not be visually checked in that environment; the fallback was verified on desktop and mobile layouts.

Wallet RPC calls were tested with deterministic provider doubles. No personal wallet was connected and no blockchain transaction was submitted during development.

## Source layout

- src/app: Next.js layout, page, styling, favicon
- src/components/orbit-app.tsx: app views, modals, and interactions
- src/components/orbit-scene.tsx: procedural WebGL scene and interactive CSS 3D fallback
- src/hooks/use-wallet.ts: MetaMask session and events
- src/lib/wallet.ts: RPC helpers, token reads, transfer validation
- src/lib/token-studio.ts: token validation and source generator
- tests: wallet tests
- contracts: starter token and documentation
- public: original decorative SVG assets
- scripts/dev.mjs: development CLI flag adapter

## Resources

- https://docs.metamask.io/wallet/
- https://viem.sh/
- https://docs.openzeppelin.com/contracts/5.x/erc20
- https://ethereum.org/en/developers/docs/networks/#sepolia

Fonts use the Google Fonts CSS service with a system-font fallback. The 3D geometry and textures are generated locally; no external model service is required. Original SVG visuals are also included.
