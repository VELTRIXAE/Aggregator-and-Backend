# Changelog

## Unreleased

- Add `GET /analytics` with 24-hour, 7-day and 30-day market history from Horizon trades and pool transfer events.
- Add `GET /positions/:publicKey` with pool shares and redeemable amounts.
- Keep tokens, pools, markets and quotes available while Testnet contracts are archived, and report them as `archivedContracts`.
- Remove the retired AMM integration, upstream build inputs and old deployment configuration.
- Preserve Testnet RPC reads and disable trading until a replacement is configured.
- Raise `axios` to 1.23.0 to resolve GHSA-6746-99mh-37fc and GHSA-26pv-57r2-4g6r.
- Expand the contributing guide, add a contributor task template and run the dependency audit on Node.js 24.
