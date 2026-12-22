# Quantum Readiness Analyzer — C02 feasibility and integration handoff

**Decision: technical GO for C03.** On Stellar Testnet Protocol 30, a client can read a G-account record, match a QUASITRA instance to a locally reproduced WASM artifact, and read its mode directly from persistent instance storage. A different executable was observed and is outside the supported set. This is evidence for the narrow P0 scope, not a deployed analyzer, universal scanner, or audit. Victor's integration review is pending.

## Reproduce the spike

From baseline `bda42109b6822117e6f995fa6868176cd482131d` with this spike applied, use the [project prerequisites](../README.md#how-to-run) and run:

```bash
make setup
make build
node scripts/spike-analyzer.mjs \
  target/wasm32v1-none/release/quasitra_account.wasm \
  GBKEMWONYVP7CR72VM5J5J3ANGSJUI6RXHBVSHQIJJNVBG5GBS75MSSJ \
  CAGU7BGQF74PL3I5HMYZULHVCN3ZS534WK6SZZYL5ND43TYMX7ACGQQD \
  CAWESYXEZUQKRJLCZCOFS2TDBTITBULL5BFPVQHH6GCFDXISXVJEC342
```

The script uses only public addresses and `getLedgerEntries` on `https://soroban-testnet.stellar.org`. It does not simulate, sign, submit, fund or restore entries. It is an assertion-based research probe, not a user-facing command. Old entries may be archived or removed by a Testnet reset.

| Public Testnet example | Observed on 22 Dec 2026, ledger `6382845` |
|---|---|
| `GBKEMWONYVP7CR72VM5J5J3ANGSJUI6RXHBVSHQIJJNVBG5GBS75MSSJ` | G-account. Master Ed25519 weight `1`, thresholds low/medium/high `0/0/0`, no additional signer entries. These are raw fields, not a claim about every operation, exposure, or all effective authorization paths. |
| `CAGU7BGQF74PL3I5HMYZULHVCN3ZS534WK6SZZYL5ND43TYMX7ACGQQD` | Matching QUASITRA WASM; instance storage `Mode` was `scvU32(2)`, interpreted as Post-Quantum by the known code. |
| `CAWESYXEZUQKRJLCZCOFS2TDBTITBULL5BFPVQHH6GCFDXISXVJEC342` | Standalone verifier used as a negative control: WASM hash `e88cc7659037ad977bdf234adef10c8033215fea5cf2aff79bbcae95ba0b43a3`, unsupported by the planned account-policy analyzer. No policy or security grade is inferred. |

A separate probe for syntactically valid address `GDN5SPAGT3CMCMFQPORHTRYNTHS7AUVQJXRHC4KC26FY7QO53VRQXJXX` returned zero entries at ledger `6382849`. This establishes “not returned by this RPC call,” not permanent nonexistence. Only the Post-Quantum instance mode was read live by this spike; the before/after analyzer integration remains C05.

Cross-checks: the native XLM SAC returned `contractExecutableStellarAsset` at ledger `6382861` and has no WASM hash to compare. The fresh C01 account `CBK22DLJH72BCBT3FVMVPRRSVNA575TNDPYIHEFAXN27ANOVUR7T2WHW` also returned `scvU32(2)` at ledger `6382862`, with deployed bytes matching the build from the clean checkout.

## Code provenance and read consistency

- The account instance points to SHA-256 `a8911e522fd12a9bc1e074018d4587b2136ad7f3c70f2e125426a5fec6d47e73`. Its `ContractCode` entry returned 7,336 bytes that matched the local built WASM byte for byte. The instance and code calls both reported ledger `6382845`, but separate calls do not guarantee an atomic snapshot.
- Source baseline `bda42109b6822117e6f995fa6868176cd482131d`, with the last account source change at [`68555107aaeb056d89f110264dd2d6c4eec911fb`](https://github.com/claudiolucio/quasitra/commit/68555107aaeb056d89f110264dd2d6c4eec911fb). No account contract or Cargo input differs between those commits. Reproduction uses Stellar CLI `30.0.1`, Soroban SDK `30.0.0`, Rust `1.98.0`, target `wasm32v1-none`, and `stellar contract build --locked`. Do not automatically trust new hashes or a contract merely exposing a `mode()` getter.
- SDK `17.4.0` uses wrapped XDR values. Decode `Thresholds` with `.toXdrObject()` and the executable `Hash` with `.toXdr('hex')`. Inspect instance storage only after recognizing the executable; match the `Mode` key against XDR for `Vec([Symbol("Mode")])` and require a `U32` in `0..2`. The instance contains both the executable and the mode. The distinct code fetch in this spike establishes provenance.

## Handoff for Victor

[`types.ts`](../packages/quasitra-analyzer/types.ts) defines the proposed JSON-safe schema and `InspectAccount` signature. It does not export an implemented `inspectAccount` function. Use the public examples above in reviews. For UI work before C03, use fixtures for `classical`, `hybrid`, `post-quantum`, and `unknown` with `evidence: []` and a visible **Development fixture — no ledger evidence** label. Do not show those fixtures in a public result.

Expected behavior for C03/C04:

- Reject invalid or unsupported address formats before RPC. A missing/archived entry or RPC error yields `unavailable`; non-allowlisted executable yields `unsupported`. For an identified implementation with malformed mode, report `unknown` with a diagnostic and make no policy finding.
- Keep observed fields separate from policy-derived conclusions and deliberately performed experiments. Do not derive a universal security score. Omit a ledger only when unavailable and explain why; `latestLedger` is the RPC snapshot marker, not the modification ledger of every returned entry.
- Installed `getLedgerEntries(...keys)` has no `AbortSignal` parameter. A future reader may check the signal before and after requests or use an abortable transport; the UI should ignore superseded results. This spike has no cancellation API.
- Do not start broader support, deploy a UI, or modify the smart account in C02. The next gate is a reviewed schema and a deterministic implementation for this bounded set.
