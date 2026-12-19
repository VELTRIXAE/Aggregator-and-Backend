# Cross-venue Testnet swap regression

On December 19, 2026, six newly signed swaps confirmed on Stellar Testnet. The same runner checked VELTRIXAE's route forwarder, the Stellar DEX's classic path payments, and Aquarius's Testnet router. It verified the signed swap method and limits, matched the submitted envelope against Stellar RPC and Horizon, and checked the sender's settled asset deltas independently of the quote. Each venue also passed an expired-quote check.

## Confirmed swaps

Fees are charged network fees in stroops (10,000,000 stroops = 1 XLM). Settled amounts exclude the network fee. These are individual Testnet measurements across different pairs and workloads.

| Venue | Mode | Settled | Signed guard | Fee (stroops) | Testnet receipt |
| --- | --- | --- | --- | ---: | --- |
| VELTRIXAE | Exact input | 0.05 XLM → 4.5634779 VTXTEST | Min 4.5406605 VTXTEST | 423,055 | [Ledger 6328590](https://stellar.expert/explorer/testnet/tx/06fee8cd0a9fdc7632bdc6a590d63d74c55eef97ca4f7ea360f1ba8296c6caac) |
| VELTRIXAE | Exact output | 0.0110207 XLM → 1 VTXTEST | Max 0.0110759 XLM | 15,543 | [Ledger 6328592](https://stellar.expert/explorer/testnet/tx/c7afa62d99d373fbbee1b2885041ed2ac13dfa1339bcc808766a5764fe484317) |
| Stellar DEX | Exact input | 0.1 XLM → 0.2220805 USDC | Min 0.2198596 USDC | 100 | [Ledger 6328589](https://stellar.expert/explorer/testnet/tx/5b8080c101ac007ba8a1d1976a7096c326caddee969ff32543d14064fb30c1cb) |
| Stellar DEX | Exact output | 0.0045029 XLM → 0.01 USDC | Max 0.004548 XLM | 100 | [Ledger 6328590](https://stellar.expert/explorer/testnet/tx/1272d9ccad11441bf575a30c508518fb7f4bf9c158ea6ef2e6f604e2dd4dcf01) |
| Aquarius | Exact input | 0.1 XLM → 289.6147822 AQUA | Min 286.7186343 AQUA | 84,115 | [Ledger 6328589](https://stellar.expert/explorer/testnet/tx/b2a96d1f7fb17962eb9dcfdd430cfca9d81ede83b9c143bd5260482965413197) |
| Aquarius | Exact output | 0.0000333 XLM → 0.1 AQUA | Max 0.0000337 XLM | 883,155 | [Ledger 6328590](https://stellar.expert/explorer/testnet/tx/61d0a129f72133a5b30a52d79dbb068aba58fb4743b009a0d293d1f149cb5a65) |

The [JSON report](evidence/testnet-swap-regression-2026-12-19.json) includes the contract IDs, asset issuers, trustline transactions, envelope fee bids, measured confirmation times and quote-expiry assertions. Aquarius exact-output settlement uses net XLM effects so a refund reduces the measured spend.

## Expired quotes

For each venue, the runner took a quote from the live Testnet path and evaluated the shared freshness gate with the clock set exactly to its expiry timestamp. All three checks recorded zero calls to the envelope builder, signer or submitter inside the gate. The VELTRIXAE path receives a prepared envelope from the Testnet API before the gate. VELTRIXAE's expiry comes from the API. The Stellar DEX and Aquarius adapters apply a 45-second client quote lifetime. These three cases have no hash because the runner prevents broadcast.

## Reproduce

Use Node.js 24 and the locked dependencies.

```sh
npm ci --ignore-scripts
npm run regression:swaps
npm run --silent regression:swaps -- --execute-testnet > testnet-swap-results.json
```

The first regression command prints the offline plan. The second signs and submits Testnet transactions with three new Friendbot-funded accounts. It runs the VELTRIXAE API in process against the pinned Testnet deployment and checks the AMM and forwarder hashes before funding. It uses the public Horizon path endpoints for the Stellar DEX and the [Aquarius SDK's Testnet profile](https://github.com/AquariusDeFi/aquarius-sdk) for Aquarius. Horizon and RPC must report the Testnet passphrase. The runner caps swap input and each transaction fee at 1 test XLM. If submission or confirmation fails, check the reported hash before trying again.

CI type-checks the runner and exercises the plan, freshness boundaries and amount checks without a funded wallet. The live run requires Testnet liquidity, Friendbot and the public network services.
