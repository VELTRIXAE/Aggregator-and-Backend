# Contributing

Open the repository in GitHub Codespaces to use the checked-in dev container. For local setup, install Node 22 and Rustup, then run `bash scripts/setup.sh` from the repository root. It initializes the pinned upstream and available nested protocol submodules, installs the locked npm dependencies and provisions the contract test tools. Stellar CLI 22.8.1 needs the `opt` feature for `stellar contract optimize`.

Run `npm run lint`, `npm run build`, `npm test`, `npm run test:contracts` and `npm audit --audit-level=moderate`. Live integration tests require explicit environment opt-in. Report skipped and blocked tests honestly. The contract runner applies the documented deployer fixture patch only in a disposable source copy, then runs independent WASM authorization tests in contract-tests/. Run `npm run docs:api` when changing routes.

`upstream/soroswap` is a pinned Git submodule. Keep backend, client and independent test improvements in `api/`, `packages/frontend-client/` and `contract-tests/`. Preserve upstream authorship, audits, licenses and nested pins. A deliberate upstream change needs its own reviewed PR with a maintained upstream commit, an updated parent gitlink and ABI and WASM test evidence. Keep unrelated changes out of the submodule. Add protocol support only with reviewed addresses, interface evidence, quote parity tests and network verification.

Use focused commits describing behavior and validation. Never commit .env, wallet secrets, generated target directories or fabricated deployments. Dependabot opens reviewable updates; contract SDK/toolchain changes need WASM rebuild and upstream tests. See SECURITY.md for vulnerability reporting.

Open a focused PR against `main`. Explain the change and why it is needed, report the checks you ran, and request review. Use `Closes #N` in the PR description when it fully resolves an existing issue. Use `Refs #N` for related or partial work. Wait for required CI before merging.

For backend changes run npm run benchmark:routing and keep its operation-count scope explicit. Configuration/discovery changes must test cap exhaustion, deadline failures, duplicate/forged pools, queue limits, and fresh-reserve behavior. CI runs offline tests on every push/PR and exposes a manual read-only Testnet workflow; missing live token/liquidity prerequisites must be reported as skips. Offline compiled-spec ABI tests run in the contracts job after actual WASM builds.

This project follows the [code of conduct](CODE_OF_CONDUCT.md).

## Where to start

[Contributor issue drafts](docs/internal/issues/README.md) lists scoped work, including good first issues. The [roadmap](docs/ROADMAP.md) shows how it fits together.

## Rules that are not negotiable

- Never add signing, key handling or transaction submission to the API. `api/test/safety.test.ts` fails if you do. Do not loosen that test to get a change through.
- Keep mainnet disabled. Enabling it is a separate decision, not a contribution.
- Never commit invented IDs, receipts, prices or liquidity. Mock fixtures must be labelled as mocks. Report live evidence only from a real run, and describe skipped checks as skipped.
- Do not run deployment, pool creation, funding or any other state-changing command without explicit maintainer approval. `npm run evidence:testnet`, `npm run verify:deployment` and `npm run test:rpc` are read-only.
- Do not relax a fail-closed check for convenience. If a check blocks real use, measure the problem and propose the change in its own reviewable PR, as issue 01 does.
- Preserve Soroswap and other upstream attribution. Read the [license review](docs/internal/LICENSE_REVIEW.md) before copying upstream code, and do not describe an open license question as resolved.
