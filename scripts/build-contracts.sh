#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
command -v cargo >/dev/null
command -v stellar >/dev/null
build_root=$(mktemp -d "${TMPDIR:-/tmp}/veltrixae-contract-build.XXXXXX")
trap 'rm -rf -- "$build_root"' EXIT
tar -C upstream/soroswap --exclude=target --exclude=test_snapshots -cf - contracts | tar -C "$build_root" -xf -
patch -F 0 "$build_root/contracts/Cargo.lock" < patches/soroswap-serde-json-lock.patch
CARGO_TARGET_DIR="$PWD/upstream/soroswap/contracts/target" cargo +1.84.0 build \
  --manifest-path "$build_root/contracts/Cargo.toml" --target wasm32-unknown-unknown --release --workspace --locked
for name in soroswap_aggregator_deployer soroswap_adapter phoenix_adapter aqua_adapter comet_adapter soroswap_aggregator; do
  stellar contract optimize --wasm "upstream/soroswap/contracts/target/wasm32-unknown-unknown/release/${name}.wasm" --wasm-out "upstream/soroswap/contracts/target/wasm32-unknown-unknown/release/${name}.optimized.wasm"
done
