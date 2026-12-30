export interface GameVisualState {
  cyanPulls: number;
  emberPulls: number;
  balance: number; // emberPulls - cyanPulls, clamped [-25, 25]
  round: number;
  roundReady: boolean;
  inFlight: number;
}

export interface GameCanvasOptions {
  onSidePull?: (team: 0 | 1) => 0 | 1 | undefined;
}

interface Cloud {
  x: number; // normalized 0..1.25
  y: number; // normalized 0.05..0.32
  scale: number;
  speed: number;
  puffs: number;
}

interface DustParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  life: number;
  maxLife: number;
  color: string;
}

interface SparkParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  life: number;
  maxLife: number;
  color: string;
}

interface FloatText {
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  stroke: string;
  life: number;
  maxLife: number;
  scale: number;
}

interface ConfettiPiece {
  x: number;
  y: number;
  vx: number;
  vy: number;
  w: number;
  h: number;
  rot: number;
  vRot: number;
  spin: number;
  vSpin: number;
  color: string;
  life: number;
  maxLife: number;
}

interface RippleRing {
  x: number;
  y: number;
  r: number;
  maxR: number;
  life: number;
  maxLife: number;
  color: string;
}

interface GroundSpeck {
  nx: number;
  ny: number;
  r: number;
  alpha: number;
  dark: boolean;
}

interface GrassTuft {
  nx: number;
  h: number;
  blades: number;
  phase: number;
}

interface Spectator {
  nx: number;
  row: number;
  color: string;
  skin: string;
  phase: number;
}

interface RibbonNode {
  x: number;
  y: number;
}

interface AthleteConfig {
  offsetPxRatio: number; // offset from team's front player relative to character spacing
  scale: number;
  skin: string;
  hair: string;
  number: string;
  hatOrBand: "band" | "cap" | "band-alt";
}

const MAX_BALANCE = 25;
const TRACK_MARKS = [-25, -15, -5, 0, 5, 15, 25] as const;

const COBALT_TEAM = {
  jersey: "#2563eb",
  jerseyDark: "#1d4ed8",
  jerseyHi: "#60a5fa",
  shorts: "#1e293b",
  band: "#f8fafc",
  shoe: "#f8fafc",
  shoeTrim: "#1d4ed8",
  floatFill: "#2563eb",
  ripple: "rgba(37, 99, 235, 0.42)",
};

const VERMILION_TEAM = {
  jersey: "#ef4444",
  jerseyDark: "#dc2626",
  jerseyHi: "#fca5a5",
  shorts: "#27272a",
  band: "#fbbf24",
  shoe: "#fffbeb",
  shoeTrim: "#dc2626",
  floatFill: "#dc2626",
  ripple: "rgba(220, 38, 38, 0.42)",
};

const COBALT_ATHLETES: readonly AthleteConfig[] = [
  { offsetPxRatio: 0.0, scale: 0.98, skin: "#f1c29b", hair: "#3d2618", number: "3", hatOrBand: "band" },
  { offsetPxRatio: 1.0, scale: 1.02, skin: "#c98b63", hair: "#1f1612", number: "2", hatOrBand: "band-alt" },
  { offsetPxRatio: 2.05, scale: 1.08, skin: "#e6b08a", hair: "#6b3c1c", number: "1", hatOrBand: "band" },
];

const VERMILION_ATHLETES: readonly AthleteConfig[] = [
  { offsetPxRatio: 0.0, scale: 0.98, skin: "#d99f77", hair: "#2b1d14", number: "3", hatOrBand: "band" },
  { offsetPxRatio: 1.0, scale: 1.02, skin: "#f2c6a0", hair: "#8a4b22", number: "2", hatOrBand: "band-alt" },
  { offsetPxRatio: 2.05, scale: 1.08, skin: "#a96e4b", hair: "#181312", number: "1", hatOrBand: "band" },
];

const BUNTING_COLORS = ["#2563eb", "#f8fafc", "#ef4444", "#fbbf24", "#4d7c3f"] as const;
const CONFETTI_COBALT = ["#2563eb", "#60a5fa", "#fbbf24", "#f8fafc", "#38bdf8"] as const;
const CONFETTI_VERMILION = ["#dc2626", "#f87171", "#fbbf24", "#fff7ed", "#fb923c"] as const;
const CONFETTI_TIE = ["#2563eb", "#dc2626", "#fbbf24", "#f8fafc", "#4d7c3f"] as const;

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function seededRand(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export class GameCanvas {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly onSidePull: ((team: 0 | 1) => 0 | 1 | undefined) | undefined;
  private readonly resizeObserver: ResizeObserver | null;
  private readonly motionQuery: MediaQueryList | null;

  private width = 1;
  private height = 1;
  private dpr = 1;
  private rafId: number | null = null;
  private lastTs = 0;
  private elapsed = 0;
  private reducedMotion = false;
  private destroyed = false;

  // Game state
  private state: GameVisualState = {
    cyanPulls: 0,
    emberPulls: 0,
    balance: 0,
    round: 1,
    roundReady: false,
    inFlight: 0,
  };

  // Physics state
  private targetPos = 0; // clamped [-25, 25]
  private displayPos = 0;
  private velPos = 0;
  private pullEnergy: [number, number] = [0, 0];
  private heavePhase: [number, number] = [0, 0];
  private shakeMag = 0;
  private confirmFlash = 0;
  private confirmTeam: 0 | 1 = 0;
  private victoryTimer = 0;
  private victoryWinner: 0 | 1 | 2 | null = null;

  // Ribbon cloth trail (two tails)
  private ribbonA: RibbonNode[] = [];
  private ribbonB: RibbonNode[] = [];
  private ribbonInit = false;

  // Environment props (seeded deterministically)
  private readonly clouds: Cloud[] = [
    { x: 0.14, y: 0.14, scale: 1.0, speed: 0.0085, puffs: 4 },
    { x: 0.44, y: 0.09, scale: 0.78, speed: 0.0062, puffs: 3 },
    { x: 0.76, y: 0.17, scale: 1.15, speed: 0.0098, puffs: 4 },
    { x: 1.05, y: 0.11, scale: 0.85, speed: 0.0074, puffs: 3 },
  ];
  private readonly specks: GroundSpeck[] = [];
  private readonly grassTufts: GrassTuft[] = [];
  private readonly spectators: Spectator[] = [];

  // Particle pools
  private dust: DustParticle[] = [];
  private sparks: SparkParticle[] = [];
  private floats: FloatText[] = [];
  private confetti: ConfettiPiece[] = [];
  private ripples: RippleRing[] = [];

  private readonly handleResizeBound: () => void;
  private readonly handlePointerDownBound: (e: PointerEvent) => void;
  private readonly handleMotionChangeBound: (e: MediaQueryListEvent) => void;

  constructor(canvas: HTMLCanvasElement, opts?: GameCanvasOptions) {
    const context = canvas.getContext("2d");
    if (!context) {
      throw new Error("Could not acquire 2D canvas context.");
    }
    this.canvas = canvas;
    this.ctx = context;
    this.onSidePull = opts?.onSidePull;

    this.motionQuery =
      typeof window !== "undefined" && typeof window.matchMedia === "function"
        ? window.matchMedia("(prefers-reduced-motion: reduce)")
        : null;
    this.reducedMotion = this.motionQuery?.matches ?? false;
    this.handleMotionChangeBound = (e) => {
      this.reducedMotion = e.matches;
    };
    this.motionQuery?.addEventListener("change", this.handleMotionChangeBound);

    this.seedEnvironment();

    this.handleResizeBound = () => this.resize();
    this.handlePointerDownBound = (e) => this.handlePointerDown(e);

    this.canvas.addEventListener("pointerdown", this.handlePointerDownBound);
    window.addEventListener("resize", this.handleResizeBound);

    if (typeof ResizeObserver !== "undefined") {
      this.resizeObserver = new ResizeObserver(() => this.resize());
      this.resizeObserver.observe(this.canvas);
    } else {
      this.resizeObserver = null;
    }

    this.resize();
    this.lastTs = performance.now();
    this.loop(this.lastTs);
  }

  setState(state: GameVisualState): void {
    const prevReady = this.state.roundReady;
    const prevRound = this.state.round;
    this.state = {
      ...state,
      balance: clamp(state.balance, -MAX_BALANCE, MAX_BALANCE),
    };
    this.targetPos = this.state.balance;

    // Reset victory pose cleanly when a new round starts
    if (state.round > prevRound || (prevReady && !state.roundReady)) {
      if (this.victoryTimer < 1.8) {
        this.victoryWinner = null;
        this.victoryTimer = 0;
      }
    }
  }

  triggerPull(team: 0 | 1, power = 1): void {
    const p = clamp(power, 0.5, 5);
    const dir = team === 0 ? -1 : 1;

    // Spring impulse for snappy, tactile rope recoil
    this.velPos += dir * (7.5 + p * 2.1);
    this.pullEnergy[team] = Math.min(1.35, this.pullEnergy[team] + 0.52);
    this.heavePhase[team] += 1.45;
    this.shakeMag = Math.min(7, this.shakeMag + (this.reducedMotion ? 0.6 : 2.1));

    const layout = this.getLayout();
    const knotX = this.balanceToX(this.displayPos, layout);

    // Spawn clay dust puffs at the pulling team's heels
    const anchors = this.getTeamFootPositions(team, knotX, layout);
    for (let i = 0; i < anchors.length; i++) {
      const foot = anchors[i];
      if (!foot) continue;
      const count = i === 0 ? 3 : 2;
      for (let j = 0; j < count; j++) {
        this.spawnDust(foot.x, foot.y, dir);
      }
    }

    // Spawn crisp floating +1/+N above the anchor player
    const back = anchors[anchors.length - 1];
    if (back) {
      const label = p > 1 ? `+${Math.round(p)}` : "+1";
      const colors = team === 0 ? COBALT_TEAM : VERMILION_TEAM;
      this.floats.push({
        x: back.x + (Math.random() - 0.5) * 18,
        y: back.y - layout.charH * 1.18,
        vy: -56 - Math.random() * 24,
        text: label,
        color: colors.floatFill,
        stroke: "#fffdf8",
        life: 0,
        maxLife: 0.72,
        scale: p > 1 ? 1.24 : 1.0,
      });
    }

    this.capParticles();
  }

  triggerConfirm(team: 0 | 1): void {
    this.confirmFlash = 1.0;
    this.confirmTeam = team;

    const layout = this.getLayout();
    const knotX = this.balanceToX(this.displayPos, layout);
    const knotY = this.sampleRopeY(knotX, knotX, layout);
    const color = team === 0 ? "#60a5fa" : "#fca5a5";

    for (let i = 0; i < 6; i++) {
      const angle = (Math.PI * 2 * i) / 6 + Math.random() * 0.45;
      const speed = 38 + Math.random() * 52;
      this.sparks.push({
        x: knotX,
        y: knotY,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 18,
        r: 2.2 + Math.random() * 2.2,
        life: 0,
        maxLife: 0.34 + Math.random() * 0.14,
        color: i % 2 === 0 ? "#fef08a" : color,
      });
    }
    this.capParticles();
  }

  triggerVictory(winner: 0 | 1 | 2): void {
    this.victoryWinner = winner;
    this.victoryTimer = 4.2;
    this.shakeMag = Math.max(this.shakeMag, this.reducedMotion ? 1.2 : 5.5);

    const palette =
      winner === 0 ? CONFETTI_COBALT : winner === 1 ? CONFETTI_VERMILION : CONFETTI_TIE;
    const count = this.reducedMotion ? 36 : 96;
    const originX =
      winner === 0 ? this.width * 0.28 : winner === 1 ? this.width * 0.72 : this.width * 0.5;
    const originY = this.height * 0.36;

    for (let i = 0; i < count; i++) {
      const spread = (Math.random() - 0.5) * this.width * 0.55;
      const color = palette[i % palette.length] ?? "#fbbf24";
      this.confetti.push({
        x: originX + spread * 0.35,
        y: originY + (Math.random() - 0.5) * 40,
        vx: (Math.random() - 0.5) * 320 + (winner === 0 ? -40 : winner === 1 ? 40 : 0),
        vy: -240 - Math.random() * 280,
        w: 6 + Math.random() * 6,
        h: 4 + Math.random() * 4,
        rot: Math.random() * Math.PI * 2,
        vRot: (Math.random() - 0.5) * 10,
        spin: Math.random() * Math.PI * 2,
        vSpin: 3 + Math.random() * 6,
        color,
        life: 0,
        maxLife: 2.6 + Math.random() * 1.6,
      });
    }
    this.capParticles();
  }

  destroy(): void {
    this.destroyed = true;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.canvas.removeEventListener("pointerdown", this.handlePointerDownBound);
    window.removeEventListener("resize", this.handleResizeBound);
    this.resizeObserver?.disconnect();
    this.motionQuery?.removeEventListener("change", this.handleMotionChangeBound);
  }

  private handlePointerDown(e: PointerEvent): void {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    if (!this.onSidePull) return;

    const rect = this.canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const team = this.onSidePull(x < rect.width * 0.5 ? 0 : 1);
    if (team === undefined) return;

    this.ripples.push({
      x,
      y,
      r: 8,
      maxR: 62,
      life: 0,
      maxLife: 0.42,
      color: team === 0 ? COBALT_TEAM.ripple : VERMILION_TEAM.ripple,
    });
  }

  private seedEnvironment(): void {
    const rand = seededRand(42077);
    for (let i = 0; i < 150; i++) {
      this.specks.push({
        nx: rand(),
        ny: rand(),
        r: 0.9 + rand() * 2.2,
        alpha: 0.08 + rand() * 0.14,
        dark: rand() > 0.35,
      });
    }
    for (let i = 0; i < 34; i++) {
      this.grassTufts.push({
        nx: i / 33 + (rand() - 0.5) * 0.025,
        h: 7 + rand() * 11,
        blades: 3 + Math.floor(rand() * 2),
        phase: rand() * Math.PI * 2,
      });
    }
    const shirtPalette = [
      "#2563eb",
      "#3b82f6",
      "#ef4444",
      "#f97316",
      "#facc15",
      "#f8fafc",
      "#16a34a",
      "#78716c",
    ];
    const skinPalette = ["#f1c29b", "#d99f77", "#b87a52", "#f6d1b0", "#8e593c"];
    for (let row = 0; row < 3; row++) {
      const count = 42 - row * 4;
      for (let i = 0; i < count; i++) {
        this.spectators.push({
          nx: (i + 0.3 + (rand() - 0.5) * 0.45) / count,
          row,
          color: shirtPalette[Math.floor(rand() * shirtPalette.length)] ?? "#f8fafc",
          skin: skinPalette[Math.floor(rand() * skinPalette.length)] ?? "#f1c29b",
          phase: rand() * Math.PI * 2,
        });
      }
    }
  }

  private resize(): void {
    const rect = this.canvas.getBoundingClientRect();
    const w = Math.max(1, Math.round(rect.width || window.innerWidth));
    const h = Math.max(1, Math.round(rect.height || window.innerHeight));
    const dpr = Math.min(2, window.devicePixelRatio || 1);

    this.width = w;
    this.height = h;
    this.dpr = dpr;

    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  private getLayout() {
    const w = this.width;
    const h = this.height;
    const horizonY = h * 0.55;
    const groundTopY = h * 0.565;
    const footY = h * 0.725;
    const trackHalfW = clamp(w * 0.36, 120, 420);
    const centerX = w * 0.5;
    const charH = clamp(Math.min(h * 0.165, w * 0.088), 54, 118);
    const charGap = charH * 0.66;
    const frontOffset = clamp(charH * 0.72, 42, 92);
    const ropeBaseY = footY - charH * 0.45;
    return { w, h, horizonY, groundTopY, footY, trackHalfW, centerX, charH, charGap, frontOffset, ropeBaseY };
  }

  private balanceToX(balance: number, layout: ReturnType<GameCanvas["getLayout"]>): number {
    return layout.centerX + (balance / MAX_BALANCE) * layout.trackHalfW;
  }

  private sampleRopeY(
    x: number,
    knotX: number,
    layout: ReturnType<GameCanvas["getLayout"]>,
  ): number {
    const energy = this.pullEnergy[0] + this.pullEnergy[1];
    const speedFactor = clamp(Math.abs(this.velPos) / 14 + energy * 0.7, 0, 1);
    const tensionSag = (1 - speedFactor) * Math.max(4, layout.charH * 0.09);
    const spanHalf = layout.frontOffset + layout.charGap * 2.15;
    const norm = clamp((x - knotX) / spanHalf, -1, 1);
    const sag = tensionSag * (1 - norm * norm);
    const vibrate =
      this.reducedMotion
        ? 0
        : Math.sin(this.elapsed * 42 + norm * 5.2) *
          (0.6 + speedFactor * 2.1) *
          (1 - Math.abs(norm) * 0.45);
    return layout.ropeBaseY + sag + vibrate;
  }

  private getTeamFootPositions(
    team: 0 | 1,
    knotX: number,
    layout: ReturnType<GameCanvas["getLayout"]>,
  ): { x: number; y: number }[] {
    const dir = team === 0 ? -1 : 1;
    const athletes = team === 0 ? COBALT_ATHLETES : VERMILION_ATHLETES;
    const out: { x: number; y: number }[] = [];
    for (let i = 0; i < athletes.length; i++) {
      const cfg = athletes[i];
      if (!cfg) continue;
      out.push({
        x: knotX + dir * (layout.frontOffset + cfg.offsetPxRatio * layout.charGap),
        y: layout.footY + (i % 2 === 1 ? 4 : 0),
      });
    }
    return out;
  }

  private spawnDust(footX: number, footY: number, pullDir: number): void {
    const colors = ["#d8a577", "#c6895a", "#e6c39d", "#a96c40"];
    this.dust.push({
      x: footX + (Math.random() - 0.5) * 18,
      y: footY - 2 + (Math.random() - 0.5) * 6,
      vx: -pullDir * (28 + Math.random() * 68) + (Math.random() - 0.5) * 20,
      vy: -20 - Math.random() * 44,
      r: 4 + Math.random() * 8,
      life: 0,
      maxLife: 0.4 + Math.random() * 0.34,
      color: colors[Math.floor(Math.random() * colors.length)] ?? "#d8a577",
    });
  }

  private capParticles(): void {
    if (this.dust.length > 140) this.dust.splice(0, this.dust.length - 140);
    if (this.sparks.length > 60) this.sparks.splice(0, this.sparks.length - 60);
    if (this.floats.length > 24) this.floats.splice(0, this.floats.length - 24);
    if (this.confetti.length > 150) this.confetti.splice(0, this.confetti.length - 150);
    if (this.ripples.length > 16) this.ripples.splice(0, this.ripples.length - 16);
  }

  private loop(ts: number): void {
    if (this.destroyed) return;
    const rawDt = (ts - this.lastTs) / 1000;
    this.lastTs = ts;
    const dt = clamp(rawDt, 0.001, 0.05);

    this.update(dt);
    this.render();

    this.rafId = requestAnimationFrame((next) => this.loop(next));
  }

  private update(dt: number): void {
    this.elapsed += dt;

    // 1. Rope spring physics tracking targetPos
    const stiffness = 62;
    const damping = 10.5;
    const accel = (this.targetPos - this.displayPos) * stiffness - this.velPos * damping;
    this.velPos += accel * dt;
    this.displayPos = clamp(this.displayPos + this.velPos * dt, -MAX_BALANCE - 1.2, MAX_BALANCE + 1.2);

    // 2. Team heave energy decay
    const decay = Math.exp(-dt * 4.2);
    this.pullEnergy[0] *= decay;
    this.pullEnergy[1] *= decay;
    this.heavePhase[0] += dt * (2.6 + this.pullEnergy[0] * 10);
    this.heavePhase[1] += dt * (2.6 + this.pullEnergy[1] * 10);

    // 3. Camera shake & confirm flash
    this.shakeMag *= Math.exp(-dt * 12);
    if (this.shakeMag < 0.05) this.shakeMag = 0;
    this.confirmFlash = Math.max(0, this.confirmFlash - dt * 3.8);

    if (this.victoryTimer > 0) {
      this.victoryTimer = Math.max(0, this.victoryTimer - dt);
      if (this.victoryTimer === 0) {
        this.victoryWinner = null;
      }
    }

    // 4. Clouds drift
    const cloudScale = this.reducedMotion ? 0.2 : 1;
    for (const c of this.clouds) {
      c.x += c.speed * dt * cloudScale;
      if (c.x > 1.22) c.x = -0.22;
    }

    // 5. Ribbon cloth tails trailing rope knot
    const layout = this.getLayout();
    const knotX = this.balanceToX(this.displayPos, layout);
    const knotY = this.sampleRopeY(knotX, knotX, layout) + 3;
    this.updateRibbon(knotX, knotY, dt);

    // 6. Particles
    for (let i = this.dust.length - 1; i >= 0; i--) {
      const p = this.dust[i];
      if (!p) continue;
      p.life += dt;
      if (p.life >= p.maxLife) {
        this.dust.splice(i, 1);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= Math.exp(-dt * 3.5);
      p.vy -= 14 * dt; // gently floats up
      p.r += 16 * dt;
    }

    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const s = this.sparks[i];
      if (!s) continue;
      s.life += dt;
      if (s.life >= s.maxLife) {
        this.sparks.splice(i, 1);
        continue;
      }
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.vy += 120 * dt;
    }

    for (let i = this.floats.length - 1; i >= 0; i--) {
      const f = this.floats[i];
      if (!f) continue;
      f.life += dt;
      if (f.life >= f.maxLife) {
        this.floats.splice(i, 1);
        continue;
      }
      f.y += f.vy * dt;
      f.vy *= Math.exp(-dt * 2.2);
    }

    for (let i = this.confetti.length - 1; i >= 0; i--) {
      const c = this.confetti[i];
      if (!c) continue;
      c.life += dt;
      if (c.life >= c.maxLife) {
        this.confetti.splice(i, 1);
        continue;
      }
      c.vy += 420 * dt;
      c.vx *= Math.exp(-dt * 1.1);
      c.vx += Math.sin(this.elapsed * 5 + c.spin) * 28 * dt;
      c.x += c.vx * dt;
      c.y += c.vy * dt;
      c.rot += c.vRot * dt;
      c.spin += c.vSpin * dt;
    }

    for (let i = this.ripples.length - 1; i >= 0; i--) {
      const r = this.ripples[i];
      if (!r) continue;
      r.life += dt;
      if (r.life >= r.maxLife) {
        this.ripples.splice(i, 1);
        continue;
      }
      r.r = 8 + (r.maxR - 8) * (1 - Math.pow(1 - r.life / r.maxLife, 2));
    }
  }

  private updateRibbon(knotX: number, knotY: number, dt: number): void {
    const segLen = clamp(this.height * 0.015, 7, 13);
    if (!this.ribbonInit) {
      this.ribbonA = Array.from({ length: 6 }, (_, i) => ({ x: knotX - i * 3, y: knotY + i * segLen }));
      this.ribbonB = Array.from({ length: 6 }, (_, i) => ({ x: knotX + i * 3, y: knotY + i * segLen }));
      this.ribbonInit = true;
    }

    const windX = Math.sin(this.elapsed * 3.1) * (this.reducedMotion ? 8 : 26) - this.velPos * 4.5;
    const stepTail = (tail: RibbonNode[], side: number) => {
      const root = tail[0];
      if (!root) return;
      root.x = knotX + side * 4;
      root.y = knotY + 4;
      for (let i = 1; i < tail.length; i++) {
        const prev = tail[i - 1];
        const curr = tail[i];
        if (!prev || !curr) continue;
        curr.x += (windX + side * 14 + Math.sin(this.elapsed * 6 + i * 1.1) * 18) * dt;
        curr.y += 140 * dt;
        const dx = curr.x - prev.x;
        const dy = curr.y - prev.y;
        const dist = Math.hypot(dx, dy) || 1;
        curr.x = prev.x + (dx / dist) * segLen;
        curr.y = prev.y + (dy / dist) * segLen;
      }
    };
    stepTail(this.ribbonA, -1);
    stepTail(this.ribbonB, 1);
  }

  private render(): void {
    const ctx = this.ctx;
    const layout = this.getLayout();
    const { w, h } = layout;

    ctx.save();
    if (this.shakeMag > 0.05) {
      const sx = (Math.random() - 0.5) * this.shakeMag * 2;
      const sy = (Math.random() - 0.5) * this.shakeMag * 1.1;
      ctx.translate(sx, sy);
    }

    this.drawSkyAndSun(ctx, layout);
    this.drawClouds(ctx, layout);
    this.drawStadiumBackdrop(ctx, layout);
    this.drawBunting(ctx, layout);
    this.drawFenceAndGrass(ctx, layout);
    this.drawClayArena(ctx, layout);
    this.drawRipples(ctx);

    const knotX = this.balanceToX(this.displayPos, layout);

    // Draw dust behind/under feet slightly before characters
    this.drawDust(ctx, true);

    // Draw braided rope segment behind back hands (slight layering depth)
    this.drawAthletesAndRope(ctx, knotX, layout);

    // Foreground dust puffs, sparks, floating +1s, confetti
    this.drawDust(ctx, false);
    this.drawSparks(ctx);
    this.drawFloats(ctx);
    this.drawConfetti(ctx);

    // Subtle sunlit vignette framing bottom edges for crisp button readability
    const vignette = ctx.createLinearGradient(0, h * 0.8, 0, h);
    vignette.addColorStop(0, "rgba(72, 38, 16, 0)");
    vignette.addColorStop(1, "rgba(58, 30, 12, 0.36)");
    ctx.fillStyle = vignette;
    ctx.fillRect(0, h * 0.8, w, h * 0.2);

    ctx.restore();
  }

  private drawSkyAndSun(
    ctx: CanvasRenderingContext2D,
    layout: ReturnType<GameCanvas["getLayout"]>,
  ): void {
    const { w, horizonY } = layout;
    const sky = ctx.createLinearGradient(0, 0, 0, horizonY);
    sky.addColorStop(0, "#f7efe0");
    sky.addColorStop(0.58, "#f2e2c6");
    sky.addColorStop(1, "#e8d1ac");
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, horizonY + 12);

    // Warm golden-hour sun glow (upper left-center)
    const sunX = w * 0.22;
    const sunY = horizonY * 0.42;
    const glowR = Math.max(120, w * 0.26);
    const sunGlow = ctx.createRadialGradient(sunX, sunY, 12, sunX, sunY, glowR);
    sunGlow.addColorStop(0, "rgba(255, 248, 214, 0.92)");
    sunGlow.addColorStop(0.28, "rgba(255, 232, 168, 0.42)");
    sunGlow.addColorStop(1, "rgba(255, 224, 150, 0)");
    ctx.fillStyle = sunGlow;
    ctx.beginPath();
    ctx.arc(sunX, sunY, glowR, 0, Math.PI * 2);
    ctx.fill();

    // Crisp sun disc
    ctx.fillStyle = "rgba(255, 250, 230, 0.88)";
    ctx.beginPath();
    ctx.arc(sunX, sunY, clamp(w * 0.032, 22, 42), 0, Math.PI * 2);
    ctx.fill();
  }

  private drawClouds(
    ctx: CanvasRenderingContext2D,
    layout: ReturnType<GameCanvas["getLayout"]>,
  ): void {
    const { w, horizonY } = layout;
    for (const c of this.clouds) {
      const cx = c.x * w;
      const cy = c.y * horizonY;
      const s = c.scale * clamp(w / 1100, 0.68, 1.15);

      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(s, s);

      // Soft warm underside
      ctx.fillStyle = "rgba(232, 211, 179, 0.55)";
      ctx.beginPath();
      ctx.roundRect(-52, 2, 104, 22, 11);
      ctx.fill();

      // Sunlit cream puffs
      ctx.fillStyle = "rgba(255, 252, 244, 0.86)";
      ctx.beginPath();
      ctx.arc(-28, 2, 18, 0, Math.PI * 2);
      ctx.arc(-4, -10, 26, 0, Math.PI * 2);
      ctx.arc(24, -2, 21, 0, Math.PI * 2);
      if (c.puffs >= 4) ctx.arc(40, 6, 14, 0, Math.PI * 2);
      ctx.roundRect(-44, -2, 92, 20, 10);
      ctx.fill();

      ctx.restore();
    }
  }

  private drawStadiumBackdrop(
    ctx: CanvasRenderingContext2D,
    layout: ReturnType<GameCanvas["getLayout"]>,
  ): void {
    const { w, horizonY } = layout;

    // Distant warm hills silhouette
    ctx.fillStyle = "#dac5a4";
    ctx.beginPath();
    ctx.moveTo(0, horizonY);
    ctx.quadraticCurveTo(w * 0.18, horizonY - 58, w * 0.42, horizonY - 26);
    ctx.quadraticCurveTo(w * 0.68, horizonY - 72, w, horizonY - 24);
    ctx.lineTo(w, horizonY + 12);
    ctx.lineTo(0, horizonY + 12);
    ctx.closePath();
    ctx.fill();

    // Main grandstand silhouette
    const standTop = horizonY - clamp(horizonY * 0.25, 58, 118);
    const standLeft = w * 0.04;
    const standW = w * 0.92;
    const standH = horizonY - standTop + 2;

    // Stadium side towers
    ctx.fillStyle = "#bda482";
    const towerW = clamp(w * 0.045, 24, 52);
    ctx.fillRect(standLeft - towerW * 0.4, standTop - 16, towerW, standH + 16);
    ctx.fillRect(standLeft + standW - towerW * 0.6, standTop - 16, towerW, standH + 16);

    // Bleacher base
    ctx.fillStyle = "#c9b08e";
    ctx.fillRect(standLeft, standTop + 16, standW, standH - 16);

    // Bleacher horizontal step stripes
    ctx.fillStyle = "#b59a77";
    for (let r = 0; r < 3; r++) {
      const ry = standTop + 30 + r * ((standH - 36) / 3);
      ctx.fillRect(standLeft, ry, standW, 4);
    }

    // Subtle excited crowd bobbing silhouettes!
    const hype =
      this.victoryWinner !== null
        ? 1
        : clamp((Math.abs(this.displayPos) - 10) / 14, 0, 0.8) +
          (this.pullEnergy[0] + this.pullEnergy[1]) * 0.2;
    const crowdWave = this.reducedMotion ? 0 : hype;

    for (const sp of this.spectators) {
      const sx = standLeft + 10 + sp.nx * (standW - 20);
      const rowBase = standTop + 28 + sp.row * ((standH - 34) / 3);
      const bounce =
        crowdWave > 0.02
          ? Math.abs(Math.sin(this.elapsed * (4.5 + crowdWave * 4) + sp.phase)) * (1.8 + crowdWave * 5.2)
          : 0;
      const sy = rowBase - bounce;

      ctx.globalAlpha = 0.56;
      ctx.fillStyle = sp.color;
      ctx.beginPath();
      ctx.roundRect(sx - 4, sy - 6, 8, 9, 3);
      ctx.fill();
      ctx.fillStyle = sp.skin;
      ctx.beginPath();
      ctx.arc(sx, sy - 9, 3.2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // Warm cream pavilion canopy roof with gentle scalloped edge
    ctx.fillStyle = "#dfd0b6";
    ctx.beginPath();
    ctx.moveTo(standLeft - 12, standTop + 16);
    ctx.lineTo(standLeft + 8, standTop);
    ctx.lineTo(standLeft + standW - 8, standTop);
    ctx.lineTo(standLeft + standW + 12, standTop + 16);
    ctx.closePath();
    ctx.fill();

    // Subtle canopy underside shadow
    ctx.fillStyle = "rgba(110, 82, 50, 0.25)";
    ctx.fillRect(standLeft - 8, standTop + 15, standW + 16, 4);

    // Tall pennant poles at each end of grandstand
    const poleHeights = [
      { x: standLeft + 6, color: "#2563eb" },
      { x: standLeft + standW - 6, color: "#dc2626" },
    ];
    for (const p of poleHeights) {
      ctx.strokeStyle = "#8a6d4b";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(p.x, standTop + 4);
      ctx.lineTo(p.x, standTop - 38);
      ctx.stroke();

      const wave = this.reducedMotion ? 0 : Math.sin(this.elapsed * 4.2 + p.x) * 4;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.moveTo(p.x, standTop - 37);
      ctx.lineTo(p.x + (p.x < w * 0.5 ? 28 : -28), standTop - 29 + wave);
      ctx.lineTo(p.x, standTop - 21);
      ctx.closePath();
      ctx.fill();
    }
  }

  private drawBunting(
    ctx: CanvasRenderingContext2D,
    layout: ReturnType<GameCanvas["getLayout"]>,
  ): void {
    const { w, horizonY } = layout;
    const sway = this.reducedMotion ? 0 : Math.sin(this.elapsed * 2.1) * 4.5;
    const strings = [
      { x1: -10, y1: horizonY * 0.44, x2: w * 0.36, y2: horizonY * 0.57, sag: 34, count: 10 },
      { x1: w * 0.64, y1: horizonY * 0.57, x2: w + 10, y2: horizonY * 0.44, sag: 34, count: 10 },
    ];

    for (const s of strings) {
      const mx = (s.x1 + s.x2) * 0.5;
      const my = (s.y1 + s.y2) * 0.5 + s.sag + sway;

      // Cord
      ctx.strokeStyle = "rgba(110, 82, 50, 0.55)";
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(s.x1, s.y1);
      ctx.quadraticCurveTo(mx, my, s.x2, s.y2);
      ctx.stroke();

      // Pennant triangles
      for (let i = 1; i < s.count; i++) {
        const t = i / s.count;
        const tNext = (i + 0.72) / s.count;
        const p0x = (1 - t) * (1 - t) * s.x1 + 2 * (1 - t) * t * mx + t * t * s.x2;
        const p0y = (1 - t) * (1 - t) * s.y1 + 2 * (1 - t) * t * my + t * t * s.y2;
        const p1x =
          (1 - tNext) * (1 - tNext) * s.x1 +
          2 * (1 - tNext) * tNext * mx +
          tNext * tNext * s.x2;
        const p1y =
          (1 - tNext) * (1 - tNext) * s.y1 +
          2 * (1 - tNext) * tNext * my +
          tNext * tNext * s.y2;
        const tipWave = this.reducedMotion ? 0 : Math.sin(this.elapsed * 3.8 + i * 0.7) * 2.6;

        ctx.fillStyle = BUNTING_COLORS[i % BUNTING_COLORS.length] ?? "#fbbf24";
        ctx.beginPath();
        ctx.moveTo(p0x, p0y);
        ctx.lineTo(p1x, p1y);
        ctx.lineTo((p0x + p1x) * 0.5 + tipWave, (p0y + p1y) * 0.5 + 16);
        ctx.closePath();
        ctx.fill();
      }
    }
  }

  private drawFenceAndGrass(
    ctx: CanvasRenderingContext2D,
    layout: ReturnType<GameCanvas["getLayout"]>,
  ): void {
    const { w, horizonY, groundTopY } = layout;

    // Grass strip behind the clay arena
    const grass = ctx.createLinearGradient(0, horizonY - 10, 0, groundTopY + 12);
    grass.addColorStop(0, "#6fa052");
    grass.addColorStop(1, "#4e7a37");
    ctx.fillStyle = grass;
    ctx.fillRect(0, horizonY - 8, w, groundTopY - horizonY + 18);

    // Classic white wooden stadium rail
    const railY = horizonY - 2;
    ctx.fillStyle = "#f7f1e5";
    ctx.fillRect(0, railY - 14, w, 4.5);
    ctx.fillStyle = "#e6dcc8";
    ctx.fillRect(0, railY - 4, w, 3.5);

    const postSpacing = clamp(w / 14, 62, 110);
    for (let x = 20; x < w; x += postSpacing) {
      ctx.fillStyle = "#f0e7d6";
      ctx.fillRect(x, railY - 18, 6, 22);
      ctx.fillStyle = "rgba(70, 50, 30, 0.16)";
      ctx.fillRect(x + 4, railY - 18, 2, 22);
    }

    // Lush tufts of grass along clay border
    for (const tuft of this.grassTufts) {
      const tx = tuft.nx * w;
      const ty = groundTopY + 3;
      const bend = this.reducedMotion ? 0 : Math.sin(this.elapsed * 2.2 + tuft.phase) * 2;
      ctx.strokeStyle = "#5c8a47";
      ctx.lineWidth = 2.4;
      ctx.lineCap = "round";
      for (let b = 0; b < tuft.blades; b++) {
        const spread = (b - (tuft.blades - 1) * 0.5) * 4.5;
        ctx.beginPath();
        ctx.moveTo(tx + spread * 0.4, ty);
        ctx.quadraticCurveTo(tx + spread * 0.8 + bend * 0.5, ty - tuft.h * 0.5, tx + spread + bend, ty - tuft.h);
        ctx.stroke();
      }
    }
  }

  private drawClayArena(
    ctx: CanvasRenderingContext2D,
    layout: ReturnType<GameCanvas["getLayout"]>,
  ): void {
    const { w, h, groundTopY, footY, centerX, trackHalfW } = layout;

    // Warm terracotta/clay ground base
    const clay = ctx.createLinearGradient(0, groundTopY, 0, h);
    clay.addColorStop(0, "#d49664");
    clay.addColorStop(0.28, "#c9895b");
    clay.addColorStop(0.7, "#b67446");
    clay.addColorStop(1, "#9a5c32");
    ctx.fillStyle = clay;
    ctx.fillRect(0, groundTopY, w, h - groundTopY);

    // Sunlit top clay rim edge
    ctx.fillStyle = "rgba(255, 229, 190, 0.34)";
    ctx.fillRect(0, groundTopY, w, 4);

    // Subtle procedural clay grain / pebbles (static seeded positions)
    for (const sp of this.specks) {
      ctx.fillStyle = sp.dark
        ? `rgba(88, 46, 20, ${sp.alpha})`
        : `rgba(247, 219, 182, ${sp.alpha * 0.9})`;
      ctx.beginPath();
      ctx.ellipse(
        sp.nx * w,
        groundTopY + 8 + sp.ny * (h - groundTopY - 12),
        sp.r * 1.4,
        sp.r * 0.75,
        0,
        0,
        Math.PI * 2,
      );
      ctx.fill();
    }

    // Subtle Cobalt / Vermilion endzone washes past -25 / +25
    const leftWinX = this.balanceToX(-25, layout);
    const rightWinX = this.balanceToX(25, layout);

    ctx.fillStyle = "rgba(37, 99, 235, 0.14)";
    ctx.fillRect(0, groundTopY + 2, leftWinX, h - groundTopY);

    ctx.fillStyle = "rgba(220, 38, 38, 0.14)";
    ctx.fillRect(rightWinX, groundTopY + 2, w - rightWinX, h - groundTopY);

    // Crisp horizontal chalk boundary lines
    const topLineY = groundTopY + 20;
    const botLineY = footY + clamp(h * 0.085, 36, 62);
    ctx.strokeStyle = "rgba(255, 250, 240, 0.65)";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(0, topLineY);
    ctx.lineTo(w, topLineY);
    ctx.moveTo(0, botLineY);
    ctx.lineTo(w, botLineY);
    ctx.stroke();

    // Yard markers at -25, -15, -5, 0, +5, +15, +25
    for (const mark of TRACK_MARKS) {
      const mx = this.balanceToX(mark, layout);
      const isWin = mark === -25 || mark === 25;
      const isCenter = mark === 0;
      const slant = ((mx - centerX) / trackHalfW) * 26;

      if (isWin) {
        // Diagonal yellow/charcoal hazard stripe win line
        this.drawHazardStripeLine(ctx, mx, topLineY, mx + slant, botLineY, mark < 0 ? "#2563eb" : "#dc2626");
      } else {
        ctx.strokeStyle = isCenter ? "rgba(255, 252, 244, 0.9)" : "rgba(255, 248, 235, 0.55)";
        ctx.lineWidth = isCenter ? 5 : 2.5;
        ctx.beginPath();
        ctx.moveTo(mx, topLineY);
        ctx.lineTo(mx + slant, botLineY);
        ctx.stroke();
      }

      // Ground chalk number
      ctx.save();
      ctx.font = `700 ${isWin || isCenter ? 13 : 11}px "DM Sans", system-ui, sans-serif`;
      ctx.textAlign = "center";
      ctx.fillStyle = isWin ? "#fff8eb" : "rgba(255, 248, 236, 0.78)";
      const label = mark > 0 ? `+${mark}` : `${mark}`;
      ctx.fillText(label, mx + slant * 1.18, botLineY + 17);
      ctx.restore();
    }

    // Small wooden corner win flags behind the ±25 lines
    this.drawCornerFlag(ctx, leftWinX, topLineY - 2, "#2563eb", 1);
    this.drawCornerFlag(ctx, rightWinX, topLineY - 2, "#dc2626", -1);

    // Sunken mud/chalk pit right at center (0)
    const pitRx = clamp(trackHalfW * 0.145, 32, 58);
    const pitRy = clamp(layout.charH * 0.24, 15, 26);
    const pitY = footY + 4;

    // White chalk outer ring around pit
    ctx.strokeStyle = "rgba(255, 248, 234, 0.55)";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.ellipse(centerX, pitY, pitRx + 6, pitRy + 4, 0, 0, Math.PI * 2);
    ctx.stroke();

    // Recessed dark pit shadow rim
    ctx.fillStyle = "#52321b";
    ctx.beginPath();
    ctx.ellipse(centerX, pitY, pitRx, pitRy, 0, 0, Math.PI * 2);
    ctx.fill();

    // Wet mud pool inner fill
    const mudGrad = ctx.createRadialGradient(centerX - pitRx * 0.2, pitY + 2, 4, centerX, pitY + 4, pitRx);
    mudGrad.addColorStop(0, "#754b2c");
    mudGrad.addColorStop(0.65, "#59371e");
    mudGrad.addColorStop(1, "#3f2412");
    ctx.fillStyle = mudGrad;
    ctx.beginPath();
    ctx.ellipse(centerX, pitY + 3.5, pitRx * 0.9, pitRy * 0.82, 0, 0, Math.PI * 2);
    ctx.fill();

    // Glossy mud puddle glint
    ctx.fillStyle = "rgba(255, 232, 200, 0.16)";
    ctx.beginPath();
    ctx.ellipse(centerX - pitRx * 0.22, pitY + 2, pitRx * 0.3, pitRy * 0.22, -0.1, 0, Math.PI * 2);
    ctx.fill();
  }

  private drawHazardStripeLine(
    ctx: CanvasRenderingContext2D,
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    accent: string,
  ): void {
    const stripW = 12;
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(x1 - stripW * 0.5, y1);
    ctx.lineTo(x1 + stripW * 0.5, y1);
    ctx.lineTo(x2 + stripW * 0.5, y2);
    ctx.lineTo(x2 - stripW * 0.5, y2);
    ctx.closePath();
    ctx.fillStyle = "#f5c43d";
    ctx.fill();
    ctx.clip();

    ctx.strokeStyle = "#2d2926";
    ctx.lineWidth = 6;
    const minX = Math.min(x1, x2) - 24;
    const maxX = Math.max(x1, x2) + 24;
    for (let y = y1 - 24; y < y2 + 24; y += 16) {
      ctx.beginPath();
      ctx.moveTo(minX, y);
      ctx.lineTo(maxX, y + 18);
      ctx.stroke();
    }
    ctx.restore();

    // Crisp side edge glow in winning team color
    ctx.strokeStyle = accent;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  }

  private drawCornerFlag(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    color: string,
    dir: 1 | -1,
  ): void {
    ctx.strokeStyle = "#5c4028";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(x, y + 4);
    ctx.lineTo(x, y - 34);
    ctx.stroke();

    const wave = this.reducedMotion ? 0 : Math.sin(this.elapsed * 4.6 + x * 0.1) * 3;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(x, y - 33);
    ctx.lineTo(x + dir * 20, y - 26 + wave);
    ctx.lineTo(x, y - 19);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = "#fbbf24";
    ctx.beginPath();
    ctx.arc(x, y - 35, 3, 0, Math.PI * 2);
    ctx.fill();
  }

  private drawAthletesAndRope(
    ctx: CanvasRenderingContext2D,
    knotX: number,
    layout: ReturnType<GameCanvas["getLayout"]>,
  ): void {
    // Ground shadows under all 6 athletes
    for (const team of [0, 1] as const) {
      const feet = this.getTeamFootPositions(team, knotX, layout);
      for (const f of feet) {
        ctx.fillStyle = "rgba(62, 32, 12, 0.28)";
        ctx.beginPath();
        ctx.ellipse(f.x, f.y + 4, layout.charH * 0.34, layout.charH * 0.085, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Determine back/front draw order so center pit characters layer cleanly
    const drawTeamBody = (team: 0 | 1) => {
      const dir = team === 0 ? -1 : 1;
      const athletes = team === 0 ? COBALT_ATHLETES : VERMILION_ATHLETES;
      const palette = team === 0 ? COBALT_TEAM : VERMILION_TEAM;
      const feet = this.getTeamFootPositions(team, knotX, layout);
      for (let i = athletes.length - 1; i >= 0; i--) {
        const cfg = athletes[i];
        const f = feet[i];
        if (!cfg || !f) continue;
        const gripY = this.sampleRopeY(f.x - dir * layout.charH * 0.12, knotX, layout);
        this.drawAthlete(ctx, f.x, f.y, gripY, team, cfg, palette, layout, i);
      }
    };

    // Draw athlete bodies (back-to-front per side), then thick braided rope across their grip,
    // then overlay gripping front hands so they truly clasp the rope!
    drawTeamBody(0);
    drawTeamBody(1);

    this.drawBraidedRope(ctx, knotX, layout);
    this.drawCenterRibbon(ctx, knotX, layout);

    // Draw front-arm hands gripping the rope
    for (const team of [0, 1] as const) {
      const dir = team === 0 ? -1 : 1;
      const athletes = team === 0 ? COBALT_ATHLETES : VERMILION_ATHLETES;
      const feet = this.getTeamFootPositions(team, knotX, layout);
      for (let i = athletes.length - 1; i >= 0; i--) {
        const cfg = athletes[i];
        const f = feet[i];
        if (!cfg || !f) continue;
        const gripY = this.sampleRopeY(f.x - dir * layout.charH * 0.12, knotX, layout);
        this.drawGripHands(ctx, f.x, f.y, gripY, team, cfg, layout, i);
      }
    }
  }

  private drawAthlete(
    ctx: CanvasRenderingContext2D,
    footX: number,
    footY: number,
    ropeY: number,
    team: 0 | 1,
    cfg: AthleteConfig,
    palette: typeof COBALT_TEAM,
    layout: ReturnType<GameCanvas["getLayout"]>,
    index: number,
  ): void {
    const h = layout.charH * cfg.scale;
    const facing = team === 0 ? 1 : -1; // faces center (+1 right for Cobalt, -1 left for Vermilion)
    const energy = this.pullEnergy[team];
    const oppLead = team === 0 ? this.displayPos : -this.displayPos; // >0 means losing
    const isWinner =
      this.victoryWinner === team || (this.victoryWinner === 2 && this.victoryTimer > 0);
    const isLoser =
      this.victoryWinner !== null && this.victoryWinner !== 2 && this.victoryWinner !== team;

    const heave = Math.sin(this.heavePhase[team] + index * 0.55);
    const celebratoryJump =
      isWinner && !this.reducedMotion
        ? Math.abs(Math.sin(this.elapsed * 9.5 + index * 0.9)) * h * 0.24
        : 0;

    // Lean back angle: strong lean when pulling, tips forward playfully when stumbling
    let lean = -facing * (0.28 + energy * 0.24 + heave * (0.045 + energy * 0.04));
    if (oppLead > 13 && index === 0 && !isWinner) {
      // Front athlete stumbles slightly forward near mud pit!
      lean = facing * clamp((oppLead - 13) / 14, 0.08, 0.28);
    }
    if (isWinner) lean = -facing * 0.06;
    if (isLoser) lean = facing * 0.34;

    const hipX = footX + lean * h * 0.32;
    const hipY = footY - h * 0.42 - celebratoryJump + (isLoser ? h * 0.08 : 0);
    const shoulderX = hipX + Math.sin(lean) * h * 0.32;
    const shoulderY = hipY - Math.cos(lean) * h * 0.32;
    const headX = shoulderX + Math.sin(lean) * h * 0.19;
    const headY = shoulderY - Math.cos(lean) * h * 0.19;

    // 1. Heel scuff mark dug into clay when straining hard
    if (!isWinner && !isLoser) {
      ctx.strokeStyle = "rgba(82, 42, 18, 0.34)";
      ctx.lineWidth = 4;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(footX + facing * h * 0.06, footY + 3);
      ctx.lineTo(footX + facing * h * 0.22, footY + 3);
      ctx.stroke();
    }

    // 2. Back leg & front leg digging in
    const frontFootX = footX + facing * h * 0.17;
    const backFootX = footX - facing * h * 0.16;
    const kneeShift = facing * h * 0.05;

    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    // Back leg
    ctx.strokeStyle = cfg.skin;
    ctx.lineWidth = h * 0.115;
    ctx.beginPath();
    ctx.moveTo(hipX - facing * h * 0.03, hipY);
    ctx.lineTo((hipX + backFootX) * 0.5 + kneeShift, (hipY + footY) * 0.5 - celebratoryJump * 0.3);
    ctx.lineTo(backFootX, footY - celebratoryJump * 0.75);
    ctx.stroke();

    // Front leg
    ctx.beginPath();
    ctx.moveTo(hipX + facing * h * 0.04, hipY);
    ctx.lineTo((hipX + frontFootX) * 0.5 + kneeShift, (hipY + footY) * 0.5 - celebratoryJump * 0.35);
    ctx.lineTo(frontFootX, footY - celebratoryJump * 0.85);
    ctx.stroke();

    // Sneakers
    const drawShoe = (sx: number, sy: number) => {
      ctx.fillStyle = palette.shoe;
      ctx.beginPath();
      ctx.ellipse(sx + facing * h * 0.045, sy - 2, h * 0.11, h * 0.055, facing * -0.1, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = palette.shoeTrim;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(sx - facing * h * 0.04, sy + 1);
      ctx.lineTo(sx + facing * h * 0.12, sy + 1);
      ctx.stroke();
    };
    drawShoe(backFootX, footY - celebratoryJump * 0.75);
    drawShoe(frontFootX, footY - celebratoryJump * 0.85);

    // 3. Back arm (either cheering up or reaching for rope)
    const handX = footX + facing * h * 0.18;
    const handY = ropeY;
    ctx.strokeStyle = cfg.skin;
    ctx.lineWidth = h * 0.092;
    if (isWinner) {
      ctx.beginPath();
      ctx.moveTo(shoulderX, shoulderY);
      ctx.lineTo(shoulderX + facing * h * 0.18, shoulderY - h * 0.24);
      ctx.lineTo(shoulderX + facing * h * 0.22, shoulderY - h * 0.44);
      ctx.stroke();
    } else if (isLoser) {
      ctx.beginPath();
      ctx.moveTo(shoulderX, shoulderY);
      ctx.lineTo(shoulderX + facing * h * 0.14, shoulderY + h * 0.18);
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.moveTo(shoulderX, shoulderY + h * 0.02);
      ctx.lineTo((shoulderX + handX) * 0.5, (shoulderY + handY) * 0.5 + h * 0.05);
      ctx.lineTo(handX + facing * h * 0.07, handY);
      ctx.stroke();
    }

    // 4. Shorts
    ctx.save();
    ctx.translate(hipX, hipY);
    ctx.rotate(lean);
    ctx.fillStyle = palette.shorts;
    ctx.beginPath();
    ctx.roundRect(-h * 0.14, -h * 0.05, h * 0.28, h * 0.17, h * 0.055);
    ctx.fill();

    // 5. Athletic Jersey Torso
    ctx.fillStyle = palette.jersey;
    ctx.beginPath();
    ctx.roundRect(-h * 0.155, -h * 0.36, h * 0.31, h * 0.33, h * 0.09);
    ctx.fill();

    // Jersey sunlit highlight & darker side edge
    ctx.fillStyle = palette.jerseyDark;
    ctx.beginPath();
    ctx.roundRect(facing > 0 ? -h * 0.155 : h * 0.04, -h * 0.34, h * 0.115, h * 0.3, h * 0.05);
    ctx.fill();

    // Jersey collar stripe
    ctx.fillStyle = "#fffdf8";
    ctx.fillRect(-h * 0.15, -h * 0.15, h * 0.3, h * 0.036);

    // Jersey number
    ctx.fillStyle = "#fffdf8";
    ctx.font = `800 ${Math.round(h * 0.16)}px "Bricolage Grotesque", system-ui, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(cfg.number, 0, -h * 0.24);
    ctx.restore();

    // 6. Head & Hair
    const headR = h * 0.148;
    ctx.fillStyle = cfg.skin;
    ctx.beginPath();
    ctx.arc(headX, headY, headR, 0, Math.PI * 2);
    ctx.fill();

    // Hair cap
    ctx.fillStyle = cfg.hair;
    ctx.beginPath();
    ctx.arc(headX - facing * headR * 0.12, headY - headR * 0.2, headR * 0.94, Math.PI * 0.92, Math.PI * 2.08);
    ctx.fill();

    // Crisp headband + trailing cloth tie
    ctx.save();
    ctx.translate(headX, headY);
    ctx.rotate(lean * 0.65);
    ctx.fillStyle = palette.band;
    ctx.fillRect(-headR * 1.02, -headR * 0.38, headR * 2.04, headR * 0.28);

    // Animated headband tail fluttering backward
    const tieWave = this.reducedMotion ? 0 : Math.sin(this.elapsed * 9 + index * 1.3 + energy * 4) * 5;
    ctx.strokeStyle = palette.band;
    ctx.lineWidth = Math.max(3, h * 0.042);
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(-facing * headR * 0.95, -headR * 0.24);
    ctx.quadraticCurveTo(
      -facing * headR * 1.55,
      -headR * 0.18 + tieWave * 0.6,
      -facing * headR * 2.05,
      headR * 0.05 + tieWave,
    );
    ctx.stroke();

    // Expressive cartoon face!
    const eyeX = facing * headR * 0.34;
    const eyeY = headR * 0.04;
    ctx.fillStyle = "#2b1d14";
    if (isWinner) {
      // Happy crescent eyes + big open smile
      ctx.strokeStyle = "#2b1d14";
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(eyeX, eyeY + 2, headR * 0.18, Math.PI * 1.15, Math.PI * 1.85);
      ctx.stroke();
      ctx.fillStyle = "#7f1d1d";
      ctx.beginPath();
      ctx.arc(facing * headR * 0.42, headR * 0.42, headR * 0.22, 0, Math.PI);
      ctx.fill();
    } else if (oppLead > 14 || isLoser) {
      // Wide determined/surprised eye + grit mouth
      ctx.fillStyle = "#fffdf8";
      ctx.beginPath();
      ctx.arc(eyeX, eyeY, headR * 0.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#1f1612";
      ctx.beginPath();
      ctx.arc(eyeX + facing * 1.4, eyeY, headR * 0.1, 0, Math.PI * 2);
      ctx.fill();

      // Flying sweat drop
      ctx.fillStyle = "#38bdf8";
      ctx.beginPath();
      ctx.ellipse(-facing * headR * 0.55, -headR * 0.68, 3, 4.5, facing * -0.4, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // Focused arcade athlete eye + grit brow
      ctx.beginPath();
      ctx.arc(eyeX, eyeY, headR * 0.12, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#2b1d14";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(eyeX - facing * headR * 0.16, eyeY - headR * 0.22);
      ctx.lineTo(eyeX + facing * headR * 0.16, eyeY - headR * 0.12);
      ctx.stroke();
      if (energy > 0.28) {
        ctx.fillStyle = "#fffdf8";
        ctx.fillRect(facing * headR * 0.18, headR * 0.34, headR * 0.34, headR * 0.14);
      }
    }

    // Cheek blush for warmth
    ctx.fillStyle = "rgba(235, 110, 90, 0.26)";
    ctx.beginPath();
    ctx.arc(facing * headR * 0.22, headR * 0.28, headR * 0.16, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  private drawGripHands(
    ctx: CanvasRenderingContext2D,
    footX: number,
    footY: number,
    ropeY: number,
    team: 0 | 1,
    cfg: AthleteConfig,
    layout: ReturnType<GameCanvas["getLayout"]>,
    index: number,
  ): void {
    const h = layout.charH * cfg.scale;
    const facing = team === 0 ? 1 : -1;
    const energy = this.pullEnergy[team];
    const isWinner =
      this.victoryWinner === team || (this.victoryWinner === 2 && this.victoryTimer > 0);
    const isLoser =
      this.victoryWinner !== null && this.victoryWinner !== 2 && this.victoryWinner !== team;
    const heave = Math.sin(this.heavePhase[team] + index * 0.55);

    let lean = -facing * (0.28 + energy * 0.24 + heave * (0.045 + energy * 0.04));
    const oppLead = team === 0 ? this.displayPos : -this.displayPos;
    if (oppLead > 13 && index === 0 && !isWinner) {
      lean = facing * clamp((oppLead - 13) / 14, 0.08, 0.28);
    }

    const celebratoryJump =
      isWinner && !this.reducedMotion
        ? Math.abs(Math.sin(this.elapsed * 9.5 + index * 0.9)) * h * 0.24
        : 0;
    const hipX = footX + lean * h * 0.32;
    const hipY = footY - h * 0.42 - celebratoryJump;
    const shoulderX = hipX + Math.sin(lean) * h * 0.32;
    const shoulderY = hipY - Math.cos(lean) * h * 0.32;

    if (isWinner) {
      // Raise front arm in triumph!
      ctx.strokeStyle = cfg.skin;
      ctx.lineWidth = h * 0.095;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(shoulderX, shoulderY);
      ctx.lineTo(shoulderX - facing * h * 0.12, shoulderY - h * 0.26);
      ctx.lineTo(shoulderX - facing * h * 0.16, shoulderY - h * 0.46);
      ctx.stroke();
      return;
    }

    if (isLoser) return;

    const handX = footX + facing * h * 0.11;
    const handY = ropeY;

    // Front forearm connecting shoulder cleanly to clenched hand on the rope
    ctx.strokeStyle = cfg.skin;
    ctx.lineWidth = h * 0.095;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(shoulderX - facing * h * 0.04, shoulderY + h * 0.03);
    ctx.lineTo((shoulderX + handX) * 0.5 - facing * h * 0.04, (shoulderY + handY) * 0.5 + h * 0.05);
    ctx.lineTo(handX, handY);
    ctx.stroke();

    // Knuckle clasp over the rope
    ctx.fillStyle = cfg.skin;
    ctx.strokeStyle = "rgba(80, 42, 18, 0.32)";
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(handX, handY, h * 0.068, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(handX + facing * h * 0.08, handY, h * 0.064, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  private drawBraidedRope(
    ctx: CanvasRenderingContext2D,
    knotX: number,
    layout: ReturnType<GameCanvas["getLayout"]>,
  ): void {
    const spanHalf = layout.frontOffset + layout.charGap * 2.55;
    const leftX = knotX - spanHalf;
    const rightX = knotX + spanHalf;
    const steps = 40;
    const ropeThick = clamp(layout.charH * 0.115, 8, 13);

    const pts: { x: number; y: number }[] = [];
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const x = leftX + (rightX - leftX) * t;
      pts.push({ x, y: this.sampleRopeY(x, knotX, layout) });
    }

    const tracePath = (offsetY: number) => {
      ctx.beginPath();
      const first = pts[0];
      if (!first) return;
      ctx.moveTo(first.x, first.y + offsetY);
      for (let i = 1; i < pts.length; i++) {
        const p = pts[i];
        if (!p) continue;
        ctx.lineTo(p.x, p.y + offsetY);
      }
    };

    ctx.lineCap = "round";
    ctx.lineJoin = "round";

    // Soft rope cast shadow on ground plane
    ctx.save();
    ctx.strokeStyle = "rgba(62, 32, 12, 0.14)";
    ctx.lineWidth = ropeThick * 0.9;
    tracePath(layout.footY - layout.ropeBaseY + 6);
    ctx.stroke();
    ctx.restore();

    // Dark rope border outline for crisp silhouette against both clay & jerseys
    ctx.strokeStyle = "#6e4716";
    ctx.lineWidth = ropeThick + 3;
    tracePath(0);
    ctx.stroke();

    // Main golden hemp core
    ctx.strokeStyle = "#d8a75a";
    ctx.lineWidth = ropeThick;
    tracePath(0);
    ctx.stroke();

    // Diagonal braid twist segments
    ctx.save();
    ctx.strokeStyle = "#8c5e22";
    ctx.lineWidth = 2.6;
    for (let i = 0; i < pts.length - 1; i++) {
      const p0 = pts[i];
      const p1 = pts[i + 1];
      if (!p0 || !p1) continue;
      ctx.beginPath();
      ctx.moveTo(p0.x, p0.y - ropeThick * 0.42);
      ctx.lineTo(p1.x - 2, p1.y + ropeThick * 0.42);
      ctx.stroke();
    }
    ctx.restore();

    // Sunlit top strand highlight
    ctx.strokeStyle = "rgba(255, 238, 194, 0.58)";
    ctx.lineWidth = 2;
    tracePath(-ropeThick * 0.25);
    ctx.stroke();

    // Knotted end caps on both rope ends
    const drawEndKnot = (p: { x: number; y: number } | undefined) => {
      if (!p) return;
      ctx.fillStyle = "#b8843a";
      ctx.strokeStyle = "#6e4716";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(p.x, p.y, ropeThick * 0.72, ropeThick * 0.85, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    };
    drawEndKnot(pts[0]);
    drawEndKnot(pts[pts.length - 1]);
  }

  private drawCenterRibbon(
    ctx: CanvasRenderingContext2D,
    knotX: number,
    layout: ReturnType<GameCanvas["getLayout"]>,
  ): void {
    const knotY = this.sampleRopeY(knotX, knotX, layout);
    const highTension = Math.abs(this.displayPos) >= 18 || this.state.roundReady;

    // Tension / confirm aura halo around center knot
    if (highTension || this.confirmFlash > 0.02) {
      const auraColor =
        this.confirmFlash > 0.02
          ? this.confirmTeam === 0
            ? `rgba(59, 130, 246, ${0.42 * this.confirmFlash})`
            : `rgba(239, 68, 68, ${0.42 * this.confirmFlash})`
          : `rgba(251, 191, 36, ${0.22 + Math.sin(this.elapsed * 8) * 0.1})`;
      const r = highTension ? 28 + Math.sin(this.elapsed * 9) * 4 : 26;
      const halo = ctx.createRadialGradient(knotX, knotY, 4, knotX, knotY, r);
      halo.addColorStop(0, auraColor);
      halo.addColorStop(1, "rgba(251, 191, 36, 0)");
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(knotX, knotY, r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Two fluttering silk cloth tails
    const drawTail = (nodes: RibbonNode[], fill: string, edge: string) => {
      if (nodes.length < 2) return;
      ctx.save();
      ctx.strokeStyle = edge;
      ctx.lineWidth = 10;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.beginPath();
      const first = nodes[0];
      if (first) ctx.moveTo(first.x, first.y);
      for (let i = 1; i < nodes.length; i++) {
        const n = nodes[i];
        if (n) ctx.lineTo(n.x, n.y);
      }
      ctx.stroke();

      ctx.strokeStyle = fill;
      ctx.lineWidth = 7.5;
      ctx.stroke();
      ctx.restore();
    };
    drawTail(this.ribbonA, "#dc2626", "#991b1b");
    drawTail(this.ribbonB, "#f59e0b", "#b45309");

    // Crimson/gold knot bow loops
    ctx.fillStyle = "#dc2626";
    ctx.strokeStyle = "#7f1d1d";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(knotX - 9, knotY - 12, 9, 6, -0.45, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(knotX + 9, knotY - 12, 9, 6, 0.45, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Central knot wrap over rope
    ctx.fillStyle = "#f59e0b";
    ctx.strokeStyle = "#7f1d1d";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(knotX - 6, knotY - 11, 12, 22, 5);
    ctx.fill();
    ctx.stroke();
  }

  private drawRipples(ctx: CanvasRenderingContext2D): void {
    for (const r of this.ripples) {
      const alpha = Math.max(0, 1 - r.life / r.maxLife);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = r.color;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.ellipse(r.x, r.y, r.r, r.r * 0.42, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  private drawDust(ctx: CanvasRenderingContext2D, behind: boolean): void {
    for (const p of this.dust) {
      const isBack = p.life < p.maxLife * 0.35;
      if (isBack !== behind) continue;
      const alpha = (1 - p.life / p.maxLife) * 0.62;
      ctx.save();
      ctx.globalAlpha = Math.max(0, alpha);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  private drawSparks(ctx: CanvasRenderingContext2D): void {
    for (const s of this.sparks) {
      const alpha = Math.max(0, 1 - s.life / s.maxLife);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = s.color;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r * (0.6 + alpha * 0.5), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  private drawFloats(ctx: CanvasRenderingContext2D): void {
    for (const f of this.floats) {
      const p = f.life / f.maxLife;
      const alpha = p < 0.2 ? 1 : Math.max(0, 1 - (p - 0.2) / 0.8);
      const pop = p < 0.14 ? 0.65 + (p / 0.14) * 0.55 : 1.15 - p * 0.25;
      ctx.save();
      ctx.translate(f.x, f.y);
      ctx.scale(pop * f.scale, pop * f.scale);
      ctx.globalAlpha = alpha;
      ctx.font = '800 26px "Bricolage Grotesque", system-ui, sans-serif';
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.lineWidth = 5;
      ctx.strokeStyle = f.stroke;
      ctx.lineJoin = "round";
      ctx.strokeText(f.text, 0, 0);
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, 0, 0);
      ctx.restore();
    }
  }

  private drawConfetti(ctx: CanvasRenderingContext2D): void {
    for (const c of this.confetti) {
      const alpha = c.life > c.maxLife * 0.72 ? 1 - (c.life - c.maxLife * 0.72) / (c.maxLife * 0.28) : 1;
      ctx.save();
      ctx.translate(c.x, c.y);
      ctx.rotate(c.rot);
      ctx.scale(Math.cos(c.spin), 1);
      ctx.globalAlpha = Math.max(0, alpha);
      ctx.fillStyle = c.color;
      ctx.fillRect(-c.w * 0.5, -c.h * 0.5, c.w, c.h);
      ctx.restore();
    }
  }
}
