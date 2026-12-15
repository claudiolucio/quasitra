# Security invariants
1. Only constructor sets signer keys; initialization cannot be repeated. No admin, upgrade, rotation or recovery bypass.
2. Classical -> Hybrid requires valid Ed25519 AND registered ML-DSA; Hybrid -> PQ requires both; all other transitions rejected.
3. Transfers require Ed25519 in Classical, both in Hybrid, ML-DSA in PQ. Missing, wrong-key, malformed, altered signatures fail closed.
4. Authorization binds network, invocation tree, arguments, nonce and expiration using host-defined payload. Verify replay, expired auth, changed recipient/amount and nested/mixed calls.
5. Address and balance unchanged across migration itself; token balances are authoritative. A failed attempt cannot mutate protected state or transfer assets.
6. No mock auth in security acceptance tests; use real signatures and testnet RPC enforcement simulation. Distinguish simulation rejection from submitted/confirmed transaction failure; never fabricate hashes for rejected simulations.
7. Fee payer cannot spend treasury funds without valid custody authorization. Demo reset deploys a fresh account, never downgrades one.

These invariants apply unchanged to the core account. Any delegated variant must satisfy the additional restricted authorization invariants in STRETCH_GOALS.md and must never be represented as fully PQ-protected if classical delegation remains active.
