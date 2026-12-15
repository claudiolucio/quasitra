# Optional extensions

Core migration, real testnet demo, security tests and submission always take priority. No feature is considered done without evidence. Official resource links and exact APIs must be verified before implementation.

## S1 — Stellar Registry (preferred)
- Verify Registry availability, testnet support and source verification workflow from official resources.
- Pin compiler, CLI and dependencies; document reproducible build and WASM hash.
- Publish the exact deployed artifact if supported; record Registry link, contract ID and verification status. Compare local and deployed code hashes.
- If unavailable, publish build instructions and hashes only; never claim verified Registry status.
- Acceptance: independent clean checkout reproduces the artifact (or limitations documented); verified source link resolves if published. Budget: 2–4 hours, planning estimate.

## S2 — Restricted operational authorization (experimental)
- Verify delegated auth semantics and compatibility with custom accounts before implementation. Separate branch/contract variant, disabled by default. Do not alter core P0 policy.
- Permit only explicit token transfer contexts, allowlisted token and recipient, positive integer amount and cumulative fixed-window cap. Reject unknown or mixed invocation trees unless every context is explicitly proven safe. No generic calls or delegation chains.
- Policy creation, revocation, cap changes and signer changes require full current treasury authorization plus PQ authorization; no delegated administrative permissions. Disable classical delegation on entering PostQuantum mode.
- Use atomic on-chain accounting for cumulative spend; verify rollback, expiration, replay, window boundary, multiple operations and concurrent transactions. Disclose fixed-window boundary bursts. No claims of a rolling daily limit unless implemented.
- A compromised classical delegate can spend its permitted allowance in the enabled mode; disclose this clearly. Prefer isolated operating funds where feasible. Never claim all funds are quantum-safe while classical delegation remains active.
- Acceptance: valid limited transfer succeeds; wrong token, recipient, overspend, expired or revoked delegation, nested bypass, admin mutation and post-PQ classical delegation fail. Verify on testnet with real authorization; record evidence and limitations. Budget: 6–12+ hours, planning estimate; cut if risky.
