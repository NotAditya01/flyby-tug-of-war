import { engineAddress, needsTokens, openFlyby } from "@flyby/sdk";
import { AIOpponent, type Pace } from "./ai-opponent.ts";
import { $, choices, able, whyNot } from "../../buttons.ts";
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

const MAX_HUMAN_IN_FLIGHT = 12;
const MAX_AI_IN_FLIGHT = 12;
const HOLD_INTERVAL_MS = 110;
const AI_HOLD_INTERVAL_MS = 230;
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
const title = $("title-screen");
const hud = $("hud");
const info = $<HTMLDialogElement>("info");
const setup = $("setup");
const bot = $("bot");
const streak = $("streak");
const countdown = $("countdown");
let mode: "menu" | "ai" | "multi" = "menu";
let side: TeamIndex = 0;
let pace: Pace = "fast";
let generation = 0;
let aiReady = false;
let counting = false;
let countTimer: number | undefined;
let lastTap = 0;
let taps = 0;
let streakTimer: number | undefined;
let flyby: Awaited<ReturnType<typeof openFlyby>> | undefined;
let client: ArenaClient;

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
  onSidePull: (half: TeamIndex) => {
    const team = mode === "ai" ? side : half;
    if (!firePull(toTeamId(team))) return;
    const btn = team === 0 ? pullCobaltBtn : pullVermilionBtn;
    flashPressed(btn);
    return team;
  },
});

// Live state
let confirmedState: ArenaState | null = null;
let readyToPlay = false;
let synced = false;
let retryRead: number | undefined;
let settling = false;
let autoResetting = false;
let humanInFlight = 0;
let aiInFlight = 0;
let pendingCobalt = 0;
let pendingVermilion = 0;
let latestBlock = 0n;
let lastLatencyMs: number | undefined;
let lastTensionAt = 0;
let wasHighTension = false;
let lastRefillAttempt = 0;
let lastAiRefillAttempt = 0;
let statusOverride: { text: string; until: number } | undefined;
let toastTimer: number | undefined;

const totalInFlight = () => humanInFlight + aiInFlight;

const opponent = new AIOpponent(
  () => {
    if (!confirmedState) return 0;
    const cyan = Number(confirmedState.cyanPulls) + pendingCobalt;
    const ember = Number(confirmedState.emberPulls) + pendingVermilion;
    const lead = cyan - ember;
    return side === 0 ? lead : -lead;
  },
  () => firePull(side === 0 ? TEAM_EMBER : TEAM_CYAN, "ai"),
  (surging) => {
    if (mode !== "ai") return;
    bot.textContent = surging ? "AI · SURGE!" : "AI · " + pace.toUpperCase();
  },
);

choices($("side"), [0, 1] as const, 0, i => i ? "Vermilion" : "Cobalt", i => side = i);
choices($("pace"), ["chill", "fast", "insane"] as const, pace, p => p[0]!.toUpperCase() + p.slice(1), p => pace = p);
$("vs-ai").onclick = () => {
  setup.hidden = !setup.hidden;
  $("vs-ai").ariaExpanded = String(!setup.hidden);
};
$("multi").onclick = () => enter("multi");
$("start").onclick = () => enter("ai");
$("menu").onclick = () => enter("menu");
for (const link of document.querySelectorAll("[data-info]")) {
  link.addEventListener("click", () => {
    info.showModal();
    renderControls();
  });
}
info.onclose = () => renderControls();
document.addEventListener("visibilitychange", () => {
  renderControls();
  if (!document.hidden && readyToPlay) void refreshSession();
});

async function enter(next: typeof mode) {
  const id = ++generation;
  mode = next;
  aiReady = false;
  counting = false;
  clearTimeout(countTimer);
  countdown.hidden = streak.hidden = winToastEl.hidden = true;
  taps = 0;
  title.hidden = next !== "menu";
  hud.hidden = next === "menu";
  bot.hidden = next !== "ai";
  bot.textContent = "AI · " + pace.toUpperCase();
  bot.className = side === 0 ? "red" : "blue";
  hud.classList.toggle("solo", next === "ai");
  arenaCanvasEl.ariaLabel = next === "ai" ? "Tap anywhere to pull your side" : "Tap left for Cobalt or right for Vermilion";
  for (const [i, btn] of [pullCobaltBtn, pullVermilionBtn].entries()) {
    btn.hidden = next === "ai" && side !== i;
    const key = i === 0 ? "A" : "L";
    const keys = next === "ai" ? "Space / " + key : key;
    btn.querySelector(".keycap")!.textContent = keys;
    btn.ariaLabel = btn.querySelector(".pedal-label")!.textContent + " (" + keys + ")";
  }
  renderControls();
  if (next === "menu") {
    $("vs-ai").focus({ preventScroll: true });
    return;
  }
  sound.unlock();
  if (readyToPlay) setStartup(synced ? "hidden" : "loading", "Syncing arena…");
  if (next !== "ai") return;
  await connected;
  if (id !== generation || !readyToPlay) return;
  setStartup("loading", "Preparing AI session…");
  try {
    await client.prepareAI();
    if (id !== generation) return;
    if (!synced) await refreshSession();
    if (id !== generation) return;
    if (confirmedState && isSettleReady(confirmedState)) {
      autoResetting = true;
      settling = true;
      roundBannerEl.hidden = true;
      renderControls();
      setStartup("loading", "Resetting arena for your match…");
      try {
        const stellar = await client.settleRound();
        if (stellar) renderStellar(stellar);
        await refreshSession();
      } catch (resetErr) {
        console.warn("Auto-settle before AI match failed:", resetErr);
      } finally {
        autoResetting = false;
        settling = false;
      }
      if (id !== generation) return;
    }
    setStartup(synced ? "hidden" : "loading", "Syncing arena…");
    aiReady = true;
    counting = true;
    renderArena(confirmedState);
    renderControls();
  } catch (error) {
    if (id === generation) setStartup("error", whyNot(error));
  }
}

function countIn(step = 0) {
  if (step === 4) {
    counting = false;
    countdown.hidden = true;
    countTimer = undefined;
    renderControls();
    return;
  }
  countdown.hidden = false;
  countdown.textContent = step === 3 ? "PULL!" : String(3 - step);
  sound.playCountdown(step === 3);
  if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
    countdown.animate([{ scale: "1.35", opacity: 0.4 }, { scale: "1", opacity: 1 }], 180);
  }
  countTimer = window.setTimeout(() => countIn(step + 1), 450);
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
  $("proof").textContent = latestBlock ? "Flyby block #" + latestBlock.toLocaleString("en-US") : startupTextEl.textContent;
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

function active() {
  return mode !== "menu" && readyToPlay && synced && !settling && !document.hidden && !info.open &&
    (mode !== "ai" || aiReady);
}

function renderControls() {
  const finished = !!confirmedState && isSettleReady(confirmedState);
  const running = active() && !finished;
  if (!running) {
    clearTimeout(countTimer);
    countTimer = undefined;
    countdown.hidden = true;
    stopKeyHold(0);
    stopKeyHold(1);
    for (const stop of stopHolds) stop();
  } else if (counting && countTimer === undefined) countIn();
  const canPull = running && !counting;
  if (canPull && mode === "ai") opponent.start(pace);
  else opponent.stop();
  able(pullCobaltBtn, canPull && !pullCobaltBtn.hidden);
  able(pullVermilionBtn, canPull && !pullVermilionBtn.hidden);
  able(checkpointBtn, canPull);
  able(settleBtn, active() && finished && totalInFlight() === 0);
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
  if (active() && highTension && (!wasHighTension || now - lastTensionAt > TENSION_COOLDOWN_MS)) {
    sound.playTension();
    lastTensionAt = now;
  }
  wasHighTension = highTension;

  const roundReady = state ? isSettleReady(state) : false;
  if (roundReady && state && !autoResetting && !(mode === "ai" && !aiReady)) {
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
    inFlight: totalInFlight(),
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
  if (!next) throw new Error("No session scoreboard");
  if (!synced) {
    synced = true;
    clearTimeout(retryRead);
    if (mode !== "ai" || aiReady) setStartup("hidden");
  }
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
    if (mode !== "menu" && !autoResetting) {
      sound.playVictory();
      game.triggerVictory(winner);
      showWinToast(msg);
    }
    if (mode === "ai" && !autoResetting) {
      counting = true;
      streak.hidden = true;
      taps = 0;
    }
    void refreshStellar();
  }
  renderArena(confirmedState);
  renderControls();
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
    synced = false;
    renderControls();
    setStatus("Reconnecting to the arena…", 2200);
    clearTimeout(retryRead);
    retryRead = window.setTimeout(refreshSession, 1800);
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
  return stellarState;
}

// True parallel fire — separate human & AI budgets so human mashing never starves the AI
function firePull(team: TeamId, who: "human" | "ai" = "human") {
  if (!active() || counting || !confirmedState || isSettleReady(confirmedState)) return;
  if (mode === "ai" && (team === toTeamId(side)) !== (who === "human")) return;
  if (who === "human" && humanInFlight >= MAX_HUMAN_IN_FLIGHT) {
    setStatus(`Syncing ${MAX_HUMAN_IN_FLIGHT} pulls…`, 1400);
    return;
  }
  if (who === "ai" && aiInFlight >= MAX_AI_IN_FLIGHT) return;

  const idx = toTeamIndex(team);
  if (who === "human") humanInFlight++;
  else aiInFlight++;
  if (idx === 0) pendingCobalt++;
  else pendingVermilion++;

  if (who === "ai") {
    if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
      bot.animate([{ scale: "1.1" }, { scale: "1" }], 140);
    }
  } else if (mode === "ai") {
    const now = performance.now();
    taps = now - lastTap < 360 ? taps + 1 : 1;
    lastTap = now;
    streak.hidden = taps < 3;
    streak.textContent = taps + "× pull streak";
    clearTimeout(streakTimer);
    streakTimer = window.setTimeout(() => streak.hidden = true, 600);
  }
  sound.playPull(idx, 1);
  game.triggerPull(idx, 1);
  pulseScore(idx);
  renderArena(confirmedState);

  return client.pullAs(who, team).then(
    ({ ms, block }) => {
      if (who === "human") humanInFlight = Math.max(0, humanInFlight - 1);
      else aiInFlight = Math.max(0, aiInFlight - 1);
      if (idx === 0) pendingCobalt = Math.max(0, pendingCobalt - 1);
      else pendingVermilion = Math.max(0, pendingVermilion - 1);
      lastLatencyMs = ms;
      if (active()) sound.playConfirm();
      game.triggerConfirm(idx);
      updateBlock(block);
      renderArena(confirmedState);
      void refreshSession();
    },
    (e: unknown) => {
      if (who === "human") humanInFlight = Math.max(0, humanInFlight - 1);
      else aiInFlight = Math.max(0, aiInFlight - 1);
      if (idx === 0) pendingCobalt = Math.max(0, pendingCobalt - 1);
      else pendingVermilion = Math.max(0, pendingVermilion - 1);
      if (who === "human" && needsTokens(e) && Date.now() - lastRefillAttempt > 4000) {
        lastRefillAttempt = Date.now();
        setStatus("Topping up session tokens…", 4000);
        void client.fund(true).then(() => setStatus("Ready to pull!", 1800), error => setStatus(whyNot(error), 4000));
      } else if (who === "ai" && needsTokens(e) && Date.now() - lastAiRefillAttempt > 4000) {
        lastAiRefillAttempt = Date.now();
        void client.prepareAI(true).catch(() => {});
      } else if (who === "human") {
        setStatus(whyNot(e), 3200);
      }
      renderArena(confirmedState);
      void refreshSession();
    },
  ).finally(renderControls);
}

const stopHolds: (() => void)[] = [];
const holdInterval = () => (mode === "ai" ? AI_HOLD_INTERVAL_MS : HOLD_INTERVAL_MS);
// Hold-to-pull button binding (slower in AI mode so tapping beats holding)
function bindPullButton(btn: HTMLButtonElement, team: TeamId) {
  let holdTimer: number | undefined;
  const stopHold = () => {
    btn.classList.remove("pressed");
    if (holdTimer !== undefined) {
      window.clearInterval(holdTimer);
      holdTimer = undefined;
    }
  };

  stopHolds.push(stopHold);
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
    }, holdInterval());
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
  }, holdInterval());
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
  if (mode === "ai" && e.code === "Space") return side;
  const k = e.key.toLowerCase();
  if (k === "a" || e.key === "ArrowLeft") return 0;
  if (k === "l" || e.key === "ArrowRight") return 1;
  return undefined;
}

window.addEventListener("keydown", (e) => {
  if (e.altKey || e.ctrlKey || e.metaKey) return;
  if (info.open || mode === "menu") return;
  if (e.key === "Escape") {
    void enter("menu");
    return;
  }
  const focusedControl = e.target instanceof HTMLButtonElement && e.target.matches(":focus-visible:not(.pedal)");
  if (e.code === "Space" && (!roundBannerEl.hidden || focusedControl)) return;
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
  for (const stop of stopHolds) stop();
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

  const contracts = await (await fetch("/app.json")).json() as AppContracts;
  const links = explorerLinks(contracts, GATEWAY);
  if (links.stellarContract) {
    $<HTMLAnchorElement>("link-stellar").href = links.stellarContract;
    $("link-stellar").hidden = false;
  }
  $<HTMLAnchorElement>("session-link").href = links.flybyStatus!;
  $("gateway").textContent = new URL(GATEWAY, location.href).host;
  flyby = await openFlyby(GATEWAY, { expect: contracts }).catch(() => undefined);
  client = new ArenaClient(flyby, contracts, sessionKeyFor(contracts.home));
  latestBlock = BigInt(flyby?.status.block ?? 0);
  const stellarBoot = refreshStellar();

  if (!flyby) {
    setStartup("error", "Flyby session offline · Showing last Stellar scoreboard");
    renderDefaultStatus();
    renderArena(await stellarBoot);
    window.setTimeout(() => setStartup("hidden"), 2600);
    return;
  }

  const [delegation] = await Promise.all([
    client.discoverDelegation(),
    client.fund().catch((e) => {
      console.warn("Initial faucet funding failed:", e);
      setStatus(whyNot(e), 4000);
    }),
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
  if (synced) setStartup("hidden");
}

const connected = boot().catch(error => setStartup("error", whyNot(error)));
