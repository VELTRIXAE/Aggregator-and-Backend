# What VELTRIXAE adds to Stellar

VELTRIXAE gives Stellar app developers a public reference flow for checking a Soroban trade from preparation through settlement. A developer can verify which contracts executed, compare signed fee limits against what the ledger charged, and reproduce the checks without a wallet, an API key, or a new transaction.

| Layer | Contribution and evidence |
| --- | --- |
| [Contract](https://github.com/VELTRIXAE/Contract) | A single-pair Soroban AMM and wallet-authorized forwarder. The Testnet deployment evidence records the [source revision, deployment transactions, and pool funding](evidence/rebuilt-amm-testnet.json). The [live manifest](../config/testnet-live.json) pins the AMM and forwarder addresses and SHA-256 hashes. |
| [Backend](../README.md) | Reads the network and deployed bytecode, checks quote parity against the contract, and prepares unsigned swap envelopes. The [regression runner](TESTNET_BENCHMARK.md) exercised both directions and both swap modes, plus deposit and withdrawal. It measured **0.0130723 XLM** in ledger fees across the six operations, excluding setup. |
| [Frontend](https://github.com/VELTRIXAE/frontend) | Shows the wallet's signed limits alongside the indexer's settled output and fee. The [wallet-free receipt](https://veltrixae.com/app/transactions/receipt?hash=58a8cf66a63408bf613cede75f6d32faa5121afc1eb1a62544ac6a683438df03) records **0.01 XLM in**, **0.9133494 VTXTEST minimum**, **0.9179391 VTXTEST settled**, and a **0.010815 XLM** ledger fee. [Portable receipt example](https://github.com/VELTRIXAE/frontend/pull/102). |

## Reproduce the seven ledger checks

From the backend checkout with Node.js 24 or newer:

```sh
npm ci --ignore-scripts
npm run --silent verify:testnet-evidence
```

The checker confirms the RPC network passphrase and hashes the two deployed WASM artifacts against the manifest. For each receipt it checks the Testnet envelope hash, successful ledger inclusion, invoked contract and function, fee ceiling, actual fee, and the two recorded asset movements in Horizon. It exits nonzero if a check fails. The [December 14 verification output](evidence/verified-testnet-receipts-2026-12-14.json) contains all seven transaction hashes, ledger numbers, fees, and transfers.

The six-case benchmark additionally measured AMM share minting and burning and verified a zero ending share balance during execution. The wallet-free checker rechecks public asset movements and fees. The benchmark's local timing and intermediate share balances are observations from that run. Historical receipts depend on Horizon retention and contract code depends on the current Testnet ledger. The recorded deployment source revision refers to the deployed build. Current CI builds produce their own source and artifact manifests.

## Reproduce quote and contract parity offline

The [Soroban contract regression](https://github.com/VELTRIXAE/Contract/pull/37) and [backend routing test](../api/test/routing.test.ts) use the same reverse-swap test vector. With reserves of 10,000 A and 20,000 B, exactly 1,000 A requires 2,230 B. An input of 2,229 B produces 999 A. The backend verifies the quote and the contract test verifies settlement and rejection at the input boundary.

## Reproduce the routing measurement offline

Run `npm run benchmark:routing`. In the included synthetic 1,000-pool graph, route search visits **4** candidate pools after a **1,000-pool** adjacency-index build. The equivalent flat traversal visits **2,000** pool entries for that workload. This is a count of work over a fixture, with no live latency or price comparison. The hosted deployment has one funded XLM/VTXTEST pool.

## Verify from another Stellar project

Run the receipt example and evidence checker from a separate Stellar project. Record the checkout commit, Node version, the two contract digests, and the Freighter receipt's fee and settled amount. Link the public reproduction or a contributed fix so another reviewer can repeat it. The currently published evidence establishes the Testnet implementation and its measured results. Independent adoption and external contributor validation remain to be demonstrated.
