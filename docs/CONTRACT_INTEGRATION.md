# Contract integration

The [Contract repository](https://github.com/VELTRIXAE/Contract) contains the Testnet route forwarder. A future AMM deployment must supply compatible factory, pair and router interfaces. The API verifies deployed bytecode against configured hashes, the router's factory, the forwarder's configured router, the pair registry and pool identity before relying on reserves.

The default [Testnet manifest](../config/testnet.json) sets `amm` and `veltrixae` to null. Any replacement deployment requires independent review and a separate verified manifest before trading can be enabled.
