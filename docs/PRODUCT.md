# Product

**Same address. Same assets. New keys.** QUASITRA is account-level post-quantum transition infrastructure for treasury teams using or adopting compatible Stellar smart accounts. The target problem is operational continuity: changing which keys approve payments without moving assets solely for migration or changing the identifiers used by compatible integrations. Signing clients still need to support the new mode.

Target use cases: asset managers and fund operators preserve address-based reconciliation, stablecoin treasuries preserve existing contract balances, institutional custodians can test that a copied classical key fails after migration, and financial application developers can build around the persistent contract address. Benefits are hypotheses, with no customer or market validation yet. Institutional policies, multi-account operations and scoped delegation are future work.

P0: custom account, native ML-DSA-65, classical/hybrid/PQ state machine, token transfers, downgrade prevention, real testnet threat lab, reproducible CLI demo, live UI, short recorded demo. P1: cost comparison, richer dashboard. Out of scope: GPU, own crypto, bridge, database, governance, recovery, mainnet, arbitrary policy engine. No claim of production readiness.

Optional product extensions: reproducible verified-source publication through Stellar Registry; bounded operational delegation for institutional payments. Neither is part of the core migration guarantee or required for submission.
