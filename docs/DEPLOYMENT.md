# Deployment

Build from the repository root using `api/Dockerfile` or run `npm ci --ignore-scripts`, `npm run build` and `npm start` with Node.js 24 or newer.

Set the exact frontend origin in `CORS_ORIGINS` if direct cross-origin API requests are needed. Keep `TRUSTED_PROXIES` empty unless there is a known proxy to trust. Use `GET /api/v1/health` for process liveness and `GET /api/v1/readiness` for deployment status. [Testnet setup](TESTNET_SETUP.md) covers the manifest and network checks.

## Render Testnet service

[Deploy the Testnet API on Render](https://render.com/deploy?repo=https%3A%2F%2Fgithub.com%2FVELTRIXAE%2FAggregator-and-Backend) using the repository's [Blueprint](../render.yaml). It builds the existing Docker image from the repository root, loads the pinned Testnet deployment, and uses the health endpoint on port 3000. Review the instance plan before creating the service. Free instances can take about a minute to start after idling.

When Render shows the service as live, check `/api/v1/readiness` on its HTTPS origin for `network: "testnet"`, verified contract hashes, and `swapPreparationAvailable: true`. Set `VELTRIXAE_HOSTED_TESTNET_API_URL` in the Vercel frontend project to that verified origin and redeploy the frontend. Check `https://veltrixae.com/api/aggregator/readiness` and request a Testnet quote through the frontend.

## Separate read-only Mainnet profile

The default `STELLAR_NETWORK=testnet` runs the current discovery, quote, and unsigned swap preparation service. It uses `RPC_URL` and a Testnet `DEPLOYMENTS_FILE`. Keep that profile for the hosted Testnet deployment.

For a separate process or environment, use `STELLAR_NETWORK=mainnet` and `MAINNET_RPC_URL=<Mainnet HTTPS RPC>`. Omit `RPC_URL` and `DEPLOYMENTS_FILE` from that environment. Mainnet does not instantiate a trading chain or load a contract registry. It exposes health, readiness, and network diagnostics. Before returning a ledger, the diagnostics verify the RPC's Stellar Mainnet passphrase. Requests that supply a Testnet RPC under an unrecognized hostname still fail with `WRONG_NETWORK`.

For example, run an isolated instance on port 3101 with `STELLAR_NETWORK=mainnet MAINNET_RPC_URL=https://mainnet.sorobanrpc.com PORT=3101 npm start` after building. The default repository `.env.example` is for Testnet and must stay out of the Mainnet environment. The production Testnet process needs no configuration changes.
