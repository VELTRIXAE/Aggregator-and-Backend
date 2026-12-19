# VELTRIXAE Aggregator & Backend

[![Stellar Testnet](https://img.shields.io/badge/Stellar-Testnet-334155?logo=stellar&logoColor=white)](https://developers.stellar.org/docs/build/smart-contracts/overview)
[![Backend CI](https://github.com/VELTRIXAE/Aggregator-and-Backend/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/VELTRIXAE/Aggregator-and-Backend/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

**Quote, prepare, and verify Soroban swaps on Stellar Testnet.** VELTRIXAE is an open-source, non-custodial trading API. The backend verifies the deployed contracts, quotes against their pool reserves, and prepares unsigned transactions for a Stellar wallet to review, sign, and submit.

[Open the Testnet app](https://veltrixae.com/app/swap) · [Live API readiness](https://veltrixae.com/api/aggregator/readiness) · [View the wallet-free swap receipt](https://veltrixae.com/app/transactions/receipt?hash=58a8cf66a63408bf613cede75f6d32faa5121afc1eb1a62544ac6a683438df03) · [API reference](docs/API.md) · [Verify the evidence](docs/STELLAR_EVIDENCE.md)

## What VELTRIXAE adds to Stellar

- **Contract-checked quotes.** Exact-input and exact-output routing uses integer base units. The API checks the selected quote against the Soroban router at the same ledger before preparing a swap. [Routing code](api/src/routing.ts) · [Chain checks](api/src/chain.ts)
- **Wallet-verifiable swap preparation.** The API simulates a swap and returns unsigned XDR. The [TypeScript client verifier](packages/frontend-client/src/verify.ts) lets an integrator check the contract, route, amount limits, fee ceiling, and deadline before the wallet prompt. [Frontend integration](docs/FRONTEND_INTEGRATION.md)
- **Reproducible settlement evidence.** Developers can verify two deployed WASM hashes and seven Testnet transactions directly against Stellar RPC and Horizon using the [read-only checker](api/bench/verify-testnet-evidence.ts). The [portable receipt example](https://github.com/VELTRIXAE/frontend/blob/main/docs/RECEIPT_INTEGRATION.md) compares signed limits with actual settlement using only a transaction hash.

## Live Testnet evidence

The hosted app trades on one funded **XLM/VTXTEST** pool. The documented Freighter swap settled **0.9179391 VTXTEST** for **0.01 XLM** and charged **0.010815 XLM** in network fees at ledger **6,247,897**. Mainnet support is limited to a separate read-only diagnostics profile.

[Open the wallet-free receipt](https://veltrixae.com/app/transactions/receipt?hash=58a8cf66a63408bf613cede75f6d32faa5121afc1eb1a62544ac6a683438df03) · [Deployment manifest](config/testnet-live.json) · [Transaction evidence JSON](docs/evidence/verified-testnet-receipts-2026-12-14.json) · [Contract evidence](https://github.com/VELTRIXAE/Contract/blob/main/docs/TESTNET_EVIDENCE.md) · [Portable receipt guide](https://github.com/VELTRIXAE/frontend/blob/main/docs/RECEIPT_INTEGRATION.md)

Run the verifier from the repository root after installing dependencies. It uses public Testnet endpoints and needs no wallet or funded account.

```sh
npm run --silent verify:testnet-evidence
```

To repeat both swap directions, both swap modes, and liquidity deposit and withdrawal with a disposable Testnet wallet, see the [regression and fee benchmark](docs/TESTNET_BENCHMARK.md). The [cross-venue regression](docs/TESTNET_SWAP_REGRESSION.md) publishes Testnet receipts and expired-quote results for VELTRIXAE, the Stellar DEX and Aquarius.

## Run the API locally

Use Node.js **24 or newer** and npm.

```sh
git clone https://github.com/VELTRIXAE/Aggregator-and-Backend.git
cd Aggregator-and-Backend
bash scripts/setup.sh
npm run dev
```

From another terminal, check the local process and API schema.

```sh
curl -fsS http://127.0.0.1:3000/api/v1/health
curl -fsS http://127.0.0.1:3000/api/v1/openapi.json
```

The [default manifest](config/testnet.json) starts without an AMM or forwarder. To use the hosted Testnet contracts from your local API, stop the default process and run:

```sh
DEPLOYMENTS_FILE=config/testnet-live.json npm run dev
```

Check `GET /api/v1/readiness` for verified contract hashes, liquidity, and any blockers. See [.env.example](.env.example) for configuration and the [deployment guide](docs/DEPLOYMENT.md) for network profiles.

## API at a glance

Paths below are relative to the local `/api/v1` base. The [OpenAPI schema](docs/openapi.json) documents request and response shapes.

| Endpoint | Purpose |
| --- | --- |
| `GET /readiness` | Inspect network identity, verified contracts, liquidity, and swap preparation gates |
| `GET /tokens`, `GET /pools`, `GET /markets` | Read token metadata, pool reserves, and current markets |
| `POST /quotes` | Get a quote, selected route, slippage bounds, and expiry |
| `POST /swaps/prepare` | Simulate a fresh swap and return unsigned XDR for wallet approval |
| `GET /transactions/:hash` | Look up transaction status and ledger data |

## Repositories and contributing

- This repository contains the [Fastify API](api/), [TypeScript client](packages/frontend-client/), and [verification tools](api/bench/).
- The [Contract repository](https://github.com/VELTRIXAE/Contract) contains the Soroban AMM and swap forwarder.
- The [Frontend repository](https://github.com/VELTRIXAE/frontend) contains the trading web app, Freighter integration, and public receipt page.

Before opening a PR, run `npm run lint`, `npm run build`, and `npm test`. See the [contributing guide](CONTRIBUTING.md), [security policy](SECURITY.md), [architecture](docs/ARCHITECTURE.md), and [full documentation index](docs/README.md). This repository is licensed under the [MIT License](LICENSE).
