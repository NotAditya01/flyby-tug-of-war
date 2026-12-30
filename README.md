# Tug of War — Real-Time Parallel Click Arena on Stellar (Flyby)

A real-time multiplayer Tug-of-War arena built on [Flyby](https://flyby.network) and [Project Thruput](https://www.thruput.network), settling scores on **Stellar Testnet**.

## How it works

- **Conflict-free parallel pulls (~10 ms blocks):** The session contract stores the shared arena in a Thruput `Sums<Arena>` record (`u64` fields), so players pulling for Cyan and Ember in the same block never conflict.
- **Instant play, no wallet popup:** The shared `"arena"` record is locked once on Stellar and delegated to `session.flyby.network`. Visitors get a browser session key funded automatically on testnet.
- **On-chain round settlement & verification:** Once a team leads by 25 pulls (or 40 total pulls are reached), anyone can settle the round to Stellar Testnet. Stellar's `flyby_check` enforces monotonic round, win, and total pull counters on every commit.

## Live Contracts (Stellar Testnet)

- **Stellar Contract (`flyby_tugofwar`):** `CCTB6ZSE4FO54F26KRPIZHHVUCNDTX6VYEAB4DCHHLYN2QM2FS22M2BR`
- **Flyby Session Contract (`tugofwar.rv32a`):** `93sH2ZKjNVLqxqrgyUbxDLKiEcjQmW7L5H9TVUYerz5h`
- **Session Gateway:** `https://session.flyby.network`

## Project Layout

- `apps/tugofwar/stellar/` — Soroban contract (`open`, `close`, `rollback`, `arena`, `flyby_check`, `flyby_undelegate`) + shared `record.rs`
- `apps/tugofwar/contract/` — Thruput session contract (`pull`, `settle_round`, `commit`, `FlybyApp`) + session tests
- `apps/tugofwar/src/` — Real-time Vite + TypeScript frontend
- `apps/tugofwar/deploy.ts` — Deploys both contracts and locks the shared `"arena"` record

## Run Locally

Requires Node 22.18+, Rust 1.96+ (`wasm32v1-none`), and `stellar` CLI 30+.

```bash
npm install
npm run setup
npm run contracts
npm run dev
```

Run tests and typecheck:

```bash
(cd stellar && cargo test -p flyby-tugofwar)
(cd engine && cargo test -p tugofwar)
npm run check
```

## Trust & Testnet Notice

Runs on **Stellar Testnet** via Flyby's public prototype session (`session.flyby.network`). Users trust the session operator (no fraud proofs yet). Test network only — no real funds.

## License

Apache-2.0