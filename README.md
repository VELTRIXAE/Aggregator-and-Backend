# VELTRIXAE Aggregator and Backend

[![CI](https://github.com/VELTRIXAE/Aggregator-and-Backend/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/VELTRIXAE/Aggregator-and-Backend/actions/workflows/ci.yml) [![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

[VELTRIXAE](https://veltrixae.com) provides a Testnet trading API for Stellar. The service verifies network identity, reads token and transaction data, and reports trading readiness. It contains bounded constant-product route search and an unsigned swap preparation flow for a compatible, verified deployment.

The checked-in manifest has no AMM or route forwarder configured. Quotes, pools, markets and swap preparation report that deployment is unavailable. The API never holds keys, signs transactions or submits transactions.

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
