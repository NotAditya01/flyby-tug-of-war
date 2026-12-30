//! Session tests for Tug-of-War: parallel pulls, round settlement, and Stellar commits.

use ::tugofwar::{Config, PullEvent, RoundEvent, TugOfWarClient, TugOfWarError, record::Arena};
use flyby_engine::*;
use thruput_sdk::*;

const HOME: StellarAddress = StellarAddress::Contract([7; 32]);

fn who(name: &str) -> ContractAddress {
    ContractAddress::named(name)
}

fn port() -> FlybyPortClient {
    FlybyPortClient::new(&who("port"))
}

fn tug() -> TugOfWarClient {
    TugOfWarClient::new(&who("tugofwar"))
}

fn arena_key() -> Key {
    b"arena".as_slice().try_into().unwrap()
}

struct Session(TestEnvironmentHandle);

impl Session {
    fn new() -> Self {
        let env = TestEnvironment::no_cost();
        flyby_port::register_mock_contract(&env).deploy_contract_to(&who("port"));
        ::tugofwar::register_mock_contract(&env).deploy_contract_to(&who("tugofwar"));
        let s = Session(env);
        s.run("operator", || {
            port().initialize(&who("operator"));
            tug().initialize(&Config {
                port: Address::new(who("port")),
                home: HOME,
                tasks: Address::new(who("tasks")),
            });
        })
        .assert_success();
        s.next_block();
        s
    }

    fn run<R: xdr::WriteXDR + 'static>(
        &self,
        caller: &str,
        f: impl FnOnce() -> R + std::panic::UnwindSafe + 'static,
    ) -> TransactResult {
        self.0.transact(|tx| tx.call(&who(caller)).run(f))
    }

    fn next_block(&self) {
        self.0.advance_block();
    }

    fn receive(&self, arrival: u64, app: StellarAddress, arena: Arena) -> TransactResult {
        self.run("operator", move || {
            let state = arena.to_state();
            port().receive(arrival, &who("tugofwar"), &app, arena_key(), state, Data::default())
        })
    }

    fn pull(&self, caller: &str, team: u32, power: u64) -> TransactResult {
        self.run(caller, move || tug().pull(1, team, power))
    }

    fn arena(&self) -> Option<Arena> {
        self.run("viewer", || tug().arena(1)).assert_return_as()
    }
}

fn committed_arenas(result: &TransactResult) -> Vec<(u64, u64, Arena, bool)> {
    let mut state: Vec<u8> = result
        .filter_events::<StateEvent>(&who("port"))
        .iter()
        .flat_map(|e| e.payload().part.as_slice().to_vec())
        .collect();
    result
        .filter_events::<CommitEvent>(&who("port"))
        .iter()
        .map(|e| {
            let c = e.payload();
            assert_eq!(c.app, HOME);
            state.extend_from_slice(c.state.as_slice());
            let raw = std::mem::take(&mut state);
            let st: State = raw.as_slice().try_into().unwrap();
            let id = e.topic(1).unwrap().as_ref()[24..].try_into().unwrap();
            (
                u64::from_be_bytes(id),
                c.number,
                Arena::from_state(&st).unwrap(),
                c.release,
            )
        })
        .collect()
}

#[test]
fn parallel_pulls_in_same_block_do_not_conflict() {
    let s = Session::new();
    assert_eq!(s.arena(), None);
    s.receive(1, HOME, Arena::new()).assert_success();
    s.next_block();

    // Both teams pull simultaneously across multiple players in a single block.
    let callers = ["alice", "bob", "carol", "dave", "eve", "frank"];
    for (i, caller) in callers.iter().enumerate() {
        let team = (i % 2) as u32;
        let power = (i as u64 % 3) + 1;
        let r = s.pull(caller, team, power);
        r.assert_success();
        let events = r.filter_events::<PullEvent>(&who("tugofwar"));
        assert_eq!(events.len(), 1);
        let e = events[0].payload();
        assert_eq!((e.team, e.power), (team, power));
    }
    s.next_block();

    // Cyan: alice(1) + carol(3) + eve(2) = 6; Ember: bob(2) + dave(1) + frank(3) = 6.
    assert_eq!(
        s.arena(),
        Some(Arena {
            cyan_pulls: 6,
            ember_pulls: 6,
            cyan_wins: 0,
            ember_wins: 0,
            round: 1,
            total_pulls: 12,
        })
    );

    let saved = s.run("alice", || tug().commit(1));
    saved.assert_success();
    assert_eq!(
        committed_arenas(&saved),
        [(
            1,
            1,
            Arena {
                cyan_pulls: 6,
                ember_pulls: 6,
                cyan_wins: 0,
                ember_wins: 0,
                round: 1,
                total_pulls: 12,
            },
            false,
        )]
    );
}

#[test]
fn power_is_clamped_and_invalid_team_rejected() {
    let s = Session::new();
    s.receive(1, HOME, Arena::new()).assert_success();
    s.next_block();

    let bad = s.pull("alice", 2, 1);
    assert_eq!(bad.assert_abort_as::<TugOfWarError>(), TugOfWarError::BadTeam);

    let low = s.pull("alice", 0, 0);
    low.assert_success();
    assert_eq!(low.filter_events::<PullEvent>(&who("tugofwar"))[0].payload().power, 1);

    let high = s.pull("bob", 1, 99);
    high.assert_success();
    assert_eq!(high.filter_events::<PullEvent>(&who("tugofwar"))[0].payload().power, 5);
    s.next_block();

    assert_eq!(
        s.arena(),
        Some(Arena {
            cyan_pulls: 1,
            ember_pulls: 5,
            cyan_wins: 0,
            ember_wins: 0,
            round: 1,
            total_pulls: 6,
        })
    );
}

#[test]
fn rounds_settle_on_lead_or_total_pulls_and_commit_to_stellar() {
    let s = Session::new();
    s.receive(1, HOME, Arena::new()).assert_success();
    s.next_block();

    // Not ready at 0-0.
    let early = s.run("alice", || tug().settle_round(1));
    assert_eq!(
        early.assert_abort_as::<TugOfWarError>(),
        TugOfWarError::RoundNotReady
    );
    s.next_block();

    // Round 1: Cyan wins by lead == 25.
    for _ in 0..5 {
        s.pull("alice", 0, 5).assert_success();
    }
    s.next_block();

    let r1 = s.run("alice", || tug().settle_round(1));
    r1.assert_success();
    let re1 = r1.filter_events::<RoundEvent>(&who("tugofwar"));
    assert_eq!(re1.len(), 1);
    let e1 = re1[0].payload();
    assert_eq!((e1.round, e1.winner, e1.cyan_pulls, e1.ember_pulls), (1, 0, 25, 0));
    assert_eq!(
        committed_arenas(&r1),
        [(
            1,
            1,
            Arena {
                cyan_pulls: 0,
                ember_pulls: 0,
                cyan_wins: 1,
                ember_wins: 0,
                round: 2,
                total_pulls: 25,
            },
            false,
        )]
    );
    s.next_block();

    // Round 2: Tie at 20-20 (combined pulls == 40).
    for _ in 0..4 {
        s.pull("alice", 0, 5).assert_success();
        s.pull("bob", 1, 5).assert_success();
    }
    s.next_block();

    let r2 = s.run("bob", || tug().settle_round(1));
    r2.assert_success();
    let ev2 = r2.filter_events::<RoundEvent>(&who("tugofwar"));
    let e2 = ev2[0].payload();
    assert_eq!((e2.round, e2.winner, e2.cyan_pulls, e2.ember_pulls), (2, 2, 20, 20));
    s.next_block();

    // Round 3: Ember wins by lead == 25.
    for _ in 0..5 {
        s.pull("bob", 1, 5).assert_success();
    }
    s.next_block();

    let r3 = s.run("bob", || tug().settle_round(1));
    r3.assert_success();
    let ev3 = r3.filter_events::<RoundEvent>(&who("tugofwar"));
    let e3 = ev3[0].payload();
    assert_eq!((e3.round, e3.winner, e3.cyan_pulls, e3.ember_pulls), (3, 1, 0, 25));
    assert_eq!(
        committed_arenas(&r3),
        [(
            1,
            3,
            Arena {
                cyan_pulls: 0,
                ember_pulls: 0,
                cyan_wins: 1,
                ember_wins: 1,
                round: 4,
                total_pulls: 90,
            },
            false,
        )]
    );
}

#[test]
fn pull_in_commit_block_is_not_dropped() {
    for pull_first in [true, false] {
        let s = Session::new();
        s.receive(1, HOME, Arena::new()).assert_success();
        s.next_block();
        if pull_first {
            s.pull("alice", 0, 3).assert_success();
            assert!(!s.run("alice", || tug().commit(1)).is_success());
        } else {
            let c = s.run("alice", || tug().commit(1));
            c.assert_success();
            assert_eq!(committed_arenas(&c)[0].2.total_pulls, 0);
            assert!(!s.pull("alice", 0, 3).is_success());
        }
    }
}

#[test]
fn only_operator_releases_and_closes_delegation() {
    let s = Session::new();
    let stranger = StellarAddress::Contract([9; 32]);
    assert_eq!(
        s.receive(1, stranger, Arena::new()).assert_abort_as::<TugOfWarError>(),
        TugOfWarError::Stranger
    );
    s.next_block();

    s.receive(1, HOME, Arena::new()).assert_success();
    s.next_block();
    s.pull("alice", 0, 4).assert_success();
    s.next_block();

    let bad_rel = s.run("alice", || FlybyAppClient::new(&who("tugofwar")).flyby_release(1));
    assert_eq!(
        bad_rel.assert_abort_as::<TugOfWarError>(),
        TugOfWarError::NotAllowed
    );
    s.next_block();

    let rel = s.run("operator", || FlybyAppClient::new(&who("tugofwar")).flyby_release(1));
    rel.assert_success();
    assert_eq!(
        committed_arenas(&rel),
        [(
            1,
            1,
            Arena {
                cyan_pulls: 4,
                ember_pulls: 0,
                cyan_wins: 0,
                ember_wins: 0,
                round: 1,
                total_pulls: 4,
            },
            true,
        )]
    );
    s.next_block();

    assert_eq!(s.arena(), None);
    assert_eq!(
        s.pull("alice", 0, 1).assert_abort_as::<TugOfWarError>(),
        TugOfWarError::NotHere
    );
    assert_eq!(
        s.run("alice", || tug().commit(1)).assert_abort_as::<TugOfWarError>(),
        TugOfWarError::NotHere
    );
}
