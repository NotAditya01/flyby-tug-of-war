export type Pace = "chill" | "fast" | "insane";

export class AIOpponent {
  private timer?: number;
  private inFlight = 0;
  private surge = 0;
  private breather = 0;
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
    this.breather = 0;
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
      // ~4.0-4.6 pulls/s, gently tightens if human gets ahead
      const catchup = Math.max(0, Math.min(40, behind * 7));
      const base = 230 - catchup + Math.random() * 45;
      return base + (Math.random() < 0.06 ? 180 : 0);
    }

    if (pace === "insane") {
      // Tough-but-beatable (~8.5-10.2 pulls/s) with counter-surges and brief post-surge breathers
      if (behind >= 2 && this.surge === 0 && this.breather === 0 && now >= this.nextSurge && Math.random() < 0.35) {
        this.surge = 3 + Math.floor(Math.random() * 2);
        this.breather = 2;
        this.nextSurge = now + 2400;
      }
      if (this.surge > 0) {
        this.surge--;
        this.setSurging(true);
        return 88 + Math.random() * 14;
      }
      if (this.breather > 0) {
        this.breather--;
        this.setSurging(false);
        return 155 + Math.random() * 28;
      }
      this.setSurging(false);
      const pressure = Math.max(-10, Math.min(14, behind * 2.5));
      return 114 - pressure + Math.random() * 16 - 8;
    }

    // "fast": ~6.2-7.5 pulls/s baseline, reactive surges at ~100ms when falling behind
    if (behind >= 2 && now >= this.nextSurge && Math.random() < 0.35) {
      this.surge = 3 + Math.floor(Math.random() * 2);
      this.nextSurge = now + 2200;
    }
    if (this.surge > 0) {
      this.surge--;
      this.setSurging(true);
      return 98 + Math.random() * 16;
    }
    this.setSurging(false);
    const catchup = Math.max(-10, Math.min(20, behind * 3));
    return 152 - catchup + Math.random() * 24 - 12;
  }
}
