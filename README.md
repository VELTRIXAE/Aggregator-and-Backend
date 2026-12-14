# VELTRIXAE Aggregator and Backend

[![CI](https://github.com/VELTRIXAE/Aggregator-and-Backend/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/VELTRIXAE/Aggregator-and-Backend/actions/workflows/ci.yml) [![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

[VELTRIXAE](https://veltrixae.com) provides a Testnet trading API for Stellar. The service verifies network identity, reads token and transaction data, and reports trading readiness. It contains bounded constant-product route search and an unsigned swap preparation flow for a compatible, verified deployment.

The default local manifest starts without an AMM or forwarder. The hosted Testnet instance uses the [verified deployment manifest](config/testnet-live.json). The API prepares unsigned envelopes for wallet signing.

[What VELTRIXAE adds to Stellar](docs/STELLAR_EVIDENCE.md) links the contract, backend, and frontend contributions and shows how to verify seven real Testnet receipts and both deployed WASM hashes.

## Development

With Node.js 24 or newer, run:

```sh
bash scripts/setup.sh
npm run lint
npm run build
npm test
npm run dev
```

The API defaults to `http://127.0.0.1:3000`. See the [documentation index](docs/README.md), [OpenAPI schema](docs/openapi.json), and [contributing guide](CONTRIBUTING.md).
