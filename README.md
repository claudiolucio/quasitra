# QUASITRA

**QUASITRA — Quantum-safe Account Signature Transition.**
**Same assets. Same address. A new cryptographic future.**

QUASITRA is a hackathon prototype of a crypto-agile Stellar smart account for institutional treasury migration from Ed25519 to hybrid and then ML-DSA-65 authorization. It targets Stellar Hacks: Full Orbit 2026. It preserves the address of an existing QUASITRA account, not a legacy G-address.

## Status
M1 passed: a JavaScript-generated ML-DSA-65 signature was verified by a deployed Protocol 30 contract on Stellar Testnet. The Testnet host rejected a one-bit signature mutation in simulation. This milestone implements a standalone verifier; the smart account and migration remain planned. Not audited; never use real funds.

## How to run
Read [AGENTS.md](AGENTS.md) and [the milestone plan](docs/MILESTONES.md). To reproduce M1, use Stellar CLI 30.0.1, Node.js 22.12+, and Rust with the `wasm32v1-none` target (tested with Rust 1.98.0). Dependencies are pinned in the lockfiles.

```bash
set -euo pipefail
rustup target add wasm32v1-none
npm ci
node scripts/verify-mldsa.mjs --local
stellar contract build --locked

# Use a fresh CLI configuration for disposable Testnet credentials.
umask 077
D=$(mktemp -d)
stellar --config-dir "$D" keys generate quasitra-m1 --network testnet --fund
CONTRACT_ID=$(stellar --config-dir "$D" contract deploy \
  --wasm target/wasm32v1-none/release/mldsa_verifier.wasm --optimize=false \
  --source-account quasitra-m1 --network testnet)
stellar --config-dir "$D" keys secret quasitra-m1 \
  | node scripts/verify-mldsa.mjs "$CONTRACT_ID"
```

The script generates a fresh ML-DSA-65 key in memory and prints the rejection diagnostic, resource estimate, and confirmed verification transaction. The CLI config directory contains a Testnet secret; keep it outside the repository.

## Submission evidence
See [STATUS.md](docs/STATUS.md) for the Testnet deployment, verification transaction, simulation rejection, and limits. The rejection is evidence of signature verification, not smart-account authorization.

## Optional extensions
Verified source publication and restricted operational delegation are stretch goals, not implemented features. See docs/STRETCH_GOALS.md.
