# Status

## Live Stellar Testnet

[veltrixae.com](https://veltrixae.com/app/swap) uses the rebuilt XLM/VTXTEST AMM. The live backend selects [the Testnet manifest](../config/testnet-live.json) through `DEPLOYMENTS_FILE=config/testnet-live.json`. Mainnet is disabled.

| Contract | Testnet contract ID | Verified WASM SHA-256 | Deployment |
| --- | --- | --- | --- |
| AMM | `CBAKANSOPQHCL6DGRM2CAFK4GCHXZOSHQGHKRWR3KWBQTNGGGCXR3HQ7` | `d742c60301948f374938e50376c5ade7727b3c82b09a19b0fa38c4f98a98d0b4` | [Ledger 6,137,273](https://stellar.expert/explorer/testnet/tx/335e1af0b9456e3d6db81ca299adb1c492143b5bcb5bdf8edbdfa164a107ef28) |
| Aggregator | `CBSQNTJMVJYWJJCIVELYWLLKO7KRR2JNJEVUZ2GIRB6O2HJRGOUYH4KW` | `a78abdf07ae12a9a91c7bbd23fd62eef6d5db8061bcb99669bcf965d26f3f1df` | [Ledger 6,137,274](https://stellar.expert/explorer/testnet/tx/02be5207566d4e3f091a8ccaa1beabff03d0e642725e6a44e1ae649eac783676) |

The AMM was rebuilt from Contract commit `d1604bb19a00123d3d6a8f0f72e9932b5e35d78e` and its deployed WASM matched the build. The pool was seeded with 10 XLM and 1,000 VTXTEST. [Contract PR #32](https://github.com/VELTRIXAE/Contract/pull/32) · [Pool funding transaction](https://stellar.expert/explorer/testnet/tx/e2b834679d391caec3603b3117f9dfef4c41348688c9193a3ae2a0d3a2b8b03a)

## Confirmed Freighter swap

On December 8, 2026, a Freighter-signed swap submitted from veltrixae.com exchanged **0.1 XLM for 9.6783046 VTXTEST** on ledger **6,137,412**. The network fee was **0.0015542 XLM**. Stellar RPC and Horizon confirmed success, and the confirmed transaction matched the envelope signed by Freighter. [Swap receipt](https://stellar.expert/explorer/testnet/tx/ac700bc131927a778d2ba83a5138d494950dfbcf78324dcdbfe604bfba7d89ef) · [Machine-readable evidence](evidence/rebuilt-amm-testnet.json)

## Local setup

The default local configuration is read-only. Use `DEPLOYMENTS_FILE=config/testnet-live.json` and run `npm run verify:deployment` to verify the rebuilt contracts. The [earlier staging manifest](../config/testnet-replacement.json) and its [deployment evidence](evidence/replacement-amm-testnet.json) remain available for reference.
