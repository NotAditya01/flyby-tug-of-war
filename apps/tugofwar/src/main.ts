import { engineAddress, needsTokens, openFlyby } from "@flyby/sdk";
import { $, able, whyNot } from "../../buttons.ts";
import { GATEWAY } from "../../gateway.ts";
import {
  type AppContracts,
  ArenaClient,
  type ArenaState,
  explorerLinks,
  isSettleReady,
  MAX_ROUND_PULLS,
  sessionKeyFor,
  TEAM_CYAN,
  TEAM_EMBER,
  WIN_LEAD,
} from "./arena.ts";
import { GameCanvas, type GameVisualState } from "./game-canvas.ts";
import { SoundFX } from "./sound.ts";

const MAX_IN_FLIGHT = 20;
const HOLD_INTERVAL_MS = 110;
const TENSION_THRESHOLD = 20;
const TENSION_COOLDOWN_MS = 1200;

type TeamIndex = 0 | 1;
type TeamId = typeof TEAM_CYAN | typeof TEAM_EMBER;

function toTeamIndex(team: TeamId): TeamIndex {
  return team === TEAM_CYAN ? 0 : 1;
}

function toTeamId(team: TeamIndex): TeamId {
  return team === 0 ? TEAM_CYAN : TEAM_EMBER;
}

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

// DOM refs
const arenaCanvasEl = $<HTMLCanvasElement>("arena-canvas");
const cobaltPullsEl = $<HTMLElement>("cobalt-pulls");
const vermilionPullsEl = $<HTMLElement>("vermilion-pulls");
const cobaltStarsEl = $<HTMLElement>("cobalt-stars");
const vermilionStarsEl = $<HTMLElement>("vermilion-stars");
const roundPillEl = $<HTMLElement>("round-pill");
const progressTextEl = $<HTMLElement>("progress-text");

const startupOverlayEl = $<HTMLElement>("startup-overlay");
const startupPillEl = $<HTMLElement>("startup-pill");
const startupTextEl = $<HTMLElement>("startup-text");

const roundBannerEl = $<HTMLElement>("round-banner");
const roundCardEl = $<HTMLElement>("round-card");
const roundHeadlineEl = $<HTMLElement>("round-headline");
const roundSubEl = $<HTMLElement>("round-sub");
const settleBtn = $<HTMLButtonElement>("settle-btn");
const settleLabelEl = $<HTMLElement>("settle-label");

const winToastEl = $<HTMLElement>("win-toast");
const winToastTextEl = $<HTMLElement>("win-toast-text");

const pullCobaltBtn = $<HTMLButtonElement>("pull-cobalt");
const pullVermilionBtn = $<HTMLButtonElement>("pull-vermilion");

const statusTextEl = $<HTMLElement>("status-text");
const checkpointBtn = $<HTMLButtonElement>("checkpoint-btn");
const soundBtn = $<HTMLButtonElement>("sound-btn");
const contractSepEl = $<HTMLElement>("contract-sep");
const linkStellarEl = $<HTMLAnchorElement>("link-stellar");
const trustNoticeEl = $<HTMLElement>("trust-notice");

// Boot Flyby & Stellar clients
const contracts = (await (await fetch("/app.json")).json()) as AppContracts;
const flyby = await openFlyby(GATEWAY, { expect: contracts }).catch((e) => {
  console.warn("Could not connect to Flyby gateway:", e);
  return undefined;
});
const playerKey = sessionKeyFor(contracts.home);
const client = new ArenaClient(flyby, contracts, playerKey);

// Audio & 60fps Canvas world
const sound = new SoundFX();

function syncSoundButton() {
  soundBtn.textContent = sound.muted ? "Sound Off" : "Sound On";
  soundBtn.setAttribute("aria-pressed", String(sound.muted));
}
syncSoundButton();

soundBtn.addEventListener("click", () => {
  sound.toggleMute();
  syncSoundButton();
});

const game = new GameCanvas(arenaCanvasEl, {
  onSidePull: (team: TeamIndex) => {
    const btn = team === 0 ? pullCobaltBtn : pullVermilionBtn;
    flashPressed(btn);
    firePull(toTeamId(team));
  },
});

// Live state
let confirmedState: ArenaState | null = null;
let readyToPlay = false;
let settling = false;
let inFlight = 0;
let pendingCobalt = 0;
let pendingVermilion = 0;
let latestBlock = flyby ? BigInt(flyby.status.block) : 0n;
let lastLatencyMs: number | undefined;
let lastTensionAt = 0;
let wasHighTension = false;
let lastRefillAttempt = 0;
let statusOverride: { text: string; until: number } | undefined;
let toastTimer: number | undefined;

// Explorer link (dynamic — never hardcoded)
const links = explorerLinks(contracts, flyby?.url);
if (links.stellarContract) {
  linkStellarEl.href = links.stellarContract;
  linkStellarEl.hidden = false;
  contractSepEl.hidden = false;
}

if (flyby) {
  trustNoticeEl.textContent = `Stellar Testnet · Flyby (~${flyby.status.blockMs} ms blocks) · Operator trusted (prototype)`;
}

function setStatus(text: string, transientMs?: number) {
  if (transientMs && transientMs > 0) {
    statusOverride = { text, until: performance.now() + transientMs };
  } else {
    statusOverride = undefined;
  }
  statusTextEl.textContent = text;
}

function renderDefaultStatus() {
  if (statusOverride && performance.now() < statusOverride.until) return;
  statusOverride = undefined;
  if (!flyby) {
    statusTextEl.textContent = "Offline · Showing last Stellar Testnet scoreboard";
    return;
  }
  if (latestBlock > 0n) {
    const blk = `Block #${latestBlock.toLocaleString("en-US")}`;
    statusTextEl.textContent = lastLatencyMs !== undefined ? `${blk} · ${lastLatencyMs} ms` : blk;
  } else {
    statusTextEl.textContent = `Connected · ~${flyby.status.blockMs} ms blocks`;
  }
}

function updateBlock(block: bigint | number) {
  const b = typeof block === "bigint" ? block : BigInt(block);
  if (b > latestBlock) latestBlock = b;
  renderDefaultStatus();
}

function setStartup(mode: "loading" | "error" | "hidden", text = "") {
  if (mode === "hidden") {
    startupOverlayEl.classList.add("hidden");
    return;
  }
  startupOverlayEl.classList.remove("hidden");
  startupPillEl.dataset.state = mode;
  startupTextEl.textContent = text;
}

function renderStars(container: HTMLElement, wins: bigint) {
  const n = wins < 0n ? 0 : Number(wins);
  container.setAttribute("aria-label", `${n} Stellar ${n === 1 ? "win" : "wins"}`);
  container.title = `${n} ${n === 1 ? "win" : "wins"} settled on Stellar`;

  const filled = Math.min(n, 5);
  const frag = document.createDocumentFragment();
  for (let i = 0; i < 5; i++) {
    const star = document.createElement("span");
    star.className = i < filled ? "star-pip filled" : "star-pip";
    star.textContent = "★";
    star.setAttribute("aria-hidden", "true");
    frag.appendChild(star);
  }
  if (n > 5) {
    const count = document.createElement("span");
    count.className = "star-count";
    count.textContent = String(n);
    count.setAttribute("aria-hidden", "true");
    frag.appendChild(count);
  }
  container.replaceChildren(frag);
}

function renderStellar(state: ArenaState | null) {
  if (!state) return;
  renderStars(cobaltStarsEl, state.cyanWins);
  renderStars(vermilionStarsEl, state.emberWins);
}

function renderControls() {
  const canPull = readyToPlay && !settling;
  able(pullCobaltBtn, canPull);
  able(pullVermilionBtn, canPull);
  able(checkpointBtn, readyToPlay && !settling);
  able(settleBtn, readyToPlay && !settling);
  settleLabelEl.textContent = settling ? "Settling on Stellar…" : "Settle Round on Stellar";
}

function renderArena(state: ArenaState | null) {
  const baseCobalt = Number(state?.cyanPulls ?? 0n);
  const baseVermilion = Number(state?.emberPulls ?? 0n);
  const shownCobalt = baseCobalt + pendingCobalt;
  const shownVermilion = baseVermilion + pendingVermilion;
  const winLead = Number(WIN_LEAD);
  const maxPulls = Number(MAX_ROUND_PULLS);
  const round = Number(state?.round ?? 1n);

  const rawBalance = shownVermilion - shownCobalt;
  const balance = clamp(rawBalance, -winLead, winLead);
  const absLead = Math.abs(rawBalance);
  const roundTotal = shownCobalt + shownVermilion;

  cobaltPullsEl.textContent = String(shownCobalt);
  vermilionPullsEl.textContent = String(shownVermilion);
  roundPillEl.textContent = `Round ${round}`;

  // Show Lead progress when lead is closer to finishing than total pull cap
  const leadRatio = absLead / winLead;
  const totalRatio = roundTotal / maxPulls;
  if (absLead > 0 && leadRatio >= totalRatio) {
    progressTextEl.textContent = `Lead +${absLead} / ${winLead}`;
    progressTextEl.dataset.lead = rawBalance < 0 ? "cobalt" : "vermilion";
  } else {
    progressTextEl.textContent = `${Math.min(roundTotal, maxPulls)} / ${maxPulls}`;
    progressTextEl.dataset.lead = "even";
  }

  // Tension drumbeat when lead crosses 20+
  const highTension = absLead >= TENSION_THRESHOLD;
  const now = performance.now();
  if (highTension && (!wasHighTension || now - lastTensionAt > TENSION_COOLDOWN_MS)) {
    sound.playTension();
    lastTensionAt = now;
  }
  wasHighTension = highTension;

  const roundReady = state ? isSettleReady(state) : false;
  if (roundReady && state) {
    let winnerKey: "cobalt" | "vermilion" | "draw" = "draw";
    let headline = `Round ${state.round} is a draw!`;
    if (state.cyanPulls > state.emberPulls) {
      winnerKey = "cobalt";
      headline = `Cobalt wins Round ${state.round}!`;
    } else if (state.emberPulls > state.cyanPulls) {
      winnerKey = "vermilion";
      headline = `Vermilion wins Round ${state.round}!`;
    }
    roundCardEl.dataset.winner = winnerKey;
    roundHeadlineEl.textContent = headline;
    roundSubEl.textContent = `${state.cyanPulls} – ${state.emberPulls} · Lock the star on Stellar`;
    roundBannerEl.hidden = false;
  } else {
    roundBannerEl.hidden = true;
  }

  const visualState: GameVisualState = {
    cyanPulls: shownCobalt,
    emberPulls: shownVermilion,
    balance,
    round,
    roundReady,
    inFlight,
  };
  game.setState(visualState);
}

function pulseScore(team: TeamIndex) {
  const el = team === 0 ? cobaltPullsEl : vermilionPullsEl;
  el.classList.remove("bump");
  void el.offsetWidth;
  el.classList.add("bump");
  window.setTimeout(() => el.classList.remove("bump"), 100);
}

function flashPressed(btn: HTMLButtonElement) {
  btn.classList.add("pressed");
  window.setTimeout(() => btn.classList.remove("pressed"), 90);
}

function showWinToast(text: string) {
  winToastTextEl.textContent = text;
  winToastEl.hidden = false;
  if (toastTimer !== undefined) window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    winToastEl.hidden = true;
  }, 2600);
}

function applySessionState(next: ArenaState | null) {
  if (!next) return;
  const prev = confirmedState;
  confirmedState = next;
  if (prev && next.round > prev.round) {
    pendingCobalt = 0;
    pendingVermilion = 0;
    let winner: 0 | 1 | 2 = 2;
    let msg = `Round ${prev.round} settled — draw!`;
    if (next.cyanWins > prev.cyanWins) {
      winner = 0;
      msg = `Round ${prev.round} settled — Cobalt takes the star!`;
    } else if (next.emberWins > prev.emberWins) {
      winner = 1;
      msg = `Round ${prev.round} settled — Vermilion takes the star!`;
    }
    sound.playVictory();
    game.triggerVictory(winner);
    showWinToast(msg);
    void refreshStellar();
  }
  renderArena(confirmedState);
}

// Serialized state reader so overlapping reads never overwrite newer state
let reading = false;
let readQueued = false;

async function refreshSession() {
  if (!flyby || client.delegation === undefined) return;
  if (reading) {
    readQueued = true;
    return;
  }
  reading = true;
  try {
    do {
      readQueued = false;
      const state = await client.readSession();
      applySessionState(state);
    } while (readQueued);
  } catch (e) {
    console.warn("Session read failed:", e);
  } finally {
    reading = false;
  }
}

async function refreshStellar() {
  const stellarState = await client.readStellar().catch((e) => {
    console.warn("Stellar read failed:", e);
    return null;
  });
  if (stellarState) renderStellar(stellarState);
}

// True parallel fire — up to MAX_IN_FLIGHT without blocking the buttons
function firePull(team: TeamId) {
  if (!readyToPlay || settling) return;
  if (inFlight >= MAX_IN_FLIGHT) {
    setStatus(`Syncing ${MAX_IN_FLIGHT} pulls…`, 1400);
    return;
  }

  const idx = toTeamIndex(team);
  inFlight++;
  if (idx === 0) pendingCobalt++;
  else pendingVermilion++;

  sound.playPull(idx, 1);
  game.triggerPull(idx, 1);
  pulseScore(idx);
  renderArena(confirmedState);

  client.pull(team).then(
    ({ ms, block }) => {
      inFlight = Math.max(0, inFlight - 1);
      if (idx === 0) pendingCobalt = Math.max(0, pendingCobalt - 1);
      else pendingVermilion = Math.max(0, pendingVermilion - 1);
      lastLatencyMs = ms;
      sound.playConfirm();
      game.triggerConfirm(idx);
      updateBlock(block);
      renderArena(confirmedState);
      void refreshSession();
    },
    (e: unknown) => {
      inFlight = Math.max(0, inFlight - 1);
      if (idx === 0) pendingCobalt = Math.max(0, pendingCobalt - 1);
      else pendingVermilion = Math.max(0, pendingVermilion - 1);
      if (needsTokens(e) && Date.now() - lastRefillAttempt > 4000) {
        lastRefillAttempt = Date.now();
        setStatus("Topping up session tokens…", 4000);
        void client.fund(true).then(() => setStatus("Ready to pull!", 1800));
      } else {
        setStatus(whyNot(e), 3200);
      }
      renderArena(confirmedState);
      void refreshSession();
    },
  );
}

// Hold-to-pull button binding (~110 ms repeat)
function bindPullButton(btn: HTMLButtonElement, team: TeamId) {
  let holdTimer: number | undefined;
  const stopHold = () => {
    btn.classList.remove("pressed");
    if (holdTimer !== undefined) {
      window.clearInterval(holdTimer);
      holdTimer = undefined;
    }
  };

  btn.addEventListener("pointerdown", (e) => {
    if (e.button !== 0 && e.pointerType === "mouse") return;
    if (btn.ariaDisabled === "true") return;
    e.preventDefault();
    stopHold();
    btn.classList.add("pressed");
    firePull(team);
    holdTimer = window.setInterval(() => {
      if (btn.ariaDisabled === "true") {
        stopHold();
        return;
      }
      firePull(team);
    }, HOLD_INTERVAL_MS);
  });

  btn.addEventListener("pointerup", stopHold);
  btn.addEventListener("pointerleave", stopHold);
  btn.addEventListener("pointercancel", stopHold);

  // Keyboard Enter/Space activation on a focused pedal button
  btn.addEventListener("click", (e) => {
    if (e.detail === 0) firePull(team);
  });
}

bindPullButton(pullCobaltBtn, TEAM_CYAN);
bindPullButton(pullVermilionBtn, TEAM_EMBER);

// Keyboard controls: A / ArrowLeft -> Cobalt, L / ArrowRight -> Vermilion
const keyHolds = new Map<TeamIndex, number>();

function startKeyHold(team: TeamIndex) {
  const btn = team === 0 ? pullCobaltBtn : pullVermilionBtn;
  if (btn.ariaDisabled === "true") return;
  btn.classList.add("pressed");
  firePull(toTeamId(team));
  if (keyHolds.has(team)) return;
  const timer = window.setInterval(() => {
    if (btn.ariaDisabled === "true") {
      stopKeyHold(team);
      return;
    }
    firePull(toTeamId(team));
  }, HOLD_INTERVAL_MS);
  keyHolds.set(team, timer);
}

function stopKeyHold(team: TeamIndex) {
  const btn = team === 0 ? pullCobaltBtn : pullVermilionBtn;
  btn.classList.remove("pressed");
  const timer = keyHolds.get(team);
  if (timer !== undefined) {
    window.clearInterval(timer);
    keyHolds.delete(team);
  }
}

function teamFromKey(e: KeyboardEvent): TeamIndex | undefined {
  const k = e.key.toLowerCase();
  if (k === "a" || e.key === "ArrowLeft") return 0;
  if (k === "l" || e.key === "ArrowRight") return 1;
  return undefined;
}

window.addEventListener("keydown", (e) => {
  if (e.altKey || e.ctrlKey || e.metaKey) return;
  const tag = (e.target as HTMLElement | null)?.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
  const team = teamFromKey(e);
  if (team === undefined) return;
  e.preventDefault();
  if (e.repeat) return; // controlled by HOLD_INTERVAL_MS timer
  startKeyHold(team);
});

window.addEventListener("keyup", (e) => {
  const team = teamFromKey(e);
  if (team === undefined) return;
  stopKeyHold(team);
});

window.addEventListener("blur", () => {
  stopKeyHold(0);
  stopKeyHold(1);
});

// Settle Round on Stellar
settleBtn.addEventListener("click", async () => {
  if (settleBtn.ariaDisabled === "true" || settling) return;
  settling = true;
  renderControls();
  setStatus("Settling round on Stellar Testnet…");
  try {
    const stellar = await client.settleRound();
    if (stellar) renderStellar(stellar);
    await refreshSession();
    setStatus("Round settled on Stellar Testnet", 2400);
    renderDefaultStatus();
  } catch (e) {
    setStatus(whyNot(e), 4000);
    await refreshSession();
  } finally {
    settling = false;
    renderControls();
  }
});

// Checkpoint live state to Stellar without ending the round
checkpointBtn.addEventListener("click", async () => {
  if (checkpointBtn.ariaDisabled === "true" || settling) return;
  settling = true;
  renderControls();
  setStatus("Checkpointing arena to Stellar Testnet…");
  try {
    const stellar = await client.commit();
    if (stellar) renderStellar(stellar);
    setStatus("Checkpoint saved on Stellar Testnet", 2400);
    renderDefaultStatus();
  } catch (e) {
    setStatus(whyNot(e), 4000);
  } finally {
    settling = false;
    renderControls();
  }
});

// Keep transient status messages clearing cleanly back to block readout
window.setInterval(renderDefaultStatus, 600);

window.addEventListener("beforeunload", () => {
  stopKeyHold(0);
  stopKeyHold(1);
  game.destroy();
});

// Boot sequence
async function boot() {
  renderControls();
  renderStars(cobaltStarsEl, 0n);
  renderStars(vermilionStarsEl, 0n);
  renderArena(null);
  setStartup("loading", "Connecting to Stellar Testnet…");

  const stellarBoot = refreshStellar();

  if (!flyby) {
    setStartup("error", "Flyby session offline · Showing last Stellar scoreboard");
    renderDefaultStatus();
    await stellarBoot;
    window.setTimeout(() => setStartup("hidden"), 2600);
    return;
  }

  const [delegation] = await Promise.all([
    client.discoverDelegation(),
    client.fund().catch((e) => {
      console.warn("Initial faucet funding failed:", e);
      setStatus(whyNot(e), 4000);
    }),
    stellarBoot,
  ]);

  if (delegation === undefined) {
    setStartup("error", "Arena is not delegated yet on Stellar Testnet");
    setStatus("No live delegation found for key \"arena\"");
    return;
  }

  flyby.follow({
    contracts: [engineAddress(contracts.app)],
    connected: () => {
      renderDefaultStatus();
      void refreshSession();
    },
    take: (events) => {
      let maxBlock = latestBlock;
      for (const ev of events) {
        const b = BigInt(ev.block);
        if (b > maxBlock) maxBlock = b;
      }
      if (maxBlock > latestBlock) updateBlock(maxBlock);
      if (events.length > 0) void refreshSession();
    },
    heard: () => {
      renderDefaultStatus();
    },
  });

  await refreshSession();
  readyToPlay = true;
  renderControls();
  renderDefaultStatus();
  setStartup("hidden");
}

void boot();
