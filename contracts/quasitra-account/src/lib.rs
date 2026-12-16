#![no_std]

use soroban_sdk::{
    auth::{Context, CustomAccountInterface},
    contract, contracterror, contractimpl, contracttype,
    crypto::Hash,
    symbol_short, Address, Bytes, BytesN, Env, TryFromVal, Val, Vec,
};

#[contracttype]
enum Key {
    Classical,
    PostQuantum,
    Asset,
    Mode,
}

const CLASSICAL: u32 = 0;
const HYBRID: u32 = 1;
const POST_QUANTUM: u32 = 2;

#[contracttype]
struct HybridSignature {
    classical: BytesN<64>,
    post_quantum: BytesN<3309>,
}

#[contracterror]
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum AccountError {
    UnsupportedContext = 1,
    MissingConfiguration = 2,
    InvalidTransition = 3,
    InvalidSignature = 4,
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
        storage.set(&Key::Mode, &CLASSICAL);
    }

    pub fn mode(env: Env) -> Result<u32, AccountError> {
        env.storage()
            .instance()
            .get(&Key::Mode)
            .ok_or(AccountError::MissingConfiguration)
    }

    pub fn migrate(env: Env, target: u32) -> Result<(), AccountError> {
        if !can_migrate(Self::mode(env.clone())?, target) {
            return Err(AccountError::InvalidTransition);
        }
        env.current_contract_address().require_auth();
        env.storage().instance().set(&Key::Mode, &target);
        Ok(())
    }
}

fn can_migrate(current: u32, target: u32) -> bool {
    matches!(
        (current, target),
        (CLASSICAL, HYBRID) | (HYBRID, POST_QUANTUM)
    )
}

#[contractimpl]
impl CustomAccountInterface for QuasitraAccount {
    type Signature = Val;
    type Error = AccountError;

    fn __check_auth(
        env: Env,
        signature_payload: Hash<32>,
        signature: Self::Signature,
        contexts: Vec<Context>,
    ) -> Result<(), Self::Error> {
        let storage = env.storage().instance();
        if contexts.len() != 1 {
            return Err(AccountError::UnsupportedContext);
        }
        let Some(Context::Contract(call)) = contexts.get(0) else {
            return Err(AccountError::UnsupportedContext);
        };
        let account = env.current_contract_address();
        let mode = Self::mode(env.clone())?;
        let signature_policy =
            if call.contract == account && call.fn_name == symbol_short!("migrate") {
                if call.args.len() != 1 || !can_migrate(mode, argument(&env, &call.args)?) {
                    return Err(AccountError::InvalidTransition);
                }
                HYBRID
            } else {
                let asset: Address = storage
                    .get(&Key::Asset)
                    .ok_or(AccountError::MissingConfiguration)?;
                if call.contract != asset
                    || call.fn_name != symbol_short!("transfer")
                    || call.args.len() != 3
                    || argument::<Address>(&env, &call.args)? != account
                {
                    return Err(AccountError::UnsupportedContext);
                }
                mode
            };

        let payload: Bytes = signature_payload.into();
        match signature_policy {
            CLASSICAL => verify_classical(&env, &payload, &decode_signature(&env, &signature)?),
            HYBRID => {
                let signature: HybridSignature = decode_signature(&env, &signature)?;
                verify_classical(&env, &payload, &signature.classical)?;
                verify_pq(&env, &payload, &signature.post_quantum)
            }
            POST_QUANTUM => verify_pq(&env, &payload, &decode_signature(&env, &signature)?),
            _ => Err(AccountError::MissingConfiguration),
        }
    }
}

fn argument<T: TryFromVal<Env, Val>>(env: &Env, args: &Vec<Val>) -> Result<T, AccountError> {
    let value = args.get(0).ok_or(AccountError::UnsupportedContext)?;
    T::try_from_val(env, &value).map_err(|_| AccountError::UnsupportedContext)
}

fn decode_signature<T: TryFromVal<Env, Val>>(env: &Env, val: &Val) -> Result<T, AccountError> {
    T::try_from_val(env, val).map_err(|_| AccountError::InvalidSignature)
}

fn verify_classical(
    env: &Env,
    payload: &Bytes,
    signature: &BytesN<64>,
) -> Result<(), AccountError> {
    let key = env
        .storage()
        .instance()
        .get(&Key::Classical)
        .ok_or(AccountError::MissingConfiguration)?;
    env.crypto().ed25519_verify(&key, payload, signature);
    Ok(())
}

fn verify_pq(env: &Env, payload: &Bytes, signature: &BytesN<3309>) -> Result<(), AccountError> {
    let key = env
        .storage()
        .instance()
        .get(&Key::PostQuantum)
        .ok_or(AccountError::MissingConfiguration)?;
    env.crypto()
        .ml_dsa_65_verify(&key, payload, signature, &Bytes::new(env));
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn transitions_only_advance_one_supported_mode() {
        for current in [0, 1, 2, 3, u32::MAX] {
            for target in [0, 1, 2, 3, u32::MAX] {
                assert_eq!(
                    can_migrate(current, target),
                    current < 2 && target == current + 1
                );
            }
        }
    }
}
