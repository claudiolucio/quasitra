# Quantum Readiness Analyzer — C02 feasibility and integration handoff

**Technical GO.** The read-only Analyzer API now works for the bounded P0 scope on Stellar Testnet. A client can read a G-account record, match a QUASITRA instance to a locally reproduced WASM artifact, and read its mode directly from persistent instance storage. Other executables are unsupported. The browser integration is live on the [Analyze page](https://quasitra.pages.dev/#analyze).

## Integration API

```ts
import { inspectAccount } from '../../packages/quasitra-analyzer/index.ts';

const result = await inspectAccount(address, { signal: controller.signal });
```

Adjust the relative path for the importing file. Invalid address input rejects with `TypeError`; an aborted result rejects with `AbortError`. The pinned SDK does not cancel an in-flight HTTP request: abort prevents obsolete results from reaching the caller after that request completes. Separately guard against stale UI results if not using a signal. RPC failure or an entry not returned as live is `unavailable`; another executable is `unsupported`. If the executable matches but its state is malformed, the result is `recognized` with `mode: 'unknown'` and no derived findings.

[`types.ts`](../packages/quasitra-analyzer/types.ts) preserves the v1 handoff and adds optional typed `observations` for UI rendering. Findings report individual properties and reference evidence IDs; `pass` is not an account grade. The `inspectedAt` timestamp describes the time of the request; classification is deterministic for the same decoded ledger data. No cache, signer, funding credentials, transaction simulation or submission API is used by the analyzer.

## Test the analyzer

```bash
node --experimental-strip-types --test scripts/test-analyzer.mjs
make build
node --experimental-strip-types scripts/test-analyzer-testnet.mjs
```

The first command uses synthetic XDR fixtures for deterministic offline checks, not network evidence. The second test **writes only through its separately created disposable QUASITRA session** on Testnet: it creates and funds the account, then migrates it. The Analyzer observes each mode independently. The test reads the native SAC balance separately and confirms `20000000` stroops unchanged across both transitions. The two failed experiments are simulation-only and have no transaction hash. See [STATUS.md](STATUS.md#quantum-readiness-analyzer--c03c06) for the live run and [SECURITY_ASSURANCE.md](SECURITY_ASSURANCE.md) for the evidence boundaries.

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

The two contract examples below have since expired, so the Analyzer now reports them as `unavailable`. The spike script does not check expiry. The Analyze page uses newer examples.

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

Use the runtime API above for UI integration. A `finding.evidenceIds` entry refers to the `evidence` array in the same result. For offline UI development only, fixtures for `classical`, `hybrid`, `post-quantum`, and `unknown` should use `evidence: []` and a visible **Development fixture — no ledger evidence** label. Do not show those fixtures in a public result.

Integration rules:

- Reject invalid or unsupported address formats before RPC. A missing/archived entry or RPC error yields `unavailable`; non-allowlisted executable yields `unsupported`. For an identified implementation with malformed mode, report `unknown` with a diagnostic and make no policy finding.
- Keep observed fields separate from policy-derived conclusions and deliberately performed experiments. Do not derive a universal security score. Omit a ledger only when unavailable and explain why; `latestLedger` is the RPC snapshot marker, not the modification ledger of every returned entry.
- Keep estimates and experiment results separate from observations and policy-derived findings. Do not claim that a single requested snapshot is atomic with a separate balance read.
- The UI must keep the existing Threat Lab usable when the Analyzer is unavailable and must not expose experimental fixtures publicly. Broader support and deployment are separate review gates.
