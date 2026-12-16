#![no_std]

use soroban_sdk::{
    auth::{Context, CustomAccountInterface},
    contract, contracterror, contractimpl, contracttype,
    crypto::Hash,
    symbol_short, Address, Bytes, BytesN, Env, TryFromVal, Vec,
};

#[contracttype]
enum Key {
    Classical,
    PostQuantum,
    Asset,
}

#[contracterror]
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum AccountError {
    UnsupportedContext = 1,
    MissingConfiguration = 2,
}

#[contract]
pub struct QuasitraAccount;

#[contractimpl]
impl QuasitraAccount {
    pub fn __constructor(
        env: Env,
        classical_key: BytesN<32>,
        pq_key: BytesN<1952>,
        pq_proof: BytesN<3309>,
        asset: Address,
    ) {
        // This proof binds the PQ key to the initial classical signer on this network.
        // It is separate from the host's transaction authorization payload.
        let mut proof_message = Bytes::from_slice(&env, b"QUASITRA/REGISTER-PQ/v1");
        proof_message.extend_from_array(&env.ledger().network_id().to_array());
        proof_message.extend_from_array(&classical_key.to_array());
        env.crypto()
            .ml_dsa_65_verify(&pq_key, &proof_message, &pq_proof, &Bytes::new(&env));

        let storage = env.storage().instance();
        storage.set(&Key::Classical, &classical_key);
        storage.set(&Key::PostQuantum, &pq_key);
        storage.set(&Key::Asset, &asset);
    }
}

#[contractimpl]
impl CustomAccountInterface for QuasitraAccount {
    type Signature = BytesN<64>;
    type Error = AccountError;

    fn __check_auth(
        env: Env,
        signature_payload: Hash<32>,
        signature: Self::Signature,
        contexts: Vec<Context>,
    ) -> Result<(), Self::Error> {
        let storage = env.storage().instance();
        let asset: Address = storage
            .get(&Key::Asset)
            .ok_or(AccountError::MissingConfiguration)?;
        if contexts.len() != 1 {
            return Err(AccountError::UnsupportedContext);
        }
        let Some(Context::Contract(transfer)) = contexts.get(0) else {
            return Err(AccountError::UnsupportedContext);
        };
        if transfer.contract != asset
            || transfer.fn_name != symbol_short!("transfer")
            || transfer.args.len() != 3
        {
            return Err(AccountError::UnsupportedContext);
        }
        let owner = transfer
            .args
            .get(0)
            .ok_or(AccountError::UnsupportedContext)?;
        let owner =
            Address::try_from_val(&env, &owner).map_err(|_| AccountError::UnsupportedContext)?;
        if owner != env.current_contract_address() {
            return Err(AccountError::UnsupportedContext);
        }

        let classical_key = storage
            .get(&Key::Classical)
            .ok_or(AccountError::MissingConfiguration)?;
        env.crypto()
            .ed25519_verify(&classical_key, &signature_payload.into(), &signature);
        Ok(())
    }
}
