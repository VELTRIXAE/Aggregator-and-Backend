# Testing

Run `npm run lint`, `npm run build` and `npm test` locally. The tests use synthetic pools and RPC fixtures to check routing, input validation and deployment gates. Run `npm run benchmark:routing` for the synthetic route search benchmark.

`RUN_TESTNET_TESTS=1 npm run test:rpc` checks live RPC network identity, ledger and readiness without signing or sending transactions.
