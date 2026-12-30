//! The shared Tug-of-War arena record compiled by both the Stellar and Thruput contracts.

super::record! {
    pub struct Arena {
        pub cyan_pulls: u64,
        pub ember_pulls: u64,
        pub cyan_wins: u64,
        pub ember_wins: u64,
        pub round: u64,
        pub total_pulls: u64,
    }
}

impl Arena {
    pub fn new() -> Self {
        Self {
            cyan_pulls: 0,
            ember_pulls: 0,
            cyan_wins: 0,
            ember_wins: 0,
            round: 1,
            total_pulls: 0,
        }
    }
}
