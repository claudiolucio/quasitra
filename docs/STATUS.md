# Status
M0, M1 and M2 passed on 2026-12-15. M3 has not started.

For each run record date, commit, versions, network, commands, actual outputs, contract IDs, transaction hashes or simulation diagnostics, test results, blockers and next action. Never record secret keys.

## M0 — environment and Testnet

- `git init -b main`; Git `2.56.1`.
- `rustc --version` → `1.98.0 (88d9e12ae 2026-08-18)`; `cargo --version` → `1.98.0 (797e8a9bc 2026-08-05)`; `rustup target add wasm32v1-none` and `rustup target list --installed` confirmed that target.
- Downloaded the official Linux x86-64 archive with `gh release download v30.0.1 -R stellar/stellar-cli -p '*x86_64-unknown-linux-gnu.tar.gz'`. `stellar --version` → `30.0.1 (f2a7b74175c34585f3b30a1abf42a2d41cbcc390)`, Stellar XDR `30.0.0`.
- `cargo info soroban-sdk@30.0.0` downloaded the requested release (minimum Rust `1.91.0`). `npm view @stellar/stellar-sdk@17.4.0 version engines` confirmed availability and minimum Node `22.12.0`; local Node `26.15.0`, npm `11.21.3`.
- At `https://soroban-testnet.stellar.org`, JSON-RPC `getVersionInfo` returned `protocolVersion: 30`, RPC `30.0.1-6b6ec60c8bde5a93984b6290065d3882d384b25d`, and Stellar Core `30.0.0 (0e49751aa9ddf892302cca02cea7f3f5d97df9f1)`.
- `stellar network settings --network testnet`: per-transaction caps of 400,000,000 instructions, 41,943,040 bytes memory, 132,096 bytes transaction size, and 131,072 bytes contract WASM size.
- In a private temporary CLI config directory outside this repo, `stellar --config-dir "$D" keys generate quasitra-m1 --network testnet --fund` reported success. Horizon `/accounts/GBKEMWONYVP7CR72VM5J5J3ANGSJUI6RXHBVSHQIJJNVBG5GBS75MSSJ` confirmed `10000.0000000` native XLM before deployment.
- Installed the official Stellar Skills from `stellar/stellar-dev-skill` commit `0ea1407f8e9ce645e53f35101784125f65e52b15` in the OpenCode skills directory. `opencode mcp add stellar-raven --url https://raven.stellar.org/mcp` wrote `opencode.json`; `opencode mcp list` showed `stellar-raven needs authentication`. OAuth sign-in can be done through `/mcps`; official docs and installed sources were used for this run.
- CI plan: on pull requests use the pinned CLI, Rust/WASM target and Node 22.12+; run `cargo fmt --check`, build WASM with the Rust lockfile, install JS packages with `npm ci`, and check the signer locally. Run the live interoperability gate separately with a fresh Friendbot identity and capture RPC results. No CI run claimed.

## M1 — native ML-DSA-65 verification on Testnet

Implementation commit `a4592d3`, published to [claudiolucio/quasitra](https://github.com/claudiolucio/quasitra).

Follow the exact build, funding, deployment and invocation commands in [README.md](../README.md#how-to-run). `cargo generate-lockfile`, `npm install`, `npm ci`, `cargo fmt --all --check`, and `stellar contract build --locked` succeeded. CLI build exported only `verify` and produced a 558-byte WASM with SHA-256 `e88cc7659037ad977bdf234adef10c8033215fea5cf2aff79bbcae95ba0b43a3`.

- Verified the Rust SDK’s `Env::crypto().ml_dsa_65_verify` API in installed `soroban-sdk 30.0.0` and the JS signing API in installed `@noble/post-quantum 0.8.0`. The contract calls the native host function with pure FIPS 204 ML-DSA-65 and an empty context. Stellar JS SDK `17.4.0` encoded the arguments as byte `ScVal`s, simulated, assembled and submitted the valid invocation.
- `node scripts/verify-mldsa.mjs --local` accepted the original and rejected a one-bit mutation in the signature; public key 1,952 bytes, signature 3,309 bytes.
- Contract: [`CAWESYXEZUQKRJLCZCOFS2TDBTITBULL5BFPVQHH6GCFDXISXVJEC342`](https://lab.stellar.org/r/testnet/contract/CAWESYXEZUQKRJLCZCOFS2TDBTITBULL5BFPVQHH6GCFDXISXVJEC342).

| Testnet transaction | Hash | Confirmed ledger | Actual fee (stroops) |
|---|---|---:|---:|
| Upload WASM | `41dd75269a5ce12839b7add3a98ec946960148ea85c9ffb1d031173cdba985ec` | 6270810 | 3518109 |
| Deploy verifier | `59669ef984f8835c08df45c270318fe7a5cafc248d97ddadcc679c4644f5952b` | 6270811 | 44063 |
| Verify signed message | `8c4af17a261963baf70f76af4fe7a13a489ae471f56f586458c0f8b93f6916fb` | 6270821 | 14014 |

Cross-check: `curl -fsS "https://horizon-testnet.stellar.org/transactions/$hash" | jq '{hash,ledger,successful,fee_charged}'` returned `successful: true` for all three entries. The JS SDK also confirmed `SUCCESS` and decoded the verification return value as `true`.

- Tampered signature: RPC simulation in `enforce` mode at ledger `6270819` returned `HostError: Error(Crypto, InvalidInput)`. This network exposes the error code without the `failed verification` message found in the host source; the first run stopped on that overly specific assertion. After matching the actual RPC error, the run passed. The tampered invocation was not submitted and has no transaction hash.
- Valid simulation at ledger `6270819`: 3,114,478 declared instructions, 0 disk-read bytes, 0 write bytes, 2 read-only footprint entries and 0 read-write entries. Minimum simulated resource fee: 19,237 stroops. This is the RPC budget estimate, separate from the final fee charged.
- Reviewed Smart Account Kit `0.11.1` source at `378d53d309494d26ae47520f7768430f6a7bf499`. Its stock multi-signer selection handles passkeys, delegated wallets and Ed25519. Custom PQ or hybrid authorization was not demonstrated or assumed; M1 uses the Stellar JS SDK directly. A live test with actual contract-account authorization is still required before any Kit adoption.
- Files for this gate: `Cargo.toml`, `Cargo.lock`, `contracts/mldsa-verifier/`, `package.json`, `package-lock.json`, `scripts/verify-mldsa.mjs`, `opencode.json`, `README.md`, and this status log. Testnet resets or archival can make recorded evidence unavailable from live RPC; redeploy to reproduce.

### Human reproduction

The project owner reproduced the README commands in a separate checkout with a fresh Friendbot identity. The terminal capture shows the same 558-byte WASM and SHA-256 as above, a new deployment, and rejection of a one-bit signature change at ledger `6271099` with `Error(Crypto, InvalidInput)`. The valid simulation again estimated 3,114,478 instructions and a minimum resource fee of 19,237 stroops.

Horizon independently confirmed the owner's deployment transaction [`75ff1c54b5c9d89241ecb004d56f8bd33c251e5b7fc60cebc050776aa6e2a36d`](https://stellar.expert/explorer/testnet/tx/75ff1c54b5c9d89241ecb004d56f8bd33c251e5b7fc60cebc050776aa6e2a36d) at ledger `6271098` and verification transaction [`3d6ed038d82f390ca91d19d3ec43b7a4801f61d3f468d66a43f414385d9f1511`](https://stellar.expert/explorer/testnet/tx/3d6ed038d82f390ca91d19d3ec43b7a4801f61d3f468d66a43f414385d9f1511) at ledger `6271100`. The terminal capture shows the confirmed return value `true`.

## M2 — Classical smart-account transfer on Testnet

Reproduce with the [README commands](../README.md#reproduce-m2). Used the same pinned SDKs, CLI `30.0.1` and Testnet RPC. `cargo fmt --all --check`, `git diff --check`, `stellar contract build --locked`, and the M1 local check passed. The first account build caught an unavailable `Vec::to_array` API; using the installed SDK's `len` and `get` resolved it. The workspace build reproduced the M1 hash and generated the 6,174-byte account WASM, SHA-256 `12289bacc8cf3a1a06f53a3ed8168b68088de5a1f104b0f6024423ff1ca3a2f9`.

The constructor registers immutable Ed25519 and ML-DSA-65 keys. The native host validates the PQ proof over `QUASITRA/REGISTER-PQ/v1 || network_id || classical_public_key`; the proof does not authorize transfers. For Classical spending, `__check_auth` verifies Ed25519 over the host-provided `Hash<32>` and permits only one transfer context for the configured asset from the contract's own address. The client records the invocation using Testnet RPC and uses JS SDK `authorizeEntry` to produce a byte `ScVal` over the authorization digest, then re-simulates in enforce mode before submitting. The fee payer signs the envelope separately. Smart Account Kit is not a dependency.

- Account: [`CBDNZEV4BMAIYCMXNGIQ4EC5FZKAW6JSHNUTH3D4PAGDNGDC5OEJIGV4`](https://lab.stellar.org/r/testnet/contract/CBDNZEV4BMAIYCMXNGIQ4EC5FZKAW6JSHNUTH3D4PAGDNGDC5OEJIGV4).
- Native XLM SAC: `CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC`.

| Transaction | Hash | RPC-confirmed ledger |
|---|---|---:|
| Upload account WASM | `88a299e4a9d9e56bfe85c8d8e083ccb5840f643b9f8055ce5ce5c953907bd470` | 6271448 |
| Deploy account | `45ade2eaee41fdd232bab16680afc0383fdf7ac6306bd3187db2eac6c041bddd` | 6271449 |
| Fund with 2 XLM | `7d6ce42e49956bbf46edda174ec23ae36d0328cc230a5c811aa0a6275f7c7942` | 6271450 |
| Transfer 1 XLM with Classical authorization | `d45eebc3739c82c0a74dfa4a931935d66777b3fad9ba6bef2c9c69e0c50dc0b8` | 6271451 |

- A one-bit change to the PQ registration proof was rejected in constructor simulation at ledger `6271448` with `HostError: Error(Context, InvalidAction)`. Deployment requires recording the deployer's source authorization before the constructor can run; initial enforce-mode simulation instead returned `Auth, InvalidAction`. The valid comparison used the same salt and keys.
- Missing authorization and a custody signature produced by the fee payer both returned `HostError: Error(Auth, InvalidAction)` in enforce-mode simulation at ledger `6271450`. Neither was submitted. The XLM SAC reported 20,000,000 stroops before and after both rejections, and 10,000,000 after the confirmed transfer.
- Files: `Cargo.toml`, `Cargo.lock`, `contracts/quasitra-account/`, `scripts/test-account.mjs`, `README.md`, and this log. The native XLM SAC was already available on the public Testnet. This run demonstrates Classical custody and PQ registration; Hybrid/PQ spending, migration, and the adversarial authorization matrix remain M3 work.
