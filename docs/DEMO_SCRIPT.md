# Submission pitch and demo narration

**One line:** QUASITRA lets compatible Stellar smart accounts transition from Ed25519 to hybrid to ML-DSA-65 authorization without changing their address or transferring their assets during migration.

**Pitch:** Custody addresses connect asset managers and treasury operators to payment, allowlist, and reconciliation systems. QUASITRA demonstrates a way to keep that identity while changing its signing policy. The Soroban contract enforces two irreversible transitions, each requiring both registered keys over the same host authorization digest. In the live Threat Lab, a copied Ed25519 key spends in Classical mode, fails in Hybrid mode, and cannot turn the old policy back on. The new key alone can then authorize a payment. It runs on Stellar Protocol 30 Testnet and is independently reproducible with `make demo`.

**Submission links:** [Repository](https://github.com/claudiolucio/quasitra) · [Threat Lab](https://quasitra.pages.dev/#demo) · [Execution evidence](STATUS.md). The repository is licensed under [Apache-2.0](../LICENSE). Do not submit before the maintainer confirms eligibility under the [official rules](https://dorahacks.io/hackathon/stellar-hacks-full-orbit/rules).

## English narration

Each shot is taken from a real browser run of the public Testnet demo. The edited walkthrough uses screenshots of the actual application states and synthetic English narration; it is not a real-time performance benchmark.

### 01-project

QUASITRA is post-quantum transition infrastructure for Stellar smart accounts. Financial systems can depend on a treasury address for years. Replacing that address just to change a signature scheme can disrupt payments, reconciliation, and custody workflows.

### 02-account

The Threat Lab creates a disposable treasury on Stellar Testnet. Here is its contract address, its starting balance of two test lumens, and the Classical authorization rule. All the keys were generated in the browser.

### 03-classical

Suppose someone copies the original key. In Classical mode, the original Ed twenty-five five nineteen signature is sufficient. The Testnet confirms the payment, and two tenths of a lumen leave the treasury.

### 04-hybrid

Now the owner uses both registered keys to activate Hybrid. This changes the account policy. The address stays exactly the same, and the balance is still one point eight test lumens.

### 05-copied-key

We repeat the copied-key attempt in Hybrid mode. Testnet rejects the operation in simulation because the copied key cannot supply the post-quantum signature. No transaction is submitted, and the treasury balance does not change.

### 06-downgrade

We also try to restore the old rule. The contract rejects the downgrade in simulation. Only the next mode is permitted, and an allowed transition requires both keys.

### 07-post-quantum

Both registered keys now authorize the final transition. This treasury still has the same address and balance. From this point on, spending requires only its ML D S A sixty-five key.

### 08-payment

This payment confirms with only post-quantum custody authorization. A separate Ed twenty-five five nineteen account still pays the network fee. The account migrated, not the network. Same address. Same assets. New keys.
