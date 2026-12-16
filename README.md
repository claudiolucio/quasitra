# QUASITRA

**QUASITRA — Quantum-safe Account Signature Transition.**
**Same assets. Same address. A new cryptographic future.**

[Open the live Stellar Testnet demo](https://quasitra.pages.dev/#demo) · [Project overview](https://quasitra.pages.dev/) · [References](https://quasitra.pages.dev/#references)

QUASITRA is a hackathon prototype of a crypto-agile Stellar smart account for institutional treasury migration from Ed25519 to hybrid and then ML-DSA-65 authorization. It targets Stellar Hacks: Full Orbit 2026. It preserves the address of an existing QUASITRA account, not a legacy G-address.

## Status
M0–M5 passed on Stellar Testnet Protocol 30. QUASITRA registers an ML-DSA-65 key at deployment and can move from Classical (Ed25519) to Hybrid (both signatures) to PostQuantum (ML-DSA-65). Both transitions require both keys and preserve the contract address and its balance. The Testnet transaction fee payer still uses Ed25519. Not audited; never use real funds.

## How to run
Read [AGENTS.md](AGENTS.md) and [the milestone plan](docs/MILESTONES.md). To reproduce M1, use Stellar CLI 30.0.1, Node.js 22.12+, and Rust with the `wasm32v1-none` target (tested with Rust 1.98.0). Dependencies are pinned in the lockfiles.

```bash
make setup    # install checked-in dependencies and the Rust WASM target
make test     # local Rust tests, SDK and browser type-check, and ML-DSA smoke test
make demo     # fresh Friendbot account, real migration and rejection checks on Testnet
make web      # local browser demo at http://127.0.0.1:4173
```

The web app shows the contract address and balance from Testnet and asks for confirmation before signing. To reproduce the automated browser walkthrough, run `make build` and `npm run web:testnet` with Chromium installed. Set `CHROMIUM_PATH` if the executable is not at `/usr/bin/chromium`. This test also uses Testnet and creates disposable accounts.

The project page includes an overview, the interactive demo (`#demo`), and [references](docs/REFERENCES.md) (`#references`). For static hosting, `make build` followed by `npm run web:build` produces the site and its WASM in `dist/`. The public site is hosted on Cloudflare Pages via Direct Upload.

### Reproduce M1 manually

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

### Reproduce M2

Use the same prerequisites and workspace build from above, then run:

```bash
set -euo pipefail
umask 077
D=$(mktemp -d)
stellar --config-dir "$D" keys generate quasitra-m2 --network testnet --fund
stellar --config-dir "$D" keys secret quasitra-m2 \
  | node --experimental-strip-types scripts/test-account.mjs target/wasm32v1-none/release/quasitra_account.wasm
```

The script deploys a fresh contract, checks rejection of a modified PQ registration proof, funds the contract with 2 test XLM, and transfers 1 test XLM with the registered Classical key. It checks that missing authorization and a signature from the fee payer are rejected and leave the balance unchanged.

### Reproduce M3

Use the same build and disposable Testnet identity as for M2. The migration scenario deploys a new account each time:

```bash
set -o pipefail
stellar --config-dir "$D" keys secret quasitra-m2 \
  | node --experimental-strip-types scripts/test-account.mjs target/wasm32v1-none/release/quasitra_account.wasm --migration
cargo test --workspace --locked
```

The Testnet scenario makes one transfer in each mode and checks that each migration preserves the address and balance. It also checks that bad signatures, skipped or reversed transitions, replay, expired authorization, changed transfer arguments and nested mixed authorization are rejected. The M2 deployment used a prior immutable WASM; reproduce M3 with a fresh deployment.

## Submission evidence
See [STATUS.md](docs/STATUS.md) for Testnet deployments, confirmed transactions, simulation rejections, and limitations.

## Optional extensions
Verified source publication and restricted operational delegation are stretch goals, not implemented features. See docs/STRETCH_GOALS.md.
