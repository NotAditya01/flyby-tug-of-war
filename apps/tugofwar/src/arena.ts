// Shared Tug-of-War arena client: session key funding, parallel pulls,
// live reads, round settlement, and Stellar testnet checkpoints.

import {
  engineAddress,
  type Flyby,
  gas,
  readOptions,
  run,
  type StellarNetwork,
  until,
} from "@flyby/sdk";
import { Client as Home } from "@flyby/sdk/bindings/stellar/tugofwar/index.js";
import { toBase58 } from "@thruputchain/client";
import { recordOf } from "../../lent.ts";
import { fund } from "../../storage.ts";
import { TugOfWar } from "./tugofwar.ts";

export const ARENA_KEY = new TextEncoder().encode("arena");
export const TEAM_CYAN = 0n;
export const TEAM_EMBER = 1n;
export const PULL_POWER = 1n;
export const WIN_LEAD = 25n;
export const MAX_ROUND_PULLS = 40n;

export interface AppContracts {
  network: StellarNetwork;
  hub: string;
  operator: number;
  home: string;
  app: string;
}

export interface ArenaState {
  cyanPulls: bigint;
  emberPulls: bigint;
  cyanWins: bigint;
  emberWins: bigint;
  round: bigint;
  totalPulls: bigint;
}

export type Team = typeof TEAM_CYAN | typeof TEAM_EMBER;

export interface PullOutcome {
  ms: number;
  block: bigint;
}

type RawArena = Record<string, unknown>;

function readBigInt(raw: RawArena, snake: string, camel: string): bigint {
  const value = raw[snake] ?? raw[camel];
  if (typeof value === "bigint") return value;
  if (typeof value === "number" && Number.isFinite(value)) return BigInt(Math.trunc(value));
  if (typeof value === "string" && value.length > 0) return BigInt(value);
  return 0n;
}

export function normalizeArena(raw: unknown): ArenaState | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as RawArena;
  return {
    cyanPulls: readBigInt(obj, "cyan_pulls", "cyanPulls"),
    emberPulls: readBigInt(obj, "ember_pulls", "emberPulls"),
    cyanWins: readBigInt(obj, "cyan_wins", "cyanWins"),
    emberWins: readBigInt(obj, "ember_wins", "emberWins"),
    round: readBigInt(obj, "round", "round"),
    totalPulls: readBigInt(obj, "total_pulls", "totalPulls"),
  };
}

export function isSettleReady(state: ArenaState): boolean {
  const diff = state.emberPulls >= state.cyanPulls
    ? state.emberPulls - state.cyanPulls
    : state.cyanPulls - state.emberPulls;
  return diff >= WIN_LEAD || state.cyanPulls + state.emberPulls >= MAX_ROUND_PULLS;
}

/** Persistent random 32-byte session key in localStorage. No Stellar wallet needed. */
export function sessionKeyFor(home: string, role: "human" | "ai" = "human"): Uint8Array {
  const storageKey = role === "ai" ? `tugofwar:ai-key:${home}` : `tugofwar-player:${home}`;
  try {
    const saved = localStorage.getItem(storageKey);
    if (saved) {
      const parsed: unknown = JSON.parse(saved);
      if (Array.isArray(parsed) && parsed.length === 32 && parsed.every((n) => typeof n === "number")) {
        return Uint8Array.from(parsed);
      }
    }
    const fresh = crypto.getRandomValues(new Uint8Array(32));
    localStorage.setItem(storageKey, JSON.stringify([...fresh]));
    void navigator.storage?.persist?.().catch(() => {});
    return fresh;
  } catch {
    // Private browsing or blocked storage: fall back to an ephemeral key for this tab.
    return crypto.getRandomValues(new Uint8Array(32));
  }
}

export function explorerLinks(contracts: AppContracts, flybyUrl?: string) {
  const pass = contracts.network.passphrase;
  let stellarContract: string | undefined;
  if (pass.includes("Test SDF Network")) {
    stellarContract = `https://stellar.expert/explorer/testnet/contract/${contracts.home}`;
  } else if (pass.includes("Public Global Stellar Network")) {
    stellarContract = `https://stellar.expert/explorer/public/contract/${contracts.home}`;
  }
  const flybyStatus = flybyUrl ? `${flybyUrl.replace(/\/$/, "")}/status` : undefined;
  return { stellarContract, flybyStatus };
}

export function shortAddr(addr: string): string {
  if (addr.length <= 12) return addr;
  return `${addr.slice(0, 5)}…${addr.slice(-4)}`;
}

const { arena, pull, settleRound, commit } = TugOfWar.v0_1;

export class ArenaClient {
  delegation?: bigint;
  readonly flyby?: Flyby;
  readonly contracts: AppContracts;
  readonly appAddress;
  readonly player?;
  readonly playerLabel: string;
  #home;
  private aiPlayer?: ReturnType<Flyby["wallet"]>;
  #aiFunded?: Promise<void>;
  #funded?: Promise<void>;

  constructor(flyby: Flyby | undefined, contracts: AppContracts, key: Uint8Array) {
    this.flyby = flyby;
    this.contracts = contracts;
    this.appAddress = engineAddress(contracts.app);
    this.player = flyby?.wallet(key);
    this.playerLabel = this.player ? shortAddr(toBase58(this.player.account.address)) : "offline";
    this.#home = new Home({
      ...readOptions(contracts.network),
      contractId: contracts.home,
    });
  }

  /** Gets the browser session key enough engine storage tokens to pull. Runs once, <1s. */
  fund(force = false): Promise<void> {
    if (!this.flyby || !this.player) return Promise.resolve();
    if (force) this.#funded = undefined;
    return (this.#funded ??= fund(this.flyby, this.player.account.address).catch((e) => {
      this.#funded = undefined;
      throw e;
    }));
  }

  prepareAI(force = false): Promise<void> {
    if (!this.flyby || this.contracts.network.passphrase !== "Test SDF Network ; September 2015") {
      return Promise.reject(new Error("AI requires a live Stellar Testnet session"));
    }
    this.aiPlayer ??= this.flyby.wallet(sessionKeyFor(this.contracts.home, "ai"));
    if (toBase58(this.aiPlayer.account.address) === toBase58(this.player!.account.address)) {
      return Promise.reject(new Error("AI needs a separate session key"));
    }
    if (force) this.#aiFunded = undefined;
    return this.#aiFunded ??= fund(this.flyby, this.aiPlayer.account.address).catch(error => {
      this.#aiFunded = undefined;
      throw error;
    });
  }

  /** Discovers the live shared arena delegation registered under key "arena" on Stellar. */
  async discoverDelegation(): Promise<bigint | undefined> {
    const held = this.flyby
      ? await this.flyby.record(this.contracts.home, ARENA_KEY).catch(() => null)
      : await recordOf(this.contracts, this.contracts.home, ARENA_KEY).catch(() => undefined);
    if (!held) {
      this.delegation = undefined;
      return undefined;
    }
    if (this.flyby) {
      const sameOperator = held.operator === this.flyby.status.operator;
      const sameApp = toBase58(held.engine_app) === this.contracts.app;
      if (!sameOperator || !sameApp) {
        this.delegation = undefined;
        return undefined;
      }
    }
    this.delegation = held.delegation;
    return held.delegation;
  }

  /** Reads the live Arena state from the Flyby session engine. */
  async readSession(): Promise<ArenaState | null> {
    if (!this.flyby || this.delegation === undefined) return null;
    const res = await arena.view({
      client: this.flyby.client,
      address: this.appAddress,
      args: { delegation: this.delegation },
    });
    return normalizeArena(res.value);
  }

  /** Reads the last committed Arena state on Stellar Testnet. */
  async readStellar(): Promise<ArenaState | null> {
    const tx = await this.#home.arena();
    const raw: unknown = tx.result;
    const unwrapped = raw && typeof raw === "object" && "unwrap" in raw && typeof (raw as { unwrap: unknown }).unwrap === "function"
      ? (raw as { unwrap: () => unknown }).unwrap()
      : raw;
    return normalizeArena(unwrapped);
  }

  /** Fires one pull transaction immediately (callers can fire many in parallel). */
  pull(team: Team, power = PULL_POWER): Promise<PullOutcome> {
    return this.pullAs("human", team, power);
  }

  async pullAs(who: "human" | "ai", team: Team, power = PULL_POWER): Promise<PullOutcome> {
    const player = who === "ai" ? this.aiPlayer : this.player;
    if (!player || !this.flyby) throw new Error("Session is offline");
    if (this.delegation === undefined) throw new Error("Arena is not delegated to this session yet");
    const started = performance.now();
    const result = await run(
      player,
      pull.invocation(this.appAddress, gas(), {
        delegation: this.delegation,
        team,
        power,
      }),
      pull,
    );
    const ms = Math.round(performance.now() - started);
    const block = result.receipt.blockHeight;
    this.flyby.saw(block);
    return { ms, block };
  }

  /** Settles the current round on the session and commits the updated scoreboard to Stellar. */
  async settleRound(): Promise<ArenaState | null> {
    if (!this.player || !this.flyby) throw new Error("Session is offline");
    if (this.delegation === undefined) throw new Error("Arena is not delegated to this session yet");
    const before = await this.readStellar().catch(() => null);
    const result = await run(
      this.player,
      settleRound.invocation(this.appAddress, gas(), { delegation: this.delegation }),
      settleRound,
    );
    this.flyby.saw(result.receipt.blockHeight);
    await this.#waitForStellarUpdate(before);
    return this.readStellar();
  }

  /** Checkpoints the live session state to Stellar without ending the round. */
  async commit(): Promise<ArenaState | null> {
    if (!this.player || !this.flyby) throw new Error("Session is offline");
    if (this.delegation === undefined) throw new Error("Arena is not delegated to this session yet");
    const before = await this.readStellar().catch(() => null);
    const result = await run(
      this.player,
      commit.invocation(this.appAddress, gas(), { delegation: this.delegation }),
      commit,
    );
    this.flyby.saw(result.receipt.blockHeight);
    await this.#waitForStellarUpdate(before);
    return this.readStellar();
  }

  async #waitForStellarUpdate(before: ArenaState | null): Promise<void> {
    await until(1200, async () => {
      const now = await this.readStellar().catch(() => null);
      if (!now) return false;
      if (!before) return true;
      return (
        now.round !== before.round ||
        now.totalPulls !== before.totalPulls ||
        now.cyanPulls !== before.cyanPulls ||
        now.emberPulls !== before.emberPulls ||
        now.cyanWins !== before.cyanWins ||
        now.emberWins !== before.emberWins
      );
    }).catch(() => {});
  }
}