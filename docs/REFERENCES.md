# References
- CAP-0087: https://github.com/stellar/stellar-protocol/blob/master/core/cap-0087.md
- Soroban SDK v30: https://stellar.org/blog/developers/soroban-rust-sdk-v30
- Protocol 30 upgrade: https://stellar.org/blog/developers/bell-protocol-30-upgrade-guide
- SDK auth guide: https://stellar.github.io/js-stellar-sdk/guides/07-contract-auth/
- Composable auth: https://stellar.org/blog/foundation-news/stellars-composable-auth-model
- Examples: https://github.com/stellar/soroban-examples
- Off-chain ML-DSA-65 library used by QUASITRA: https://github.com/paulmillr/noble-post-quantum
- FIPS 204: https://doi.org/10.6028/NIST.FIPS.204
- Hackathon: https://dorahacks.io/hackathon/stellar-hacks-full-orbit
- Rules and judging: https://dorahacks.io/hackathon/stellar-hacks-full-orbit/rules
- Organizer 2026 ecosystem figures and submission requirements: https://dorahacks.io/hackathon/stellar-hacks-full-orbit/detail

## On-chain examples and related work

| Reference | How it relates to QUASITRA |
|---|---|
| [Soroban Examples: Simple Account](https://github.com/stellar/soroban-examples/tree/main/simple_account) | Reference for the single-key Ed25519 authorization pattern that QUASITRA uses in Classical mode. |
| [Soroban Examples: ML-DSA Account](https://github.com/stellar/soroban-examples/tree/main/ml_dsa_account) | Related fixed-policy account that verifies ML-DSA-65 on-chain using the same native host primitive. QUASITRA adds two one-way policy transitions. |
| [Stellar Asset Contract](https://developers.stellar.org/docs/tokens/stellar-asset-contract) | The native XLM contract is used directly for the demo’s transfers and balance reads. |
| [Smart Account Kit](https://github.com/stellar/smart-account-kit) | Evaluated but not adopted. Custom post-quantum authorization was not demonstrated through the Kit. |

## Post-quantum signatures on other chains (December 2026)

This comparison looks at enforcement scope (account, application, or protocol), whether adoption is optional or native, and deployment maturity. These projects provide ecosystem context; they are not dependencies of QUASITRA.

| Network | Example and scope |
|---|---|
| [Algorand Foundation: How Algorand uses post-quantum signatures](https://algorand.co/blog/how-algorand-uses-post-quantum-signatures) | Opt-in native Falcon-1024 accounts live on Mainnet since the v5.0.0 upgrade in August 2026. Falcon-signed State Proofs are a separate application of the algorithm. |
| [QRL: Wallet overview](https://docs.theqrl.org/use/wallet/overview/) | QRL uses hash-based XMSS for native transaction signatures. It is a post-quantum-native design rather than a migration from classical account signatures. |
| [Solana Foundation: December 14 post-quantum update](https://solana.com/news/post-quantum-update-december-14) | The Foundation reports a working Falcon-512 implementation in the Squads application on Mainnet, alongside separate experimental protocol work. Application support does not mean Solana's protocol signatures have migrated. |
| [Ethereum: Preparing Ethereum for quantum computers](https://ethereum.org/roadmap/security/quantum-resistance/) | Account signature agility and post-quantum signing are in testing and on the roadmap. Not treated as an existing Mainnet feature. |

QUASITRA studies an account-level migration on Stellar Testnet: a smart account starts with its classical key, requires both keys during migration, and ends with post-quantum authorization. The address and balance are preserved across the migrations; the transaction fee payer continues using Ed25519. See the [recorded experiment](STATUS.md#m3--irreversible-signer-migration-on-testnet).

## Organizer resources (provided 2026-12-15)
See STELLAR_TOOLING.md for prioritized links and setup guidance.
- Full Orbit resources: https://dorahacks.io/hackathon/stellar-hacks-full-orbit/resources
