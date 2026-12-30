export type Pace = "chill" | "fast" | "insane";

export class AIOpponent {
  private timer?: number;
  private inFlight = 0;
  private surge = 0;
  private nextSurge = 0;
  private surging = false;

  constructor(
    private readonly deficit: () => number,
    private readonly pull: () => Promise<void> | undefined,
    private readonly onSurge?: (active: boolean) => void,
  ) {}

  start(pace: Pace) {
    if (this.timer !== undefined) return;
    const tick = () => {
      const wait = this.delay(pace);
      this.timer = window.setTimeout(tick, wait);
      if (this.inFlight >= 12) return;
      const pending = this.pull();
      if (!pending) return;
      this.inFlight++;
      // Keep outstanding requests counted even across pauses and rematches.
      void pending.finally(() => this.inFlight--);
    };
    this.timer = window.setTimeout(tick, Math.min(140, this.delay(pace)));
  }

  stop() {
    window.clearTimeout(this.timer);
    this.timer = undefined;
    this.surge = 0;
    this.setSurging(false);
  }

  private setSurging(active: boolean) {
    if (this.surging === active) return;
    this.surging = active;
    this.onSurge?.(active);
  }

  private delay(pace: Pace) {
    const behind = this.deficit();
    const now = performance.now();

    if (pace === "chill") {
      this.setSurging(false);
      // ~4.0-4.8 pulls/s, gently tightens if human gets ahead
      const catchup = Math.max(0, Math.min(45, behind * 8));
      const base = 225 - catchup + Math.random() * 45;
      return base + (Math.random() < 0.06 ? 180 : 0);
    }

    if (pace === "insane") {
      // ~10.5-14.5 pulls/s with aggressive rubber-banding and counter-surges
      if (behind >= 1 && now >= this.nextSurge && Math.random() < 0.45) {
        this.surge = 5 + Math.floor(Math.random() * 3);
        this.nextSurge = now + 1500;
      }
      if (this.surge > 0) {
        this.surge--;
        this.setSurging(true);
        return 62 + Math.random() * 14;
      }
      this.setSurging(false);
      const pressure = Math.max(-10, Math.min(24, behind * 4));
      return 96 - pressure + Math.random() * 14 - 7;
    }

    // "fast": ~6.8-8.5 pulls/s baseline, reactive surges at ~80ms when falling behind
    if (behind >= 2 && now >= this.nextSurge && Math.random() < 0.4) {
      this.surge = 4 + Math.floor(Math.random() * 2);
      this.nextSurge = now + 1800;
    }
    if (this.surge > 0) {
      this.surge--;
      this.setSurging(true);
      return 78 + Math.random() * 16;
    }
    this.setSurging(false);
    const catchup = Math.max(-12, Math.min(28, behind * 4));
    return 138 - catchup + Math.random() * 24 - 12;
  }
}
