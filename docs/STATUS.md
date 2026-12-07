# Status

The default deployment runs on Stellar Testnet in read-only mode. Network status, configured token metadata and transaction lookup remain available through Testnet RPC. Markets, pool snapshots, quotes and unsigned swap preparation require a verified replacement AMM and route forwarder.

The replacement [Testnet deployment](evidence/replacement-amm-testnet.json) has one funded XLM/VTXTEST pool. Point `DEPLOYMENTS_FILE` at [the replacement manifest](../config/testnet-replacement.json) for staging and verify it with `npm run verify:deployment`. The default remains read-only until cutover.

Mainnet is disabled.
