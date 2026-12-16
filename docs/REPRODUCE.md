# Reproduce the milestone demonstrations

Start with [the README prerequisites](../README.md#how-to-run), then run `make setup` and `make build`. The WASM output paths below come from Stellar CLI 30.0.1.

## M1: Native ML-DSA-65 verification

```bash
set -euo pipefail
node scripts/verify-mldsa.mjs --local
umask 077
D=$(mktemp -d)
stellar --config-dir "$D" keys generate quasitra-m1 --network testnet --fund
CONTRACT_ID=$(stellar --config-dir "$D" contract deploy \
  --wasm target/wasm32v1-none/release/mldsa_verifier.wasm --optimize=false \
  --source-account quasitra-m1 --network testnet)
stellar --config-dir "$D" keys secret quasitra-m1 \
  | node scripts/verify-mldsa.mjs "$CONTRACT_ID"
```

The valid signature is submitted; the one-bit mutation is checked in simulation. The temporary CLI config contains a disposable Testnet secret and stays outside the repo.

## M2: Classical account transfer

```bash
set -euo pipefail
umask 077
D=$(mktemp -d)
stellar --config-dir "$D" keys generate quasitra-m2 --network testnet --fund
stellar --config-dir "$D" keys secret quasitra-m2 \
  | node --experimental-strip-types scripts/test-account.mjs target/wasm32v1-none/release/quasitra_account.wasm
```

The script checks registration proof tampering, missing and fee-payer authorization, then verifies a confirmed Classical transfer.

## M3 and M4: Authorization migration

```bash
make demo
```

This deploys a new account with a fresh, Friendbot-funded fee payer and exercises both migrations, all three payment modes, and negative authorization cases.

## M5 and M8: Browser walkthrough

Run `make web` and open `http://127.0.0.1:4173/#demo`, or run the browser scenario:

```bash
make build
npm run web:testnet
WEB_TEST_URL=https://quasitra.pages.dev/ node scripts/test-web.mjs
```

These walkthroughs spend disposable Testnet XLM. `CHROMIUM_PATH` defaults to `/usr/bin/chromium`; the local production preview test uses port 4174.
