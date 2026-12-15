#![no_std]

use soroban_sdk::{contract, contractimpl, Bytes, BytesN, Env};

#[contract]
pub struct MlDsaVerifier;

#[contractimpl]
impl MlDsaVerifier {
    pub fn verify(
        env: Env,
        public_key: BytesN<1952>,
        message: Bytes,
        signature: BytesN<3309>,
    ) -> bool {
        // Pure FIPS 204 ML-DSA with an empty context. Invalid signatures trap.
        env.crypto()
            .ml_dsa_65_verify(&public_key, &message, &signature, &Bytes::new(&env));
        true
    }
}
