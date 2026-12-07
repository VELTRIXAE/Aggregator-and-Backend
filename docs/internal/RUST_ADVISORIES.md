# Rust advisories

The Rust audit reports known advisories in both lockfiles and fails on new or out-of-scope findings. `npm audit` remains a separate CI gate.

```sh
cargo install --locked cargo-audit
bash scripts/audit-rust.sh
```

## Patched JSON dependency

The compatibility harness resolves `serde_json 1.0.157`, which fixes [RUSTSEC-2026-0649](https://github.com/RustSec/advisory-db/blob/main/crates/serde_json/RUSTSEC-2026-0649.md) and [RUSTSEC-2026-0650](https://github.com/RustSec/advisory-db/blob/main/crates/serde_json/RUSTSEC-2026-0650.md). The pinned Soroswap lockfile still records 1.0.108. Build, test and audit apply the same [lockfile patch](../../patches/soroswap-serde-json-lock.patch) to disposable copies so the effective dependency resolves to 1.0.157. The submodule revision and original lockfile are preserved. Revalidate the patch when changing the Soroswap pin.

## Outstanding advisories

| Advisory | Package | Patched in | Lockfiles | In contract WASM? |
| --- | --- | --- | --- | --- |
| [RUSTSEC-2026-0387](https://rustsec.org/advisories/RUSTSEC-2026-0387.html): timing variability in operations meant to be constant-time | `crypto-bigint` 0.5.5 | >= 0.7.6 | `contract-tests`, upstream | No |
| [RUSTSEC-2026-0009](https://rustsec.org/advisories/RUSTSEC-2026-0009.html): denial of service via stack exhaustion | `time` 0.3.36 | >= 0.3.47 | Upstream only | No |
| [RUSTSEC-2026-0620](https://rustsec.org/advisories/RUSTSEC-2026-0620.html): AVX-512 arithmetic | `curve25519-dalek` 4.1.3 | >= 5.1.0 | `contract-tests`, upstream | Affects the nightly x86-64 AVX-512 backend |

### RUSTSEC-2026-0620

For 4.1.3, RustSec documents stable Rust as a workaround because the affected AVX-512 backend requires nightly. The build and test scripts explicitly select stable Rust 1.84.0 for the pinned Soroswap workspace and 1.99.1 for the compatibility harness. The audit continues to report the advisory and scopes its recorded disposition to 4.1.3 and the two affected lockfiles. Review this with any toolchain or dependency migration and by 2027-01-07. The crate version remains affected in other configurations.

### RUSTSEC-2026-0387

```text
crypto-bigint 0.5.5
└── elliptic-curve 0.13.8
    └── ecdsa, k256
        └── soroban-env-host
            └── soroban-ledger-snapshot
                └── soroban-sdk (test utilities)
```

- **Reach:** `cargo tree -e normal` for the WASM targets finds no `crypto-bigint`. It is on the host and test side, and in `contract-tests` it comes only through dev-dependencies.
- **Exposure here:** this repository's Rust runs in tests with no secrets. The API is TypeScript and does not use this crate. This says nothing about other software using the same host code.
- **Why it is unfixed:** `elliptic-curve` 0.13 requires `crypto-bigint` 0.5, so the patched range cannot be selected. VELTRIXAE/Contract's [dependency review](https://github.com/VELTRIXAE/Contract/blob/main/docs/DEPENDENCY_SECURITY.md) reached the same result, and open Contract PR #11 reports that SDK versions up to 30.0.0-rc.1 still resolve to 0.5.5. The fix has to come from the Stellar host dependency chain.
- **Do not:** patch cryptography locally or force an incompatible override.

### RUSTSEC-2026-0009

- **Reach:** in the upstream lockfile `time` is required only by `serde_with`, and `cargo tree -i time` across all targets and the workspace prints nothing. It is locked but not in the build as currently configured.
- **Why it is unfixed:** that lockfile belongs to the pinned upstream submodule. Changing it means moving the upstream pin or carrying a local patch, which needs its own review.
- **Caveat:** this conclusion depends on the feature set used. Rerun it if the pin or features change.

## Warnings

These are not vulnerabilities and are also recorded rather than suppressed.

| Kind | Packages |
| --- | --- |
| Unmaintained | `paste` 1.0.15 (both), `derivative` 2.2.0 (upstream) |
| Unsound | `keccak` 0.1.5, `rand` 0.8.5 (both) |
| Yanked | `keccak` 0.1.5, `spin` 0.9.8 (both) |

Their reach has not been analysed individually.

## Current limits and next steps

- **CI scans both lockfiles** on every push and pull request, and weekly (`scripts/audit-rust.sh`). A new or out-of-scope advisory, an expired review date, a stale entry or a failed scan fails the job. `config/rust-advisories.json` records reviewed dispositions, and all findings remain visible.
- **VELTRIXAE/Contract's** advisory gate is expected to stay red on RUSTSEC-2026-0387, per its review.
- **Reachability is not exploitability analysis.** No one has performed an independent review of these findings.
- **Review again** when `soroban-sdk`, `soroban-env-host` or the upstream pin changes, and before any release claim.
