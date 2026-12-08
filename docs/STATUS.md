# Status

The default deployment runs on Stellar Testnet in read-only mode. Network status, configured token metadata and transaction lookup remain available through Testnet RPC. Markets, pool snapshots, quotes and unsigned swap preparation require a verified replacement AMM and route forwarder.

The replacement [Testnet deployment](evidence/replacement-amm-testnet.json) has one funded XLM/VTXTEST pool. Point `DEPLOYMENTS_FILE` at [the replacement manifest](../config/testnet-replacement.json) for staging and verify it with `npm run verify:deployment`. The default remains read-only until cutover.

The live Testnet service selects [the rebuilt AMM manifest](../config/testnet-live.json) through `DEPLOYMENTS_FILE=config/testnet-live.json`. [Deployment evidence](evidence/rebuilt-amm-testnet.json) records the on-chain artifact and the local-preview Freighter swap.

Mainnet is disabled.
