# Deployment

Build from the repository root using `api/Dockerfile` or run `npm ci --ignore-scripts`, `npm run build` and `npm start` with Node.js 24 or newer.

Set the exact frontend origin in `CORS_ORIGINS` if direct cross-origin API requests are needed. Keep `TRUSTED_PROXIES` empty unless there is a known proxy to trust. Use `GET /api/v1/health` for process liveness and `GET /api/v1/readiness` for deployment status. [Testnet setup](TESTNET_SETUP.md) covers the manifest and network checks.

## Separate read-only Mainnet profile

The default `STELLAR_NETWORK=testnet` runs the current discovery, quote, and unsigned swap preparation service. It uses `RPC_URL` and a Testnet `DEPLOYMENTS_FILE`. Keep that profile for the hosted Testnet deployment.

For a separate process or environment, use `STELLAR_NETWORK=mainnet` and `MAINNET_RPC_URL=<Mainnet HTTPS RPC>`. Omit `RPC_URL` and `DEPLOYMENTS_FILE` from that environment. Mainnet does not instantiate a trading chain or load a contract registry. It exposes health, readiness, and network diagnostics. Before returning a ledger, the diagnostics verify the RPC's Stellar Mainnet passphrase. Requests that supply a Testnet RPC under an unrecognized hostname still fail with `WRONG_NETWORK`.

For example, run an isolated instance on port 3101 with `STELLAR_NETWORK=mainnet MAINNET_RPC_URL=https://mainnet.sorobanrpc.com PORT=3101 npm start` after building. The default repository `.env.example` is for Testnet and must stay out of the Mainnet environment. The production Testnet process needs no configuration changes.
