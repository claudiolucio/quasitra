# References
- CAP-0087: https://github.com/stellar/stellar-protocol/blob/master/core/cap-0087.md
- Soroban SDK v30: https://stellar.org/blog/developers/soroban-rust-sdk-v30
- Protocol 30 upgrade: https://stellar.org/blog/developers/bell-protocol-30-upgrade-guide
- SDK auth guide: https://stellar.github.io/js-stellar-sdk/guides/07-contract-auth/
- Composable auth: https://stellar.org/blog/foundation-news/stellars-composable-auth-model
- Examples: https://github.com/stellar/soroban-examples
- Off-chain ML-DSA-65 library used by QUASITRA: https://github.com/paulmillr/noble-post-quantum
- FIPS 204: https://csrc.nist.gov/pubs/fips/204/final
- Hackathon: https://dorahacks.io/hackathon/stellar-hacks-full-orbit
- Rules (owner must verify): https://dorahacks.io/hackathon/stellar-hacks-full-orbit/rules

## On-chain examples and related work

| Reference | How it relates to QUASITRA |
|---|---|
| [Soroban Examples: Simple Account](https://github.com/stellar/soroban-examples/tree/main/simple_account) | Reference for the single-key Ed25519 authorization pattern that QUASITRA uses in Classical mode. |
| [Soroban Examples: ML-DSA Account](https://github.com/stellar/soroban-examples/tree/main/ml_dsa_account) | Related fixed-policy account that verifies ML-DSA-65 on-chain using the same native host primitive. QUASITRA adds two one-way policy transitions. |
| [Stellar Asset Contract](https://developers.stellar.org/docs/tokens/stellar-asset-contract) | The native XLM contract is used directly for the demo’s transfers and balance reads. |
| [Smart Account Kit](https://github.com/stellar/smart-account-kit) | Evaluated but not adopted. Custom post-quantum authorization was not demonstrated through the Kit. |

## Organizer resources (provided 2026-12-15)
See STELLAR_TOOLING.md for prioritized links and setup guidance.
- Full Orbit resources: https://dorahacks.io/hackathon/stellar-hacks-full-orbit/resources
