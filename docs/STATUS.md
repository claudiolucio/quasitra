# Status
M0 and M1 passed on 2026-12-15. Stopped for human review before M2.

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
