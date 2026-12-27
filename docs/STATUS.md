# Status
M0–M6 and M8 passed on Stellar Testnet. M7 submission is prepared, pending final DoraHacks submission. The project is licensed under Apache-2.0.

For each run record date, commit, versions, network, commands, actual outputs, contract IDs, transaction hashes or simulation diagnostics, test results, blockers and next action. Never record secret keys.

## M0 — environment and Testnet

- `git init -b main`; Git `2.56.1`.
- `rustc --version` → `1.98.0 (88d9e12ae 2026-08-18)`; `cargo --version` → `1.98.0 (797e8a9bc 2026-08-05)`; `rustup target add wasm32v1-none` and `rustup target list --installed` confirmed that target.
- 2026-12-22: `rust-toolchain.toml` pins Rust `1.98.0` and the WASM target. On macOS arm64, `cargo fmt --all --check`, `cargo test --workspace --locked` and `stellar contract build --locked` passed from a clean checkout of `bda4210`, reproducing the M1 verifier and M3 account hashes recorded below.
- Downloaded the official Linux x86-64 archive with `gh release download v30.0.1 -R stellar/stellar-cli -p '*x86_64-unknown-linux-gnu.tar.gz'`. `stellar --version` → `30.0.1 (f2a7b74175c34585f3b30a1abf42a2d41cbcc390)`, Stellar XDR `30.0.0`.
- `cargo info soroban-sdk@30.0.0` downloaded the requested release (minimum Rust `1.91.0`). `npm view @stellar/stellar-sdk@17.4.0 version engines` confirmed availability and minimum Node `22.12.0`; local Node `26.15.0`, npm `11.21.3`.
- At `https://soroban-testnet.stellar.org`, JSON-RPC `getVersionInfo` returned `protocolVersion: 30`, RPC `30.0.1-6b6ec60c8bde5a93984b6290065d3882d384b25d`, and Stellar Core `30.0.0 (0e49751aa9ddf892302cca02cea7f3f5d97df9f1)`.
- `stellar network settings --network testnet`: per-transaction caps of 400,000,000 instructions, 41,943,040 bytes memory, 132,096 bytes transaction size, and 131,072 bytes contract WASM size.
- In a private temporary CLI config directory outside this repo, `stellar --config-dir "$D" keys generate quasitra-m1 --network testnet --fund` reported success. Horizon `/accounts/GBKEMWONYVP7CR72VM5J5J3ANGSJUI6RXHBVSHQIJJNVBG5GBS75MSSJ` confirmed `10000.0000000` native XLM before deployment.
- Installed the official Stellar Skills from `stellar/stellar-dev-skill` commit `0ea1407f8e9ce645e53f35101784125f65e52b15` in the OpenCode skills directory. `opencode mcp add stellar-raven --url https://raven.stellar.org/mcp` wrote `opencode.json`; `opencode mcp list` showed `stellar-raven needs authentication`. OAuth sign-in can be done through `/mcps`; official docs and installed sources were used for this run.
- CI plan: on pull requests use the pinned CLI, Rust/WASM target and Node 22.12+; run `cargo fmt --check`, build WASM with the Rust lockfile, install JS packages with `npm ci`, and check the signer locally. Run the live interoperability gate separately with a fresh Friendbot identity and capture RPC results. No CI run claimed.

## M1 — native ML-DSA-65 verification on Testnet

Implementation commit `a4592d3`, published to [claudiolucio/quasitra](https://github.com/claudiolucio/quasitra).

Follow the exact build, funding, deployment and invocation commands in [REPRODUCE.md](REPRODUCE.md#m1-native-ml-dsa-65-verification). `cargo generate-lockfile`, `npm install`, `npm ci`, `cargo fmt --all --check`, and `stellar contract build --locked` succeeded. CLI build exported only `verify` and produced a 558-byte WASM with SHA-256 `e88cc7659037ad977bdf234adef10c8033215fea5cf2aff79bbcae95ba0b43a3`.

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

Reproduce with the [milestone commands](REPRODUCE.md#m2-classical-account-transfer). Used the same pinned SDKs, CLI `30.0.1` and Testnet RPC. `cargo fmt --all --check`, `git diff --check`, `stellar contract build --locked`, and the M1 local check passed. The first account build caught an unavailable `Vec::to_array` API; using the installed SDK's `len` and `get` resolved it. The workspace build reproduced the M1 hash and generated the 6,174-byte account WASM, SHA-256 `12289bacc8cf3a1a06f53a3ed8168b68088de5a1f104b0f6024423ff1ca3a2f9`.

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

## M3 — irreversible signer migration on Testnet

Reproduce with the [milestone commands](REPRODUCE.md#m3-and-m4-authorization-migration). `cargo test --workspace --locked` passed the finite state transition property test, covering every pair of supported modes and representative invalid modes. `stellar contract build --locked` produced the 7,336-byte account WASM with SHA-256 `a8911e522fd12a9bc1e074018d4587b2136ad7f3c70f2e125426a5fec6d47e73`. The M1 verifier hash remained unchanged.

The authorization hook requires Ed25519 for Classical transfers, both Ed25519 and ML-DSA-65 for Hybrid transfers, and ML-DSA-65 for PostQuantum transfers. Both migration calls require both signatures over the same host authorization digest. The contract accepts exactly one recognized authorization context, and the mode can only advance `0 → 1 → 2`. The script uses Testnet RPC recording and enforcement; the fee payer signs only transaction envelopes for successful custody calls.

Account: [`CCMWXXNMAIVLF42V4J64GCUCIVU6K7Q76Z4W6W6VY76LRIUTGXEUJEZN`](https://lab.stellar.org/r/testnet/contract/CCMWXXNMAIVLF42V4J64GCUCIVU6K7Q76Z4W6W6VY76LRIUTGXEUJEZN). This same address held 1.8 XLM before and after the first transition and 1.6 XLM before and after the second. The three intentional payments were 0.2 XLM each; final balance was 1.4 XLM.

| Successful Testnet transaction | Hash | RPC-confirmed ledger |
|---|---|---:|
| Upload M3 WASM | `79d0d849d6be9ac21ddd3dcba235560fdf4d811c6d192d713f8f8b7427643a45` | 6271599 |
| Deploy account | `b264aaf0ff0e8fdc01c76758425b2fc7deda4ecb88b9c02859f310ed797d5a20` | 6271600 |
| Fund account | `59176e8aab32fbce7fd86a6fad3955a0b5a5a711c37d6b9ce8ebb46bcae9c23b` | 6271601 |
| Classical transfer | `9807aac296843a512dd68edd7a132c040228b02f2d3155a98adca7d966e48b0c` | 6271603 |
| Classical → Hybrid | `18d13202c892aa1c2835c5a1636c97dfff27ff76ac12a581d6fd0c28dc04b8ab` | 6271604 |
| Hybrid transfer | `966d6becccafb186afb9343a41d0ae56ed66297c0bb9dd62893964c8e9afe354` | 6271606 |
| Hybrid → PostQuantum | `44751250854395dcdd2bfa728c5d698b958ce20fd415530e5204359f7d8af59d` | 6271608 |
| PostQuantum transfer | `30ee1290982019e07a0d52c699340145f0aa6eca75f23083ec2da656aba7a48b` | 6271610 |

Actual rejection diagnostics (RPC simulation only; no failed transaction hashes):

| Cases | Ledgers | Host error |
|---|---|---|
| Modified PQ proof at creation | 6271599 | `Context, InvalidAction` |
| Missing authorization, fee payer as custody signer, PQ-only Classical transfer, either single key for Classical → Hybrid | 6271601 | `Auth, InvalidAction` |
| Hybrid transfer with only one key, wrong Ed25519 key, malformed PQ signature, changed amount, changed recipient | 6271604 | `Auth, InvalidAction` |
| Expired Hybrid authorization | 6271604 | `Auth, InvalidInput` |
| Signed authorization tree with transfer root and nested migration | 6271605 | `Auth, InvalidAction` |
| Replay of the already-confirmed Hybrid transfer authorization | 6271606 | `Auth, ExistingValue` |
| Either single key for Hybrid → PostQuantum | 6271606 | `Auth, InvalidAction` |
| Classical → PostQuantum skip, Hybrid → Classical and PostQuantum → Hybrid downgrades | 6271601, 6271606, 6271608 | `Contract, #3` |
| Redeploy with the same address | 6271608 | `Storage, ExistingValue` |
| Invoke the constructor directly | 6271608 | `Context, InvalidAction` |
| Ed25519-only PostQuantum transfer and wrong ML-DSA-65 key | 6271608 | `Auth, InvalidAction` |

An earlier scenario run stopped on the expiry assertion: the host returns `Auth, InvalidInput`, not the generic `Auth, InvalidAction`. The final scenario uses the specific expiry and consumed-nonce codes. Files changed: `contracts/quasitra-account/src/lib.rs`, `scripts/test-account.mjs`, `README.md`, and this status log. No CI run or audit is claimed. The contract has no upgrade or recovery endpoint: M3 deployments start fresh and migration preserves that deployment's address, not the address of a previously deployed M2 instance.

Regression checks: `cargo fmt --all --check`, `git diff --check`, `node --check scripts/test-account.mjs`, and `node scripts/verify-mldsa.mjs --local` passed. The default M2 scenario without `--migration` passed against the M3 WASM on a separate deployment (`CDAYFD755XBYS33EAKGUQVILVR57SYSYW5BGB3G5CFORNK43DNDRXDV4`); transfer `514058f43534da2ed8b4043b48057d6f0c6ecee1c895fb4cfe3ad80ac39d6641` confirmed at ledger `6271621`, and the balance changed from 20,000,000 to 10,000,000 stroops.

## M4 — typed SDK and clean-checkout CLI

`git clone --no-hardlinks . "$D"` of commit `e5ccaeb`, followed by `make -C "$D" setup test demo`, passed with the M0 toolchain. The initial local clone attempted a hard link across filesystems; the retry copied the objects. `npm ci`, Rust tests, TypeScript checking, M1 local signing and the locked WASM build succeeded. The SDK checks that RPC-recorded custody authorization matches the requested top-level invocation before signing. `make demo` generates all keys in memory, funds the fee payer with Friendbot, and prints confirmed hashes and simulation-only rejections.

Fresh account: `CD6N2764UMCGWSP6OH4OYABVUBXJDRPWIOXMTKNYSZVLSTALW6AXD3ZD`. Account balance finished at 1.4 XLM after three 0.2-XLM transfers; migration itself did not change the address or balance. The M3 negative scenario passed again (including `Auth, InvalidInput` for expiry and `Auth, ExistingValue` for replay).

| Confirmed operation | Hash | Ledger |
|---|---|---:|
| Friendbot | `e43add1226ed34de325ac1d7843dc1da98d206e54bc69595f15299a6d9c20c1d` | 6271792 |
| Upload | `be1b9d51fcbf714a8720ed2ce4c3ea82605c68d0d213bd4ee807874e3ab143cf` | 6271793 |
| Deploy | `036a521d9e45748955289cf6c4fca060d9eac5f9b66294084145e285ab667579` | 6271794 |
| Fund | `21d48d7414c16f4bc0d2a14aa73d423fa7141d0e4db78d31d09a69a504252298` | 6271795 |
| Classical transfer | `3cbb24f0e6ef0e6073843b64b246e328b63cad13ba459250481eab915d649240` | 6271797 |
| Hybrid migration | `706a6e66bbea4a37bef3136eac2bd15ef42db6a81da9528fbb3bb13e7ea9e5f5` | 6271798 |
| Hybrid transfer | `9c0cd681796509c9168b663c04f632e247936ba66f1ca4f6bce8d3a598413e53` | 6271800 |
| PostQuantum migration | `ea621642b6b6d61db7ca9635780c8906a4a96d8cd05bde8516a85e5912ce6a79` | 6271802 |
| PostQuantum transfer | `37aa6ebe404cb1b99f818e29b73c8286d7bc4d8af956acab540ec4f24f3be9fb` | 6271803 |

Files: `Makefile`, `packages/quasitra-sdk/index.ts`, `tsconfig.json`, `package.json`, `package-lock.json`, and `scripts/test-account.mjs`.

## M5 — browser Threat Lab on Testnet

`make build` followed by `npm run web:testnet` built the Vite bundle and passed the Playwright walk-through in headless Chromium `159.0.8154.58`. The Vite development route and its WASM also loaded in Chromium, and the final `make test` passed. The web app uses Vite and the shared TypeScript SDK directly, rather than the proposed Next.js layout: Testnet calls and signing run from the browser, with no backend receiving keys. The test checked cancellation, confirmed the Classical-key transfer, verified both migrations preserved the address and 1.8 XLM balance, checked the Classical-key and downgrade simulation rejections at ledger `6271837` (`Auth, InvalidAction` and `Contract, #3` respectively), confirmed a PQ-only custody payment resulting in 1.6 XLM, and reset to a fresh Classical account with 2 XLM.

Original account: `CCY2GG72TZ6UXXD7QXQP2VXCMVHXEDY6V23V5CSRQW7YD4UYSGAXRDP5`. Reset account: `CCL5BRIMEGYUFNHX7ENIUGH4GNEJ6OPVGJI2MQQV76R3OJBH5WNZ53BO`. The test log also prints the Friendbot and WASM upload hashes for both accounts.

| Browser transaction | Hash | Confirmed ledger |
|---|---|---:|
| Deploy | `40c68e9c6ecc356ec37183d1633672311675fec937d4041aa702df43c7f9b8bb` | 6271834 |
| Fund | `2b8e1b39f3f9aa98308d117aed6852d2accba837c09b959676ac74c83ba11190` | 6271835 |
| Classical-key transfer | `0b37399de5b0414063cca427042c58f21778318a46cb8b5db9ea2af8587389d9` | 6271836 |
| Hybrid migration | `36b4403cdcd859260675eb77b63d41ce50cff690cb70eea06896dc4aa929eb37` | 6271837 |
| PostQuantum migration | `c083dadfc924d606b42e79ebec94efba2a7fa88267f49ec1f56b5fd42211ff43` | 6271839 |
| PostQuantum transfer | `4ce680379d7ada5dffb4e91f3350a53bda26527f735980acf3e3523ef8158e9d` | 6271840 |
| Reset deploy | `5b534b97ea6deffff4e1b24ebd3bf019f14cc2e86260103a5a27e2aef0895f1e` | 6271844 |
| Reset fund | `e33782ed4ff68dc052ddaf7a84b4dbcd9df93bb502f95aa224554adacaec041c` | 6271845 |

The first browser test stopped because its wait condition could read the previous action's status before the dialog callback ran; the passing run waits for the new action's result. The bundle build warns that its largest minified JS chunk is about 603 kB (131 kB gzip). Files: `index.html`, `apps/web/`, `scripts/test-web.mjs`, `.gitignore`, `Makefile`, `tsconfig.json`, `package.json`, `package-lock.json`, `packages/quasitra-sdk/index.ts`, `README.md`, and this log. This is a local web demo against live Testnet; public hosting and the video are pending.

Guided walkthrough update: `npm run typecheck` and `npm run web:testnet` passed again, with the browser test following the new guided buttons. Account `CC3OO7336J4ARUTCY65QC2Z4PYBFIRO6CYWD37VOP73FEWJK3QAD2VLU` confirmed the copied-key transfer (`3731e72cb403658a4a31ed8982811ac8022c684a715028c6cd451c2822e36f9c`, ledger 6271942), Hybrid migration (`b500c1801cf9b92aec29868ba2d1f3f6fcbe4288a480d9d92264f43435f1b1b4`, 6271943), PostQuantum migration (`770d5be7f1999d99f6b9f89b1674ab76e49ef5da3519ade3b52fa6ecf25ed14a`, 6271945), and PQ payment (`2b9d261d05be3024dde30c72beb925066c5a28ca032a4138f85d91fe4824a2e3`, 6271946). At ledger 6271943, the repeated copied-key attempt returned `Auth, InvalidAction` and the downgrade returned `Contract, #3`; neither was submitted. Reset deployed `CBY4MR4TCYFPWV6KYDGOO5R6BWJMHVSUD4VWLBK27ARNE6WA6BDPVDJR` in transaction `d0052b0861653c3339527a87fc509166529a6aebb66038555898f3940024bf4e` at ledger 6271950.

Live activity terminal update (`index.html`, `apps/web/`, `scripts/test-web.mjs`): `npm run typecheck` and `npm run web:testnet` passed. Chromium checked that pending precedes confirmation, simulated rejections have no transaction link, and a confirmed payment links to the explorer. The run used account `CAVXTQEMSAIXCDD4A3UL7MN7JUECGALKQYV7EYN4EBKT3S375MDXUJQ3`; copied-key and downgrade simulations were rejected at ledger 6271969, and PQ payment `eb0383126d9934e7171790a749fb2614153b06c65d69426e3ad594cb9922db69` confirmed at ledger 6271971.

Editorial design update (`index.html`, `apps/web/style.css`): added an explicit research question, author byline, numbered experiment and evidence sections, and links to the method and source. `npm run typecheck` and `npm run web:build` passed. Chromium checked the black background and absence of horizontal overflow at 320, 390, and 1440 px. This update did not execute additional Testnet transactions.

Project page update (`index.html`, `apps/web/style.css`, `README.md`, `docs/REFERENCES.md`): separated the project overview, interactive demo, and related on-chain work, with direct `#demo` and `#references` links. Documented which references were used, which are adjacent implementations, and which were evaluated without adoption. `npm run typecheck`, `npm run web:build`, and `git diff --check` passed; Chromium validated both links, four reference entries, and no horizontal overflow at 390 and 1440 px. The static build includes the account WASM in `dist/assets/`. Public hosting and adding its verified URL to the README are deferred.

Navigation and comparative references update: Project, Interactive Demo, and References now show one view at a time. Browser Back restores the demo without discarding its in-memory account. `npm run web:testnet` passed after adding a References detour and checking that the same address and balance returned; the run used `CCHCJYV6IKP7PVFKX7OHDG2HYVZEWIR3N6ZWGKM2ZSFIVRCN6ZDU2FPL` and confirmed PQ payment `af84c903c444cf55ae688811dfbb9eda367b14e15581daa6080c8622b0449baf` at ledger 6272070. The final browser smoke test covered direct `#references` navigation, eight entries, and exclusive views at 320 and 1440 px. Final `npm run typecheck` and `npm run web:build` passed. The bibliography distinguishes Algorand opt-in Mainnet accounts, QRL's native XMSS, Solana's application deployment and protocol experiments, and Ethereum's roadmap/testing.

Article and command walkthrough (`index.html`, `apps/web/`, `scripts/test-web.mjs`): the Project view presents the problem, method, findings, and scope; the method links directly to the experiment. The demo suggests an executable browser command, accepts Enter, and distinguishes the entered command, real Testnet requests, confirmations, and simulation rejections in the log. `npm run web:testnet` passed, including an unavailable command, a canceled payment, both migrations and reset. Account `CBR6M3GC2R6G5WVRMUE44EZKLRT4QCR4MNCHS3TOJZUDQ5HJEISCARGK` confirmed PQ payment `7e23438b1eaeaac9efa32a25f84a9431dcd9d52a7b394b3f21d399dce83b3ecc` at ledger 6272140. The final article layout and its demo link passed Chromium smoke checks at 320 and 1440 px; `npm run typecheck` and `npm run web:build` passed.

## Public Pages deployment — 2026-12-16

Production site: [quasitra.pages.dev](https://quasitra.pages.dev/#demo). Source commit `6766258`; deployment `c6ad2d49-6e53-4484-8533-0e65dedbc7e0`. Built with `make build` and `npm run web:build`. After checking for an existing project with `cf pages list`, CF CLI `1.1.0` created `quasitra` with production branch `main`. The `cf` deployment command accepts a manifest but did not expose a directory asset upload; used `npx wrangler@4.174.0 pages deploy dist --project-name quasitra --branch main --commit-hash "$(git rev-parse HEAD)"` with authenticated local credentials to upload seven static files. This is a manual Direct Upload project.

`cf pages get quasitra` reported the canonical deployment as successful. The first public requests returned HTTP 500/522 shortly after publishing; repeat GETs returned HTTP 200 at the canonical and deployment URLs, and the compiled WASM returned HTTP 200 with `application/wasm`. The full `scripts/test-web.mjs` Chromium walkthrough then passed against `https://quasitra.pages.dev/` in place of localhost.

Hosted walkthrough account: `CDLBMXES3FBLPZIC5MCUPO65TJDFEECMAOFFRHTM2COMN6Q3ZSTUJZEH`. Deployment `ece9a8392b5891495ee4a00a62ef979bd2b9459bc8e6531f9f3861094598d8ef` confirmed at ledger 6279007, copied-key transfer `b86b05eed356351b17272789015ce78a7099a259dfa2f5ae9664ada29974ded5` at 6279009, Classical → Hybrid `faa6566612fa57bdc531a3639c9b8fee7f38f151ce5be2854c86fe7d1e5340e2` at 6279010, Hybrid → PostQuantum `778dea70a60af85f9dd49c8c2da5e93ce81df1561146b65ba54666e335797ebc` at 6279012, and PQ payment `b7393d447364d727f32c7e3c65f2362b1e470db2a988732dbc1135d21dffab86` at 6279013. Copied-key and downgrade attempts were rejected in simulation at 6279010. Reset deployed `CBM4ITMJY2JSL2JR5K3ESSN26VLC4X75EWKKXS55RISYPQACEGZVR6F3` in transaction `a17f1e7a91f7402a1e8e586e917519333dca2af425d289ac4666b628bea54748` at 6279017. Video and remaining submission deliverables are pending.

## M6–M8 — submission polish and verification (2026-12-16)

**M8.1 baseline.** Inspected `a0d7b7e`, the original docs, shared TypeScript SDK, browser, CLI, and immutable Soroban account. Baseline `make test` passed. The live article already ran real operations but described the product as a research demo, exposed commands first, and scattered evidence through its terminal. `gh repo view --json description,homepageUrl,repositoryTopics,licenseInfo` found all four fields unconfigured.

**M8.2–M8.4 implementation.** `19f6714` added the product-first landing page, account replacement comparison, scoped institutional use cases, guided single-action flow, operation receipts and separate developer presentation. Both views use the same SDK; developer diagnostics expose the host digest and simulated resource budget, not secrets. Errors and uncertain confirmation are separate from enforcement rejections; reset keeps the prior account until a replacement is ready. `ac82ddb` updated the README, architecture, product and reproduction docs. `3eaa762` added the recorded walkthrough, pitch, captions and browser failure checks. No Rust contract, dependency version, or authorization rule changed. The release build reproduced account WASM SHA-256 `a8911e522fd12a9bc1e074018d4587b2136ad7f3c70f2e125426a5fec6d47e73`.

**M8.5 verification.**

- From a fresh public clone at `ac82ddb`, `make setup test demo` passed: lockfile install, formatting, Rust state-machine test, TypeScript, standalone ML-DSA test, both WASM builds, all spending modes and adversarial Testnet cases. Account `CCKCHJLRTX57G34SJUC4JEGYJYHOFW43BNDOKNE3BZACISWXSQ54QGKX`; PQ transfer `7fa70acce7e057405a1e4f4c060a4109b0d157cc92df05395b90e06d45ff19b3` passed at ledger 6279322. `make web` served the local page at 4173. Type checking and the local ML-DSA smoke passed separately at minimum Node `22.12.0`.
- `npm run web:testnet` passed locally. `WEB_TEST_URL=https://quasitra.pages.dev/ node scripts/test-web.mjs` passed against the final deployment: guided launch, loading state, deliberately interrupted Friendbot and RPC transports with retry, developer commands and evidence, cancellation, both migrations and balance preservation, real enforcement rejections and fresh reset. An earlier retry assertion read the previous error before the dialog callback ran; the final run waits for the new action to begin. The tests inject transport failures only, not successful blockchain results.
- Final hosted account `CADBZSM7XM4KRWU4VBIAEY7OSRFRLFCHKH5JJSJZH4CRKCXRAANAUA5H`: deploy `2454fb51e6d9cfd5522b9b4dc9085feada3b74085b32178abfb6f380b55e5ea6` (6279348), copied-key spend `b3edcf381947fbb1a621a70fa629d49c0c74ca7a7fefcebb801b2c8154a0a323` (6279350), Hybrid activation `fd99f18291614918690a1186debb34bc49de1c7289e2fc3fe80bc0e8bb52787e` (6279351), PQ activation `be4a3aeea00d4ec27747212f6e168a4d5c4dabe1c6ad210f962a558b3ae8ddab` (6279353), and PQ payment `d9f857b97b34dfbee45a66e4ff174f260f901e2df4fb4cfaea69146e55dff0b1` (6279354). Copied-key `Auth, InvalidAction` and downgrade `Contract, #3` rejections were simulations at ledger 6279351. Reset address: `CANDLYMUYHXIMEMUWR7Q5F7EAFMHYCJSTFWQWJI26ZNSQAEFGRSSPTEE`.
- Chromium keyboard navigation and horizontal overflow checks passed at 320, 390 and 1440 px. Major project, release, protocol and example links responded successfully. DoraHacks rules/details were retrieved via browser-readable fetch despite a direct curl 405. The NIST landing page returned 503; its official persistent DOI redirected to the PDF with HTTP 200. Gitleaks `8.30.1` scanned all 18 commits through `3eaa762` with no findings; no project environment files or Stellar secret-key files are tracked. `git diff --check` and Vite production build passed.

**M6 video and deployment.** [Public 115.06-second video](https://quasitra.pages.dev/quasitra-demo.mp4) and [English captions](https://quasitra.pages.dev/quasitra-demo.vtt). Captured eight frames from `WEB_TEST_URL=https://quasitra.pages.dev/ WEB_CAPTURE_DIR=… node scripts/test-web.mjs`; added synthetic English narration via Flite WASI `0.1.1` and encoded using FFmpeg. Audio and video streams were checked with `ffprobe`, and Chromium loaded the public media. No runtime dependency was added. Video account `CDO5OPWE2IBPLTM2GMT367KRKJDHEFSN57PSZR7NXYJATBVDDARMQE3N`, PQ payment `b98cdcf8f8ed8f38246bc9e28aa26ba0de12a652d54c05b54db0e2434631db5e` (6279316, also verified via Horizon), and related transactions are linked in the README. Cloudflare Pages project `quasitra`, production deployment `d75798cb-af35-401e-b57a-40b3e4f21386` from `3eaa762`, was verified via `cf pages get quasitra` and public HTTP/browser checks. `wrangler@4.174.0 pages deploy dist --project-name quasitra --branch main` handled file upload because `cf` exposes project management and a deployment manifest, not directory upload.

**M7 handoff.** The repository, live demo, evidence, clean-clone instructions, video, and [submission pitch](DEMO_SCRIPT.md) are ready. The official rules confirm the 30/25/25/20 scoring, Working Product tie-break and solo eligibility subject to the participant conditions. The Details page asks for an open-source repository; no project `LICENSE` has been added because Apache-2.0 requires maintainer approval. No BUIDL was submitted. Suggested GitHub description: “Post-quantum authorization migration for Stellar smart accounts, with the same address and assets.” Website: `https://quasitra.pages.dev/`. Topics: `stellar`, `soroban`, `post-quantum`, `ml-dsa`, `smart-accounts`, `crypto-agility`.

**Remaining limits.** The browser bundle warns about a ~612 kB main chunk (~134 kB gzip). The demo depends on public Testnet and Friendbot. No automated CI deployment, audit, external usability study, or production integration was verified. Runtime confirmation failures were not deliberately induced after a broadcast; the app conservatively blocks repeating an uncertain custody operation. Next: approve the license, review and submit the BUIDL before Dec 29 at 20:00 UTC.

### Visual comparison and video preference

At the maintainer's request, removed the automatically narrated video from the article and README; the planned submission video will be recorded manually. The article now puts the confirmed Classical spend and blocked Hybrid simulation side by side using the same recorded treasury. The protocol view contrasts two addresses and an asset transfer with the same address across three modes. `npm run typecheck`, `npm run web:build`, and `git diff --check` passed; Chromium verified the comparison, no inline player, and no horizontal overflow at 320 and 1440 px. No additional Testnet transactions were needed.

### Visual identity and live account illustration

Before implementation, rendered Autolith and the public QUASITRA site in Chromium, captured desktop/mobile baselines, inspected Autolith's technical sections and sampled changes in its rendered canvas. [VISUAL_IDENTITY.md](VISUAL_IDENTITY.md) records the original SVG direction and motion rules. The hero selector and protocol figures are conceptual; the Threat Lab reuses its existing mode and receipt and preserves the terminal. No dependencies or contracts changed.

`npm run typecheck`, `npm run web:build`, and `npm run web:testnet` passed. The browser run verified an identical SVG boundary in all three observed modes, confirmed and simulation-blocked indicators, and an RPC transport error shown as unknown. Testnet account `CBQSOSNZK6QLRU55PTKKHGOWKWKC2R7S63YNP56ELTNJSHWBU7OTVF36` migrated to Hybrid in `4ff7cf5ef5e4c248269ab99e2c0df956527be0df887385b766129493df5923ba` (6279514) and Post-Quantum in `b33629b6e1e4470dac3c3fe7a8585990e460626b83fbc4080adc410762bec2bf` (6279516); post-quantum payment `c83ea75d9351aaabd67b0a080bf38be35d390003a75aa2268b518f62df93432f` confirmed at ledger 6279517. Captured and reviewed the hero, protocol, and lab at 1440, 1024, 768 and 390 px, with keyboard mode selection, reduced motion and no horizontal overflow. The main bundle's pre-existing size warning remains (~616 kB minified, ~136 kB gzip after this update).

Cloudflare Pages published commit `a7a3ad2` at [quasitra.pages.dev](https://quasitra.pages.dev/) (deployment alias `3a67522f.quasitra.pages.dev`). `WEB_TEST_URL=https://quasitra.pages.dev/ WEB_CAPTURE_DIR=… node scripts/test-web.mjs` passed. Reviewed the hosted screenshots of a confirmed transition crossing the boundary and the copied-key simulation stopping at its edge. The hosted test used account `CAGU7BGQF74PL3I5HMYZULHVCN3ZS534WK6SZZYL5ND43TYMX7ACGQQD`; PQ payment `3a8215b2fe88d25c50ea0e8d5381cf37b0b47df0532181d03bdbd6d44305884f` confirmed at ledger 6279568, and reset created `CBIBMYFPPRGFLSMWLHC3VC3TL7V7VWFYIEYSYF6H2DQAHPUWARVKL7LO`.

Art direction revision after maintainer feedback: replaced the circuit-like illustration and registration marks with one print-inspired shape. Classical and post-quantum patterns are distinct in monochrome and stand side by side in Hybrid. The live view retains the same geometry and outcome signals. Chromium reviewed desktop and mobile renders, keyboard selection and unchanged outline. No contract, protocol, or SDK behavior changed.

Replaced the standalone hero artwork with an interactive, labeled example: Address A remains visible; the required keys and decision for the original key alone change with the selected mode. Chromium confirmed all three outcomes and keyboard interaction at 390 and 1440 px. Type-check and production build passed. The protocol and live Threat Lab still use the plate as a secondary illustration.

## Quantum Readiness Analyzer — C01/C02 (2026-12-22)

- **C01 passed.** Pinned `bda42109b6822117e6f995fa6868176cd482131d` and ran `make setup test build demo` in a clean local clone. Node `26.15.0`, Rust `1.98.0`, Stellar CLI `30.0.1`; pinned JS/Rust SDKs unchanged. Format check, one Rust transition test, TS, ML-DSA smoke and locked WASM builds passed. The pre-existing npm warning about the `esbuild` install script did not block the run.
- Baseline Testnet account `CBK22DLJH72BCBT3FVMVPRRSVNA575TNDPYIHEFAXN27ANOVUR7T2WHW`: deploy [`5385238f04d99d4af2bbdc5c28092d7dc601e75a763352016ff67e54eb3c7567`](https://stellar.expert/explorer/testnet/tx/5385238f04d99d4af2bbdc5c28092d7dc601e75a763352016ff67e54eb3c7567) at 6382852, Hybrid `a860eabb7c016d4194a5df8b8f97df447bce548b24d34dbbe6ded20aace31921` at 6382856, Post-Quantum `d305c3ea8ff9e2d293e6679d67ce34eb3da46896efcf86512b23ffa9bc37fa3b` at 6382859, and PQ transfer `7d2f7328484cb7bb6d8d45786b1a73718f68d0487935cd18a66b767d771448c8` at 6382861. The adversarial regression scenario passed; e.g. replay yielded `Auth, ExistingValue` and downgrade `Contract, #3` in simulation. The account finished with 1.4 test XLM after three 0.2-XLM transfers. These writes belong to the existing regression, not the read-only probe.
- **C02 technical GO.** `node scripts/spike-analyzer.mjs …` read a G account, a matching QUASITRA executable and stored mode, and an unsupported WASM. The fresh C01 account matched the clean-build bytes at ledger 6382862. Other read-only checks covered a missing ledger entry and a Stellar Asset executable. The initial ad hoc probe exposed SDK `17.4.0`'s wrapped `Hash`/`Thresholds` types; the checked-in probe unwraps them and passed. `npm run typecheck`, `node --check scripts/spike-analyzer.mjs`, and staged diff checks passed.
- Changed `packages/quasitra-analyzer/types.ts`, `scripts/spike-analyzer.mjs`, [ANALYZER.md](ANALYZER.md), and this status log. No contract, SDK policy, dependencies or frontend changes. Runtime analyzer and before/after integration not started. Reviewer alignment and C03 remain open.

## Quantum Readiness Analyzer — C03–C06 (2026-12-22)

- **C03/C04:** implemented `inspectAccount` using only a Testnet `getLedgerEntries` read. Recognizes G account metadata and the exact QUASITRA WASM, reports unknown composition or malformed modes without inferring policy, and separates unavailable reads from unsupported executables. `observations` is an optional addition to schema v1. The Rust contract, SDK policy and dependencies were unchanged.
- **C05 offline:** `make test`, `make build`, `git diff --check`, and `node --experimental-strip-types --test scripts/test-analyzer.mjs` passed (6/6). The offline suite also passed on Node `22.12.0`. It covers signer/threshold decoding, mixed signer types, all three modes, a different hash with a plausible `Mode`, malformed/expired state, missing and failed reads, and cancellation.
- **C05 live:** `node --experimental-strip-types scripts/test-analyzer-testnet.mjs` completed on Stellar Testnet. The Analyzer recognized G-account `GABDNWJMBW7RWBUKWG3JEGK5U65EXXUU4FFDJZSKY2OPYYBQKGBCVKJG` (ledger 6391923) and reported the native XLM SAC as `unsupported` at ledger 6391922. A separate read of the C02 verifier WASM also returned `unsupported` at 6383743.
- The same freshly funded account [`CANGTZGTMFCBATOWWHGSOPJ2ZIX3RWBQCKRDICUGQSKDWYTYIQ43YCGO`](https://lab.stellar.org/r/testnet/contract/CANGTZGTMFCBATOWWHGSOPJ2ZIX3RWBQCKRDICUGQSKDWYTYIQ43YCGO) was observed in Classical (6391926), Hybrid (6391927), and Post-Quantum (6391929). The exact allowlisted WASM hash matched in all three reads, and independent balance reads each returned 20,000,000 stroops. Deploy `c8f73332ee37ec9cb841fb6737d0e9d99afc9cf3e387f03260d970c76af7d143`; Hybrid [`e573163a5f85cc0d55f397b5c0a153219bac685d6d77b1a07e32945c66a15180`](https://stellar.expert/explorer/testnet/tx/e573163a5f85cc0d55f397b5c0a153219bac685d6d77b1a07e32945c66a15180); Post-Quantum [`d5603c8b6cb4398117a43cbc4c435a3ae5f416c4b8575349c3e4c43274c957ad`](https://stellar.expert/explorer/testnet/tx/d5603c8b6cb4398117a43cbc4c435a3ae5f416c4b8575349c3e4c43274c957ad). Copied-key transfer and downgrade were only simulated at 6391927 and rejected with `Auth, InvalidAction` and `Contract, #3`; there are no transaction hashes for those two attempts.
- **C06 handoff:** [ANALYZER.md](ANALYZER.md) and [SECURITY_ASSURANCE.md](SECURITY_ASSURANCE.md) document consumption, reproducibility, trust boundaries, and observed versus derived evidence. Browser integration and cross-review on PR #1 remain pending; no change was deployed to the public site. `AbortSignal` discards obsolete results but does not cancel the pinned SDK's network request.

## Quantum Readiness Analyzer — V01–V03 interface (2026-12-22)

Development interface only, on `feat/quantum-readiness-analyzer-ui`, branched from `main` at `bda4210` and independent of PR #1. **There is no live analyzer yet:** results come from fixtures until C03 delivers `inspectAccount`. The section and its fixtures are mounted only by the Vite development server; production builds keep the existing four views.

- **Baseline on macOS arm64.** Node `26.15.1`, Rust `1.98.0`, Stellar CLI `30.0.1`. Format check, Rust transition test, typecheck and local ML-DSA check passed. The locked build reproduced account WASM SHA-256 `a8911e522fd12a9bc1e074018d4587b2136ad7f3c70f2e125426a5fec6d47e73`, matching the Linux build.
- **Interface.** Address validation before any request (secret keys are cleared), loading, recognized, unsupported, a specific message for each diagnostic code with retry when nothing was read, engine failure, and discarding of superseded results. G-account guidance follows the [SDF quantum readiness page](https://stellar.org/quantum-readiness), read on this date.
- **Schema.** `packages/quasitra-analyzer/types.ts` starts from the C02 proposal and adds optional `diagnostic`, `accountSigning` and `requiredSignatures` fields. Results in the original shape remain valid. PR #1 adds the same file, so the second merge must keep this version or reconcile it.
- **Fixtures.** The three public examples replay a read-only run of `scripts/spike-analyzer.mjs` (PR #1) at ledger `6386927`. Other states are synthetic and carry no ledger evidence. All are labeled in the page.
- **Offline checks.** `npm run web:analyzer` passed: every state, axe-core accessibility, no horizontal overflow at 320, 390 and 1440 px, and no fixture text in a production bundle.
- **Testnet regression.** `node scripts/test-web.mjs` passed with account `CBR5GL3YFE7Y2GGLY726S3DSI2WTM2H4JMQNMHQ5XCKS2ZMMG45YHH2T`. The `make demo` scenario passed with account `CA4ORIDEB4S7NMZPFIDAFOJYZNXSOHCK7QF5FCPDOSZPF2TFSPPBWJ7Q`; post-quantum transfer `e4e680d92088a8cdf9fc709e810fa08cbf46a612a948c7185575c594e37cd1be` confirmed at ledger `6386970`.
- **Changes.** Added `apps/web/analyzer*.{ts,css}`, `apps/web/explorer.ts`, `scripts/test-analyzer-ui.mjs`, `scripts/launch-browser.mjs` and test dependency `@axe-core/playwright` `4.14.1`. Edited `index.html`, `apps/web/main.ts`, `apps/web/identity-plate.ts`, `scripts/test-web.mjs` and the package files. No contract or SDK change. Not deployed.
- **Next.** Connect the real engine: see V04 below, which replaces the schema and fixtures described here.

### V05 JSON export (2026-12-22)

Every displayed result, including an incomplete one, can be downloaded as `quasitra-analysis-<address prefix>-<UTC time>.json`. The file is the unmodified `AnalysisResult` with `schemaVersion: 1`. Until V04, exported data comes from fixtures, whose `limitations` say so.

- **Offline checks.** `npm run web:analyzer` failed before the button existed, then passed: a recorded and an incomplete report were downloaded and matched the analyzer result field by field. Accessibility, overflow and fixture-free production bundle checks still pass.
- **Regression.** Format check, Rust tests, typecheck, local ML-DSA check and `npm run web:testnet` passed. Hybrid to Post-Quantum migration `aa64c653c1c7b90d8360aa68ad122c1ff1147738add56a532fb94d8f53cfa3d8` confirmed at ledger `6387502`.
- **Changes.** Added `apps/web/analyzer-report.ts`; edited `apps/web/analyzer.ts`, `apps/web/analyzer.css` and `scripts/test-analyzer-ui.mjs`. No contract, SDK or schema change. Not deployed.

### V04 engine integration (2026-12-22, local time)

The web interface now calls `inspectAccount` from PR #1 (`2efe1f1`) on live Testnet, in development and production builds. Integrated on local branch `feat/analyzer-integration`; not deployed, cross-review pending.

- **Schema.** Adopted the engine's `types.ts` unchanged, with `observations`. The earlier interface-only fields `diagnostic`, `accountSigning` and `requiredSignatures` were removed.
- **Transition and verify.** Threat Lab offers **Analyze this account**. A submitted migration marks an earlier reading as outdated, and the next reading lists each mode observed at that address with its ledger.
- **Fixtures.** `?fixture=<name>` in development only. The real engine decodes synthetic ledger entries, so fixture results keep its shape.
- **Examples replaced.** The verifier instance `CAWESYXE…` had expired, and `CAGU7BGQ…` had about 0.4 days left. The page now uses `CANGTZGTMFCBATOWWHGSOPJ2ZIX3RWBQCKRDICUGQSKDWYTYIQ43YCGO` (live until ledger `6512884`, about 6.9 days at 5 s per ledger) and the native XLM asset contract. The QUASITRA example must be extended or replaced before it expires.
- **Checks passed.** Format check, Rust tests, typecheck, local ML-DSA check, engine tests (6/6), `npm run web:analyzer` and `npm run web:testnet`.
- **Live run.** Account `CCC6PLLNQ6FITKUOBJURK47GLGXG6WH6LB576FAVEE4BOZ2Y4P6OQLV6` was read by the analyzer as Classical (ledger `6392940`), Hybrid (`6392942`) and Post-Quantum (`6392944`). Migrations: Hybrid `4580245eff2ca20c2fae3fa561d8dd357a75170fd82ea7cb78f8813ff6e8aba0` and Post-Quantum `1fdc1dc0f39739962e302f8a66b59faeb41a219ebec2c067b3139ee5dd1994f0`. The three examples, an aborted RPC request with retry, and the JSON export were also checked in the production build.
- **Limitation.** The engine reports absent, archived and otherwise unusable entries in free text, so the page shows one headline for them and the engine's detail below.

### README logo (2026-12-27)

`README.md` uses `docs/assets/quasitra.png` as its heading. `file docs/assets/quasitra.png` reported a 1774 × 887 RGB PNG; `cmp` against the supplied image exited 0. Documentation only.

### Analyzer release verification (2026-12-27)

PRs #1, #2 and #3 are merged; `main` is `9d9a985`.

- **Clean clone.** `npm ci`, the locked contract build (account WASM `a8911e522fd12a9bc1e074018d4587b2136ad7f3c70f2e125426a5fec6d47e73`), format check, Rust tests, typecheck, local ML-DSA check, engine tests (6/6), `scripts/test-analyzer-testnet.mjs`, the `make demo` scenario, `npm run web:analyzer` and `npm run web:testnet` passed.
- **Public site.** [quasitra.pages.dev](https://quasitra.pages.dev/#analyze) serves the Analyze page. Its HTML, scripts, styles and WASM match a local build of `9d9a985` byte for byte.
- **Live run.** `WEB_TEST_URL=https://quasitra.pages.dev/ node scripts/test-web.mjs` passed. Account `CCBCBNZWJW6KFIRPJ5W4ONVQJRXOTBJXVE25X72M2PIENBO4TP75YWKS` was read as Classical (ledger `6473744`), Hybrid (`6473746`) and Post-Quantum (`6473748`). Migrations: Hybrid `d731dde181bb448aa64aba8591c292bc9c32b4158cdfccffc33111fe5cbd69dd` and Post-Quantum `5d23a6976fbf40433547c06930493675d21c95a0e46924885e5c641fc0edd0b7`.
- **Changes.** README now covers the Analyzer; `ANALYZER.md` notes the live page and its expired examples.
- **Open.** The page's QUASITRA example expires at ledger `6512884`, estimated for December 29 at 20:48 UTC-3. The maintainer added the Apache-2.0 license in `53db1e9`.
