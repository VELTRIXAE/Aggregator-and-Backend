# VELTRIXAE TypeScript client

Ask the VELTRIXAE API for a Stellar Testnet swap, then check the unsigned transaction on your side before the wallet shows it.

The API is outside the wallet's trust boundary. `verifyPreparedSwap` compares the transaction with what the person asked for and refuses it if the contract, route, amounts, fee, deadline or authorization differ.

## Try the check offline

From the repository root:

```sh
npm ci --ignore-scripts
npm run build
node packages/frontend-client/examples/verify-prepared-swap.mjs
```

The [example](examples/verify-prepared-swap.mjs) uses made-up addresses. It needs no network, wallet or keys, and prints one accepted and one rejected transaction.

## Use it in a swap flow

The package is not published to npm. Use it from this workspace, where it is named `@veltrixae/frontend-client`.

```ts
import {verifyPreparedSwap} from '@veltrixae/frontend-client/verify';

verifyPreparedSwap(prepared.transactionXdr, {
  publicKey,          // the connected wallet
  aggregator,         // from your own configuration, never from the API response
  tokenIn,
  tokenOut,
  kind: 'exactIn',
  amount,             // base units, as the person entered it
  limit,              // the minimum output the person accepted
  latestDeadline,     // Unix seconds
  maxFeeStroops,
});
// It throws PreparedSwapRejected on any difference. Ask the wallet to sign only after it returns.
```

`PreparedSwapRejected.code` names the reason, for example `WEAK_LIMIT`, `WRONG_CONTRACT` or `FEE_TOO_HIGH`. All codes are in [verify.ts](src/verify.ts).

## Limits

- Testnet only. Pass the Testnet passphrase to the wallet as well, because a transaction envelope does not name its network.
- Authorization sub-invocations are not inspected.
- The check supports the wallet prompt. It does not replace the person's review.
