# ![QUASITRA](docs/assets/quasitra.png)

**Quantum-safe Account Signature Transition**
**Same address. Same assets. New keys.**

QUASITRA is transition infrastructure for compatible Stellar smart accounts. A treasury can adopt post-quantum authorization in stages while keeping its address and assets: **analyze** which keys an account requires, **transition** it, then **verify** the result on the ledger. Built for [Stellar Hacks: Full Orbit 2026](https://dorahacks.io/hackathon/stellar-hacks-full-orbit/detail); demonstrated on **Stellar Testnet, Protocol 30**.

**[Analyze an account](https://quasitra.pages.dev/#analyze)** · **[Launch the live Threat Lab](https://quasitra.pages.dev/#demo)** · **[Watch the demo video](https://github.com/claudiolucio/quasitra/releases/tag/demo-video)** (1:54) · [Explore the protocol](https://quasitra.pages.dev/#protocol) · [On-chain evidence](docs/STATUS.md)

## How to run

Install **Stellar CLI 30.0.1** ([official release](https://github.com/stellar/stellar-cli/releases/tag/v30.0.1)), **Node.js 22.12+** with npm, **Rust via rustup** (`rust-toolchain.toml` selects 1.98.0), Git, and Make. The lockfiles pin Soroban SDK **30.0.0**, Stellar JS SDK **17.4.0**, and `@noble/post-quantum` **0.8.0**.

```bash
git clone https://github.com/claudiolucio/quasitra.git
cd quasitra
make setup
make web
```

Open the [Threat Lab](http://127.0.0.1:4173/#demo) or the [Analyzer](http://127.0.0.1:4173/#analyze). No environment variables or API keys are needed. The demo generates disposable keys in memory and uses Testnet Friendbot to fund the fee payer and, in the browser, a separate demo recipient. The fee payer then funds the new contract with **2 test XLM**. No real funds or wallet connection are needed.

```bash
make demo  # fresh Testnet deployment, three spending modes, migrations and rejection checks
make test  # Rust formatting and tests, TypeScript check, local ML-DSA positive/negative checks
```

**Online prerequisites:** the public Stellar Testnet RPC and Friendbot must be reachable; the demo checks that the RPC reports Protocol 30. If `stellar` is missing, verify `stellar --version` in the shell where you run Make. If port 4173 is occupied, stop the existing local process or run `npm exec vite -- --host 127.0.0.1 --port 4175` after `make build`. If Friendbot is rate-limited or RPC is unavailable, retry once service recovers. If a sent transaction’s confirmation is uncertain, check its explorer link when available; the lab avoids repeating an uncertain custody operation. Testnet resets can invalidate old accounts and historical explorer links.

## Why this matters

Custody addresses can be embedded in allowlists, payment workflows, and reconciliation systems. Replacing an account just to change cryptography can require moving assets and updating those integrations. The [Full Orbit organizers’ December 2026 overview](https://dorahacks.io/hackathon/stellar-hacks-full-orbit/detail) reports that tokenized funds and treasuries on Stellar surpassed **$5 billion**. That is ecosystem context, not QUASITRA adoption.

Sufficiently capable quantum computers could undermine classical signatures. Institutions can plan and test transition controls before that threat materializes. QUASITRA targets asset managers, tokenized-fund operators, stablecoin treasuries, custodians, and developers of long-lived financial applications. The proposed benefit is continuity for **compatible** integrations; signing clients still need to support the updated policy. No customer adoption or market validation is claimed.

## How it works

| Account mode | Credentials required for asset transfers |
|---|---|
| Classical | Ed25519 |
| Hybrid | Ed25519 **and** ML-DSA-65 |
| Post-Quantum | ML-DSA-65 |

```mermaid
stateDiagram-v2
    [*] --> Classical: Constructor registers both signer keys
    Classical --> Hybrid: Ed25519 + ML-DSA-65
    Hybrid --> PostQuantum: Ed25519 + ML-DSA-65
```

Both transitions verify both signatures over the same host-defined digest. They change the mode in place: **one contract address, zero asset transfers required during migration**. The contract rejects skipped, repeated or reverse transitions. Deployment proves possession of the pre-registered ML-DSA-65 key. Existing Stellar **G-addresses cannot convert in place**; adopting QUASITRA requires a compatible account deployment and may require initial asset movement.

[ML-DSA (NIST FIPS 204)](https://doi.org/10.6028/NIST.FIPS.204) defines the signature scheme. [Stellar CAP-0087](https://github.com/stellar/stellar-protocol/blob/master/core/cap-0087.md) adds native verification in Protocol 30. QUASITRA defines the account’s transition and spending policy. The [official Stellar ML-DSA account example](https://github.com/stellar/soroban-examples/tree/main/ml_dsa_account) uses a fixed ML-DSA policy; QUASITRA demonstrates two irreversible policy changes on one account.

## Quantum Readiness Analyzer

**[Open the live Analyzer](https://quasitra.pages.dev/#analyze)** and enter a public Testnet address to see which keys its observed rules require. The Analyzer only reads the ledger: it never asks for a key, signs or submits a transaction.

| Address | What the Analyzer reports |
|---|---|
| **G-account** | Signer types, weights and thresholds. The mode is Classical only when every active signer is Ed25519; otherwise it is not determined. |
| **QUASITRA smart account** | Classical, Hybrid or Post-Quantum. The deployed code hash must exactly match the [reproducible build](docs/ANALYZER.md#code-provenance-and-read-consistency). |
| **Any other contract** | Not recognized. This does not mean it is safe or unsafe. |
| **Missing, expired or unreachable** | No result. A failed read is never reported as a security finding. |

Each finding links to its evidence, including the ledger number, and separates what was observed from what is derived from known code. Results can be downloaded as versioned JSON. From the Threat Lab, **Analyze this account** reads your demo treasury; after a migration, analyze it again to compare the modes at the same address.

Developers can call the same reader from TypeScript:

```ts
import { inspectAccount } from './packages/quasitra-analyzer/index.ts';

const result = await inspectAccount(address); // address: a public G- or C-address on Testnet
console.log(result.recognition, result.mode, result.findings);
```

See the [integration guide](docs/ANALYZER.md) and [what each claim relies on](docs/SECURITY_ASSURANCE.md).

## Threat Lab

In **Guided Experience**, create a treasury, spend with the copied classical key, migrate to Hybrid, repeat the copied-key attempt, try a downgrade, migrate to Post-Quantum, then pay with the post-quantum key. The operation panel shows credentials required and provided, policy, observed balances and transaction status. Rejected simulations do not have a submitted transaction hash.

**Developer Mode** runs the same operations with an editable demo command and chronological terminal. It shows the host authorization digest, successful simulation resource budgets, rejection diagnostics and explorer links. Commands control the browser demo, not a system shell. Reset creates a new account; it never rewinds the old account’s policy.

## Architecture and security

```mermaid
flowchart LR
    Browser["Threat Lab: guided or developer view"] --> SDK["Shared TypeScript SDK"]
    CLI["CLI scenario (make demo)"] --> SDK
    Page["Analyze page"] --> Analyzer["Read-only Analyzer"]
    Analyzer -->|"getLedgerEntries"| RPC
    SDK -->|"record auth → sign locally → enforce"| RPC["Stellar Testnet RPC"]
    RPC --> SAC["Stellar Asset Contract: transfer and balance"]
    SAC -->|"requires custody authorization"| Account["QUASITRA contract: __check_auth"]
    RPC -->|"migrate(target)"| Account
    Account --> Host["Protocol 30 host: Ed25519 / ML-DSA verification"]
```

- [`contracts/quasitra-account`](contracts/quasitra-account/) checks a single recognized authorization context: the account’s migration or a transfer from the account using its configured asset. [`contracts/mldsa-verifier`](contracts/mldsa-verifier/) is the standalone interoperability proof.
- [`packages/quasitra-sdk`](packages/quasitra-sdk/) checks the recorded invocation before signing and uses real Testnet simulation before submission. Keys stay in the local process or browser; Cloudflare serves static files.
- [`packages/quasitra-analyzer`](packages/quasitra-analyzer/) reads one ledger entry per analysis and derives policy only from an exact code match. It has no signing or submission path.
- The host binds authorization to invocation arguments, network, nonce and expiry. The adversarial tests cover wrong keys, missing signatures, malformed signatures, changed transfer arguments, replay, expiry, mixed/nested authorization, and reinitialization. The separate **Ed25519 fee payer cannot authorize custody by itself**.

See [architecture](docs/ARCHITECTURE.md), [security invariants](docs/SECURITY_INVARIANTS.md), and the [threat model](docs/THREAT_MODEL.md).

## Verifiable Testnet evidence

From an earlier public Threat Lab run, contract [`CDO5OPWE2IBPLTM2GMT367KRKJDHEFSN57PSZR7NXYJATBVDDARMQE3N`](https://lab.stellar.org/r/testnet/contract/CDO5OPWE2IBPLTM2GMT367KRKJDHEFSN57PSZR7NXYJATBVDDARMQE3N):

| Action | Evidence |
|---|---|
| Copied Ed25519 key spends in Classical | [Confirmed · ledger 6279312](https://stellar.expert/explorer/testnet/tx/67da76d80347e3a4aca15afee944e1a6d8faec004470aad7ffcc99978ea1a8fb) |
| Classical → Hybrid | [Confirmed · ledger 6279313](https://stellar.expert/explorer/testnet/tx/91751c49fb2e78fd0fa1517ae8ec8b704f04228ae1eacda1e631f6ed9386e591) |
| Repeat with copied key; attempt downgrade | Simulation-only rejections `Auth, InvalidAction` and `Contract, #3` at ledger 6279313 |
| Hybrid → Post-Quantum | [Confirmed · ledger 6279315](https://stellar.expert/explorer/testnet/tx/ce9be4555195c79696b95b197fef433bdf76db8f17fcad0ad785544ba62ec8ed) |
| Post-Quantum custody payment | [Confirmed · ledger 6279316](https://stellar.expert/explorer/testnet/tx/b98cdcf8f8ed8f38246bc9e28aa26ba0de12a652d54c05b54db0e2434631db5e) |

The two migrations preserved the address and **1.8 XLM** balance. The intentional example payments reduced it from 2 to 1.6 XLM.

In a separate run on the public site on December 27, 2026, the Analyzer read account `CCBCBNZWJW6KFIRPJ5W4ONVQJRXOTBJXVE25X72M2PIENBO4TP75YWKS` around both migrations:

| Analyzer reading | Migration that followed |
|---|---|
| Classical · ledger 6473744 | [Classical → Hybrid](https://stellar.expert/explorer/testnet/tx/d731dde181bb448aa64aba8591c292bc9c32b4158cdfccffc33111fe5cbd69dd) |
| Hybrid · ledger 6473746 | [Hybrid → Post-Quantum](https://stellar.expert/explorer/testnet/tx/5d23a6976fbf40433547c06930493675d21c95a0e46924885e5c641fc0edd0b7) |
| Post-Quantum · ledger 6473748 | None; this is the final mode |

The [demo video](https://github.com/claudiolucio/quasitra/releases/tag/demo-video) shows another run on the public site from the same day. Its release notes link the treasury account and the four transactions shown.

[Full execution log](docs/STATUS.md) · [Standalone ML-DSA verification transaction](https://stellar.expert/explorer/testnet/tx/8c4af17a261963baf70f76af4fe7a13a489ae471f56f586458c0f8b93f6916fb).

## Testing and deployment

```bash
make build
npm run web:testnet   # Threat Lab and Analyzer in Chromium, with real Testnet transactions
npm run web:analyzer  # Analyzer interface and accessibility, offline with labeled fixtures
npm run web:build     # static output and compiled account WASM in dist/

node --experimental-strip-types --test scripts/test-analyzer.mjs      # Analyzer engine, offline
node --experimental-strip-types scripts/test-analyzer-testnet.mjs     # Analyzer engine across real migrations
```

The browser tests use `CHROMIUM_PATH` if set, then `/usr/bin/chromium`, then the browser installed by `npx playwright-core install chromium`. Set `WEB_TEST_URL=https://quasitra.pages.dev/` to test the live site, which must serve the same version as your checkout. Set `WEB_CAPTURE_DIR` to save screenshots. The Testnet browser test deliberately aborts one Friendbot request, one RPC simulation and one Analyzer read to check recovery; all passing protocol operations and authorization rejections use real Testnet RPC.

The live site uses Cloudflare Pages Direct Upload. Build the Rust WASM **before** bundling the frontend. The project does not auto-deploy on pushes. [Milestone reproduction commands](docs/REPRODUCE.md).

## Implemented, planned and out of scope

**Implemented:** same-address policy transitions, asset transfers using the configured Stellar Asset Contract, downgrade resistance, disposable Testnet sessions, CLI/browser verification, and the read-only Analyzer with JSON export.

**Planned:** institutional approvals, multi-account operations, and controlled delegated authorization. These are product directions, not capabilities in the current prototype.

**Limitations:** Testnet only, unaudited, no signer rotation, recovery or upgrade endpoint. Losing a required key can permanently prevent spending or migration; closing or refreshing a demo tab discards its keys. One configured asset per demo account, tested with native XLM. The Analyzer recognizes one QUASITRA build, trusts the public RPC response, and is not an audit or a security score. No guarantee of compatibility with all custody systems or protection for Stellar consensus, legacy accounts, or network-wide quantum security.

## References

[Project bibliography and cross-chain comparison](docs/REFERENCES.md) · [Full Orbit rules and judging](https://dorahacks.io/hackathon/stellar-hacks-full-orbit/rules)

## License

QUASITRA is licensed under the [Apache License 2.0](LICENSE). Dependencies keep their own licenses.
