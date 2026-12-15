# Stellar tooling and organizer references
Source: Full Orbit Resources tab, supplied by project owner on 2026-12-15. Links and versions below are organizer-provided, not independently runtime-tested.

## M0: baseline and agent context
- Protocol 30 Bell; organizer states testnet and mainnet run it. Verify RPC before deploy.
- Stellar CLI 30.0.1; Soroban Rust SDK 30.0.0; JavaScript SDK 17.4.0; Node 22.12 or newer. Pin lockfiles.
- Versions: https://developers.stellar.org/docs/networks/software-versions
- CLI: https://developers.stellar.org/docs/tools/cli
- AI setup: https://developers.stellar.org/docs/build/building-with-ai
- Raven MCP endpoint: https://raven.stellar.org/mcp ; source: https://github.com/stellar-experimental/stellar-raven
- Stellar Skills: https://skills.stellar.org/ ; repo: https://github.com/stellar/stellar-dev-skill
- Docs index: https://developers.stellar.org/llms.txt
Configure according to the actual agent client and official instructions. Do not invent installation commands. If unavailable, use official documentation directly; do not block M1. Never provide private keys to MCP services.

## M1-M3: cryptography and account authorization
- Bell: https://stellar.org/blog/developers/bell-protocol-30-upgrade-guide
- Smart wallets: https://developers.stellar.org/docs/build/guides/contract-accounts/smart-wallets
- Smart Account Kit: https://github.com/stellar/smart-account-kit
- OpenZeppelin: https://developers.stellar.org/docs/tools/openzeppelin-contracts
- Network limits: https://lab.stellar.org/network-limits
- Stellar Lab: https://lab.stellar.org
- Fuzzing: https://developers.stellar.org/docs/build/guides/testing/fuzzing
Do not assume Smart Account Kit supports ML-DSA. Inspect APIs and test actual authorization. Organizer warns client kits lack completed public audit. Testnet only.

## M4-M7: integration and demo
- Scaffold Stellar: https://developers.stellar.org/docs/tools/scaffold-stellar (evaluate, do not replace architecture automatically)
- Relayer: https://developers.stellar.org/docs/tools/openzeppelin-relayer (optional sponsored fees)
- RPC providers: https://developers.stellar.org/docs/data/apis/rpc/providers
- Asset issuance: https://developers.stellar.org/docs/tokens/asset-issuance-stack (verify issuer and flags)
- Ecosystem DB: https://github.com/lumenloop/stellar-ecosystem-db (prior art)

## Stretch goals only
- Registry: https://developers.stellar.org/meetings/2026/11/12
- Delegated auth: https://developers.stellar.org/docs/build/smart-contracts/example-contracts/delegate-auth

## Support
- Telegram: https://t.me/+xbR70co9lYU1YmQx
- Discord: https://discord.gg/stellardev
- FAQ: https://github.com/briwylde08/stellar-hackathon-faq
