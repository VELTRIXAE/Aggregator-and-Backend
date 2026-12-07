# VELTRIXAE Aggregator

[![CI](https://github.com/VELTRIXAE/Aggregator-and-Backend/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/VELTRIXAE/Aggregator-and-Backend/actions/workflows/ci.yml)
[![License: MIT (original project code)](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

VELTRIXAE provides a quote and routing API for Stellar Testnet.

## What VELTRIXAE adds

- The TypeScript [quote and routing service](api/src/routing.ts) finds candidate paths and calculates indicative exact-input and exact-output quotes using the Soroswap-compatible pricing model.
- [Bounded pool discovery and deployment checks](api/src/chain.ts) verify the Testnet network, contract hashes and pool state before the API uses them.
- The [readiness endpoint](api/src/app.ts) reports deployment, liquidity and swap preparation status. The repo also provides an [OpenAPI document](docs/openapi.json) and [API regression tests](api/test/).

[Soroswap Aggregator and its adapters](upstream/) are pinned upstream Rust code. The root MIT license covers original VELTRIXAE work. Upstream notices and license declarations are preserved, and the upstream licensing questions are still open. See [original contributions](docs/ORIGINAL_CONTRIBUTIONS.md), [upstream attribution](docs/UPSTREAM_ATTRIBUTION.md) and [NOTICE](NOTICE).

## Develop

Open the repo in Codespaces or install Node.js 22 and Rustup locally, then run the setup script. For the API alone, initialize the pinned submodule and run `npm ci --ignore-scripts`.

```sh
bash scripts/setup.sh
cp .env.example .env
npm run lint
npm run build
npm test
npm run dev
```

The default API is at `http://localhost:3000/api/v1`. Use `/health` for process health and `/readiness` for chain and execution status.

## Status

The verified Testnet Factory and Router are recorded in the active manifest. The latest documented check found zero pools and no executable swaps. The separate aggregator is undeployed, and a funded VELTRIXAE pool and wallet-signed swap still need verifiable receipts. The project supports Testnet only.

See [project status](docs/STATUS.md) for evidence and limits, the [public docs index](docs/README.md) for integration guides, and [CONTRIBUTING.md](CONTRIBUTING.md) for development and review.
