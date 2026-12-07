# Project status

On December 7, 2026 the Testnet rehearsal restored the Factory, Router and Pair WASM, funded one XLM/VTXTEST pool, and verified a separate immutable aggregator. The backend prepared an unsigned transaction. A dedicated local Testnet wallet simulated it again, signed it, and submitted it directly to Stellar RPC. Horizon confirmed success at ledger 6,130,885. [Public transaction](https://stellar.expert/explorer/testnet/tx/9ff8faa787f524f3a1b66f7c362be1f52d7d5acac0d02512897a268c0e418989)

## Deployment evidence

The [Testnet manifest](../config/testnet.json) pins the original Factory, Router and Pair hashes, the new aggregator hash, and exact asset identities. The [rehearsal record](evidence/testnet-wallet-swap-2026-12-07.json) includes restoration, pool creation and seeding, contract deployment, and the wallet's before and after balances. The [aggregator source](https://github.com/VELTRIXAE/Contract/tree/5a2f492ac4c14334d421a09c45d72622d2444b0f/contracts/testnet-aggregator) forwards a single route to the immutable Router and uses no upstream multi-adapter code.

The receipt verifies the backend and local wallet flow. The hosted browser wallet flow still requires a separate acceptance test. Recheck the active deployment with `npm run verify:deployment`. [Historical AMM provenance](internal/DEPLOYMENT_RECONCILIATION.md#reproduce-the-deployed-build)

## Operational checks

| Signal | Check | Response |
| --- | --- | --- |
| API process availability | `GET /api/v1/health` | Check application logs and hosting health. |
| Network, contract identity or liquidity | `GET /api/v1/readiness` and `npm run verify:deployment` | Investigate verification failures before enabling execution. |
| Archived state or expiring entries | `npm run plan:simulate` | Review restoration or TTL extension separately. |
| Quote consistency and RPC failures | `npm run evidence:testnet` and API error logs | Investigate timeouts, quote mismatches and discovery limits. |
| Dependency advisories | [GitHub Actions](https://github.com/VELTRIXAE/Aggregator-and-Backend/actions) | Triage new findings and review compatible updates. |

These commands can be run manually. Continuous chain monitoring and alert routing are planned.

## Release gates

Mainnet remains disabled. A future release requires upstream license clarification, independent contract security review, approved legal scope and signer governance, reproducible artifacts, and evidence from a Testnet rehearsal covering deployment, funded liquidity, wallet signing, finality and recovery. The API prepares unsigned transactions. Signing and submission stay outside the API. [License inventory](internal/LICENSE_REVIEW.md) · [Deployment](DEPLOYMENT.md) · [Threat model](THREAT_MODEL.md)
