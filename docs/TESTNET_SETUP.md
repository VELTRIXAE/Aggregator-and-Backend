# Testnet setup

Run `bash scripts/setup.sh` and `npm run dev`. The default configuration lists native XLM metadata and leaves the AMM and route forwarder unset. Use `GET /api/v1/network/status` to check RPC status and `GET /api/v1/readiness` to check deployment gates.

A separately reviewed replacement AMM can be configured with a Testnet deployment manifest. The manifest schema is defined in [api/src/domain.ts](../api/src/domain.ts). Verify the network, on-chain linkage and WASM hashes using `npm run verify:deployment`.
