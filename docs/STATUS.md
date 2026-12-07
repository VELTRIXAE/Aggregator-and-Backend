# Project status

VELTRIXAE is a Testnet project. The latest public readiness check found the verified Factory and Router, zero pools and no executable swaps. The separate aggregator remains undeployed. Recheck live conditions with `npm run verify:deployment` or `GET /api/v1/readiness`. [Live readiness](https://veltrixae.vercel.app/api/aggregator/readiness)

## Deployment evidence

The checked-in [manifest](../config/testnet.json) references a legacy AMM built from `133b18d00505108c26382cb44045abab48b51882`. The November 21 read-only report matched Factory, Router and uploaded Pair WASM hashes and confirmed the Router points to the Factory. Horizon returned seven matching successful historical receipts. The reported Pair code TTL was zero and there was no Pair instance to verify. Check code availability before attempting a pool creation. [RPC verification](evidence/testnet-verification-2026-11-21.json) · [Horizon checks](evidence/horizon-receipts-2026-11-21.json) · [Source and build provenance](internal/DEPLOYMENT_RECONCILIATION.md#reproduce-the-deployed-build)

The historical receipts cover deployment and initialization. A funded pool and wallet-signed swap require separate public evidence, including a Pair ID, on-chain reserves and a confirmed transaction hash. The [Testnet setup guide](TESTNET_SETUP.md) describes the read-only checks.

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
