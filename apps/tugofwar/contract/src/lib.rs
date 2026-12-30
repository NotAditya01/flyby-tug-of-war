//! Session half of Tug-of-War on Project Thruput. Its Stellar half is `apps/tugofwar/stellar`.
#![cfg_attr(not(feature = "dev"), no_std)]

use flyby_engine::*;
use thruput_sdk::storage::{Deletable, Map, Node, Value};
use thruput_sdk::*;

#[path = "../../stellar/src/record.rs"]
pub mod record;
use record::Arena;

thruput_sdk::declare_mock_contract!();

const LEAD_TO_SETTLE: u64 = 25;
const TOTAL_TO_SETTLE: u64 = 40;

#[contract_exception]
pub enum TugOfWarError {
    AlreadyInitialized = 1,
    /// The record came from a contract other than Tug-of-War on Stellar.
    Stranger = 2,
    NotAllowed = 3,
    NotHere = 4,
    BadState = 5,
    BadTeam = 6,
    RoundNotReady = 7,
}

#[contract_type]
#[cfg_attr(feature = "dev", derive(Debug))]
pub struct Config {
    pub port: Address<FlybyPortClient>,
    /// The Tug-of-War contract on Stellar.
    pub home: StellarAddress,
    pub tasks: Address<FlybyTasksClient>,
}

#[derive(Event, Clone, Debug)]
pub struct PullEvent {
    #[topic]
    pub delegation: u64,
    pub team: u32,
    pub power: u64,
}

#[derive(Event, Clone, Debug)]
pub struct RoundEvent {
    #[topic]
    pub delegation: u64,
    pub round: u64,
    pub winner: u32,
    pub cyan_pulls: u64,
    pub ember_pulls: u64,
}

#[thruput_sdk::storage]
#[cfg_attr(feature = "dev", derive(Debug))]
pub struct TugOfWar {
    config: Value<Config>,
    arenas: Map<u64, Node<Sums<Arena>>>,
    active: Map<u64, Value<bool>>,
}

impl TugOfWar {
    fn is_active(&self, delegation: u64) -> bool {
        self.active
            .at(&delegation)
            .try_get()
            .none_if_missing()
            .unwrap_or(false)
    }

    fn require_active(&self, delegation: u64) {
        ensure(self.is_active(delegation), TugOfWarError::NotHere);
    }

    fn rewrite_exclusive(&mut self, delegation: u64, next: Arena) {
        self.arenas.at_mut(&delegation).delete_exclusive();
        self.arenas.at_mut(&delegation).add(|a| *a = next);
    }
}

#[contract(throws = TugOfWarError, emits(PullEvent, RoundEvent))]
impl TugOfWar {
    pub fn initialize(&mut self, config: &Config) {
        ensure(
            self.config.try_get().none_if_missing().is_none(),
            TugOfWarError::AlreadyInitialized,
        );
        self.config.set_exclusive(config);
    }

    /// None before the arena arrives, and once it has returned to Stellar.
    pub fn arena(&self, delegation: u64) -> Option<Arena> {
        if !self.is_active(delegation) {
            return None;
        }
        Some(self.arenas.at(&delegation).get())
    }

    /// Conflict-free parallel pull: team 0 = Cyan, team 1 = Ember, power clamped to 1..=5.
    pub fn pull(&mut self, delegation: u64, team: u32, power: u64) {
        self.require_active(delegation);
        ensure(team <= 1, TugOfWarError::BadTeam);
        let p = power.clamp(1, 5);
        self.arenas.at_mut(&delegation).add(|a| {
            if team == 0 {
                a.cyan_pulls += p;
            } else {
                a.ember_pulls += p;
            }
            a.total_pulls += p;
        });
        log_event(&PullEvent {
            delegation,
            team,
            power: p,
        });
    }

    /// Settles the round once lead >= 25 or combined pulls >= 40, then commits to Stellar.
    pub fn settle_round(&mut self, delegation: u64) {
        self.require_active(delegation);
        let a = self.arenas.at(&delegation).get();
        let lead = a.cyan_pulls.abs_diff(a.ember_pulls);
        let round_total = a.cyan_pulls.saturating_add(a.ember_pulls);
        ensure(
            lead >= LEAD_TO_SETTLE || round_total >= TOTAL_TO_SETTLE,
            TugOfWarError::RoundNotReady,
        );
        let winner = if a.cyan_pulls > a.ember_pulls {
            0u32
        } else if a.ember_pulls > a.cyan_pulls {
            1u32
        } else {
            2u32
        };
        let next = Arena {
            cyan_pulls: 0,
            ember_pulls: 0,
            cyan_wins: a.cyan_wins.saturating_add(u64::from(winner == 0)),
            ember_wins: a.ember_wins.saturating_add(u64::from(winner == 1)),
            round: a.round.saturating_add(1),
            total_pulls: a.total_pulls,
        };
        self.rewrite_exclusive(delegation, next.clone());
        log_event(&RoundEvent {
            delegation,
            round: a.round,
            winner,
            cyan_pulls: a.cyan_pulls,
            ember_pulls: a.ember_pulls,
        });
        self.config
            .get()
            .port
            .client()
            .commit(delegation, next.to_state());
    }

    /// Checkpoints the live arena state to Stellar without resetting the current round.
    pub fn commit(&mut self, delegation: u64) {
        self.require_active(delegation);
        let a = self.arenas.at(&delegation).get();
        self.rewrite_exclusive(delegation, a.clone());
        self.config
            .get()
            .port
            .client()
            .commit(delegation, a.to_state());
    }
}

#[contract]
impl FlybyApp for TugOfWar {
    fn flyby_receive(
        &mut self,
        delegation: u64,
        app: &StellarAddress,
        _key: Key,
        state: State,
        _data: Data,
    ) {
        let config = self.config.get();
        ensure(config.port == get_caller(), TugOfWarError::NotAllowed);
        ensure(*app == config.home, TugOfWarError::Stranger);
        let arena = Arena::from_state(&state).or_throw(TugOfWarError::BadState);
        self.active.at_mut(&delegation).set(&true);
        self.arenas.at_mut(&delegation).add(|a| *a = arena);
    }

    fn flyby_release(&mut self, delegation: u64) {
        let port = self.config.get().port;
        ensure(
            get_caller() == port.client().operator(),
            TugOfWarError::NotAllowed,
        );
        let state = self.arenas.at(&delegation).get().to_state();
        self.arenas.at_mut(&delegation).delete_exclusive();
        self.active.at_mut(&delegation).delete_exclusive();
        port.client().release(delegation, state);
    }
}
