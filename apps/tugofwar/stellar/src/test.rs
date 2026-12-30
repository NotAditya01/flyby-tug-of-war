extern crate std;

use super::*;
use flyby_hub::testutils::TestHub;
use soroban_sdk::testutils::{storage::Instance as _, Address as _, Ledger as _};

fn world() -> (Env, TestHub, TugOfWarClient<'static>, BytesN<32>) {
    let chain = Env::default();
    chain.mock_all_auths();
    let hub = TestHub::new(&chain);
    let owner = Address::generate(&chain);
    let app = chain.register(TugOfWar, (hub.hub.address.clone(), owner));
    let client = TugOfWarClient::new(&chain, &app);
    let engine_app = BytesN::from_array(&chain, &[9; 32]);
    (chain, hub, client, engine_app)
}

fn state_of(chain: &Env, arena: Arena) -> Bytes {
    arena.to_state(chain)
}

#[test]
fn arena_goes_out_commits_and_comes_home() {
    let (chain, hub, app, engine_app) = world();
    let key = arena_key(&chain);
    assert_eq!(app.arena(), Arena::new());

    let id = app.open(&hub.operator, &engine_app);
    assert_eq!(app.try_open(&hub.operator, &engine_app), Err(Ok(Error::Open)));

    let mid = Arena {
        cyan_pulls: 14,
        ember_pulls: 6,
        cyan_wins: 0,
        ember_wins: 0,
        round: 1,
        total_pulls: 20,
    };
    assert!(hub.commit(&app.address, &key, id, 1, &state_of(&chain, mid.clone()), false, None));
    assert_eq!(app.arena(), mid);

    let settled = Arena {
        cyan_pulls: 0,
        ember_pulls: 0,
        cyan_wins: 1,
        ember_wins: 0,
        round: 2,
        total_pulls: 25,
    };
    assert!(hub.commit(&app.address, &key, id, 2, &state_of(&chain, settled.clone()), true, None));
    assert_eq!(app.arena(), settled);

    // Can be opened again once home.
    let id2 = app.open(&hub.operator, &engine_app);
    assert_ne!(id, id2);
}

#[test]
fn regressive_or_corrupt_commits_are_refused() {
    let (chain, hub, app, engine_app) = world();
    let key = arena_key(&chain);
    let id = app.open(&hub.operator, &engine_app);

    let good = Arena {
        cyan_pulls: 0,
        ember_pulls: 0,
        cyan_wins: 1,
        ember_wins: 2,
        round: 4,
        total_pulls: 100,
    };
    assert!(hub.commit(&app.address, &key, id, 1, &state_of(&chain, good.clone()), false, None));

    let bad_states = [
        Arena { total_pulls: 99, ..good.clone() },
        Arena { round: 3, ..good.clone() },
        Arena { cyan_wins: 0, ..good.clone() },
        Arena { ember_wins: 1, ..good.clone() },
    ];
    for bad in bad_states {
        for home in [false, true] {
            assert!(!hub.commit(&app.address, &key, id, 2, &state_of(&chain, bad.clone()), home, None));
        }
    }
    assert!(!hub.commit(&app.address, &key, id, 2, &Bytes::from_array(&chain, &[0; 7]), false, None));
    assert_eq!(app.arena(), good);

    let ready = app.close();
    chain.ledger().set_sequence_number(ready);
    assert_eq!(app.rollback(), good);
}

#[test]
fn only_the_hub_brings_the_arena_home() {
    let (chain, _, app, _) = world();
    chain.set_auths(&[]);
    let forged = Arena {
        cyan_pulls: 0,
        ember_pulls: 0,
        cyan_wins: 9,
        ember_wins: 0,
        round: 10,
        total_pulls: 250,
    };
    let res = app.try_flyby_undelegate(&arena_key(&chain), &state_of(&chain, forged));
    assert!(res.is_err());
    assert_eq!(app.arena(), Arena::new());
}

#[test]
fn hub_callbacks_do_not_extend_instance_ttl() {
    let (chain, hub, app, engine_app) = world();
    let key = arena_key(&chain);
    let id = app.open(&hub.operator, &engine_app);
    let lives = || chain.as_contract(&app.address, || chain.storage().instance().get_ttl());

    chain.ledger().with_mut(|l| {
        l.min_persistent_entry_ttl = 518_400;
        l.sequence_number += 400_000;
    });
    let left = lives();
    assert!(left < 518_400 / 2);

    let a1 = Arena {
        cyan_pulls: 5,
        ember_pulls: 3,
        cyan_wins: 0,
        ember_wins: 0,
        round: 1,
        total_pulls: 8,
    };
    let a2 = Arena {
        cyan_pulls: 0,
        ember_pulls: 0,
        cyan_wins: 1,
        ember_wins: 0,
        round: 2,
        total_pulls: 25,
    };
    assert!(hub.commit(&app.address, &key, id, 1, &state_of(&chain, a1), false, None));
    assert!(hub.commit(&app.address, &key, id, 2, &state_of(&chain, a2), true, None));
    assert_eq!(lives(), left);
}
