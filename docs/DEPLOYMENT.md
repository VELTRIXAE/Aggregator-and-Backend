# Deployment

Build from the repository root using `api/Dockerfile` or run `npm ci --ignore-scripts`, `npm run build` and `npm start` with Node.js 24 or newer.

Set the exact frontend origin in `CORS_ORIGINS` if direct cross-origin API requests are needed. Keep `TRUSTED_PROXIES` empty unless there is a known proxy to trust. Use `GET /api/v1/health` for process liveness and `GET /api/v1/readiness` for deployment status. [Testnet setup](TESTNET_SETUP.md) covers the manifest and network checks.
