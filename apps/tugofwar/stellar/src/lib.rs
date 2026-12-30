//! Stellar home contract for Tug-of-War: holds the single shared `arena` record,
//! lends it to a Flyby session for parallel pulls, and enforces monotonic rules.
#![no_std]

use flyby_stellar::{record, HubClient};
use soroban_sdk::{
    contract, contracterror, contractimpl, contracttype, Address, Bytes, BytesN, Env,
};

pub mod record;
use record::Arena;

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq)]
pub enum Error {
    BadState = 1,
    NotAllowed = 2,
    GoesDown = 3,
    /// The arena is already delegated to a session.
    Open = 4,
}

#[contracttype]
enum Key {
    Hub,
    Owner,
    /// The operator and the contract on its session that runs the arena.
    Session,
    Arena,
}

#[contract]
pub struct TugOfWar;

#[contractimpl]
impl TugOfWar {
    pub fn __constructor(env: Env, hub: Address, owner: Address) {
        env.storage().instance().set(&Key::Hub, &hub);
        env.storage().instance().set(&Key::Owner, &owner);
    }

    /// Hands the shared arena record to a Flyby session.
    pub fn open(env: Env, operator: u32, engine_app: BytesN<32>) -> Result<u64, Error> {
        only_owner(&env);
        let hub = hub(&env);
        let app = env.current_contract_address();
        let key = arena_key(&env);
        if hub.record(&app, &key).is_some() {
            return Err(Error::Open);
        }
        env.storage()
            .instance()
            .set(&Key::Session, &(operator, engine_app.clone()));
        let state = stored(&env).to_state(&env);
        Ok(hub.delegate_checked(
            &app,
            &key,
            &state,
            &operator,
            &engine_app,
            &Bytes::new(&env),
        ))
    }

    /// Requests that the session return the shared arena record home.
    pub fn close(env: Env) -> u32 {
        only_owner(&env);
        hub(&env).request_undelegation(&env.current_contract_address(), &arena_key(&env))
    }

    /// Reclaims the last committed arena state if a session does not answer `close`.
    pub fn rollback(env: Env) -> Result<Arena, Error> {
        only_owner(&env);
        let state = hub(&env).rollback(&env.current_contract_address(), &arena_key(&env));
        let arena = decode(&state)?;
        env.storage().instance().set(&Key::Arena, &arena);
        Ok(arena)
    }

    /// The arena on Stellar: the last committed state while on a session, else stored state.
    pub fn arena(env: Env) -> Result<Arena, Error> {
        let key = arena_key(&env);
        match hub(&env).record(&env.current_contract_address(), &key) {
            Some(record) => decode(&record.state),
            None => Ok(stored(&env)),
        }
    }

    /// Monotonicity rules enforced by Stellar on every commit and undelegation.
    /// Does not call `extend_ttl` because the hub operator pays for commits.
    pub fn flyby_check(_env: Env, _key: Bytes, old: Bytes, new: Bytes) -> Result<(), Error> {
        let old = decode(&old)?;
        let new = decode(&new)?;
        if new.total_pulls < old.total_pulls
            || new.round < old.round
            || new.cyan_wins < old.cyan_wins
            || new.ember_wins < old.ember_wins
        {
            return Err(Error::GoesDown);
        }
        Ok(())
    }

    /// Saves the returned arena state when undelegated by the hub.
    /// Does not call `extend_ttl`.
    pub fn flyby_undelegate(env: Env, key: Bytes, state: Bytes) -> Result<(), Error> {
        only_hub(&env);
        if key != arena_key(&env) {
            return Err(Error::BadState);
        }
        let arena = decode(&state)?;
        env.storage().instance().set(&Key::Arena, &arena);
        Ok(())
    }
}

fn arena_key(env: &Env) -> Bytes {
    Bytes::from_slice(env, b"arena")
}

fn only_owner(env: &Env) {
    let owner: Address = env.storage().instance().get(&Key::Owner).unwrap();
    owner.require_auth();
}

/// For hub callbacks: intentionally omits `extend_ttl` so commits stay cheap for operators.
fn only_hub(env: &Env) {
    let hub: Address = env.storage().instance().get(&Key::Hub).unwrap();
    hub.require_auth();
}

fn hub(env: &Env) -> HubClient<'_> {
    let storage = env.storage().instance();
    // Stellar archives a contract nobody renews: extend instance TTL by 30 days on user calls.
    storage.extend_ttl(518_400 / 2, 518_400);
    let address: Address = storage.get(&Key::Hub).unwrap();
    HubClient::new(env, &address)
}

fn stored(env: &Env) -> Arena {
    env.storage()
        .instance()
        .get(&Key::Arena)
        .unwrap_or_else(Arena::new)
}

fn decode(state: &Bytes) -> Result<Arena, Error> {
    Arena::from_state(state).ok_or(Error::BadState)
}

#[cfg(test)]
mod test;
