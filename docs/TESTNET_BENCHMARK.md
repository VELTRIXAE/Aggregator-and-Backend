# Testnet regression and fee benchmark

The benchmark exercises the hosted VELTRIXAE Testnet API and the deployed XLM/VTXTEST pool. It verifies the AMM and aggregator IDs and WASM hashes against the live manifest before funding an account. The four swap scenarios use the public quote and prepare endpoints. The deposit and withdrawal invoke the same verified pool directly.

## Run

```sh
npm ci --ignore-scripts
npm run benchmark:testnet
npm run --silent benchmark:testnet -- --execute-testnet > benchmark-result.json
```

The first benchmark command prints the test plan without network calls. The explicit execution flag creates one disposable wallet, funds it through Stellar Friendbot, and establishes a VTXTEST trustline before the measured transactions. The signing key exists only in memory. Each transaction is signed for Stellar Testnet, and the script checks that Soroban RPC returns the same signed envelope at finality. Run it against the funded Testnet pool only.

To recheck these historical receipts against Horizon without signing or submitting transactions, run the [read-only evidence checker](STELLAR_EVIDENCE.md#reproduce-the-seven-ledger-checks).

## Scenarios and measurements

- Swap XLM for VTXTEST and VTXTEST for XLM using both exact input and exact output. Verify the requested amount and quoted slippage bound for each swap.
- Deposit a small amount of both assets, verify the amount of shares minted, withdraw those shares, and verify the account's pool share balance returns to zero.
- Record the estimated maximum fee from the assembled transaction, its estimated resource fee, and the fee charged by the ledger. Cross-check the charged fee against Horizon. Fees are in stroops (10,000,000 stroops per XLM). Confirmation time runs from RPC submission to the first observation of ledger success. The Friendbot and trustline setup transactions are excluded from fee comparisons.

The report contains one observation per scenario. Fee estimates and confirmation time can vary across ledgers. PR CI type-checks the benchmark and runs its transaction-free plan. The live command fails on a mismatched amount, fee, hash, or transaction status and emits the results it collected. If submission or finality is ambiguous, check the reported transaction hash before running another benchmark.

[Stellar fee documentation](https://developers.stellar.org/docs/learn/fundamentals/fees-resource-limits-metering)

## December 12, 2026 run

All six transactions confirmed on Stellar Testnet. The final share balance was zero. See the [machine-readable report](evidence/testnet-fee-benchmark-2026-12-12.json) for full amounts, base-unit shares, fees and timings.

| Scenario | Executed amounts | Estimated max fee (XLM) | Charged fee (XLM) | Confirmed |
| --- | --- | ---: | ---: | --- |
| XLM → VTXTEST exact input | 0.05 XLM in, 4.6317206 VTXTEST out | 0.0020523 | 0.0015542 | [Ledger 6,207,581](https://stellar.expert/explorer/testnet/tx/e09930f62057616d4d419932b1bbfffa2d2e29c14a73a5e1c323cf5a5760dd25) |
| VTXTEST → XLM exact output | 0.9283396 VTXTEST in, 0.01 XLM out | 0.0020526 | 0.0015545 | [Ledger 6,207,582](https://stellar.expert/explorer/testnet/tx/13d5624facdd31ac53225491589e3f5615a11c5a3bfe491d056fc80f6199a05b) |
| XLM → VTXTEST exact output | 0.0108378 XLM in, 1 VTXTEST out | 0.0020524 | 0.0015543 | [Ledger 6,207,583](https://stellar.expert/explorer/testnet/tx/19acb3b8bb7956aa35d58eb9940e26e43d2f191abb57b8212e630473c84e20bf) |
| VTXTEST → XLM exact input | 0.5 VTXTEST in, 0.0053891 XLM out | 0.0020525 | 0.0015544 | [Ledger 6,207,584](https://stellar.expert/explorer/testnet/tx/7030259cdc0461aceb707a6ba349d8ef9d7f2eb85d18ee91bee3cad899d22071) |
| Deposit liquidity | 0.01 XLM in, 0.9254724 VTXTEST in | 0.0064755 | 0.0053981 | [Ledger 6,207,585](https://stellar.expert/explorer/testnet/tx/2dffa9a11dce99f2b20d52b60b7edf0128160aa52ad4e2132729071afdeb87fe) |
| Withdraw liquidity | 0.0099999 XLM out, 0.9254723 VTXTEST out | 0.0019549 | 0.0014568 | [Ledger 6,207,586](https://stellar.expert/explorer/testnet/tx/ee9a50f0f95f98af73a87f950ee4dbf8b4e546c476390219df3e7e2db602a473) |

Total charged fee for the six transactions was **0.0130723 XLM**, excluding setup.
