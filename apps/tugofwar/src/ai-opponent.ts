export type Pace = "chill" | "fast" | "insane";

export class AIOpponent {
  private timer?: number;
  private inFlight = 0;
  private surge = 0;
  private nextSurge = 0;

  constructor(
    private readonly deficit: () => number,
    private readonly pull: () => Promise<void> | undefined,
  ) {}

  start(pace: Pace) {
    if (this.timer !== undefined) return;
    const tick = () => {
      this.timer = window.setTimeout(tick, this.delay(pace));
      if (this.inFlight >= 8) return;
      const pending = this.pull();
      if (!pending) return;
      this.inFlight++;
      // Keep outstanding requests counted even across pauses and rematches.
      void pending.finally(() => this.inFlight--);
    };
    this.timer = window.setTimeout(tick, this.delay(pace));
  }

  stop() {
    window.clearTimeout(this.timer);
    this.timer = undefined;
    this.surge = 0;
  }

  private delay(pace: Pace) {
    if (pace === "chill") {
      return 490 + Math.random() * 270 + (Math.random() < 0.1 ? 440 : 0);
    }
    const behind = this.deficit();
    if (pace === "insane") return 155 - Math.max(-10, Math.min(10, behind * 2)) + Math.random() * 6 - 3;
    const now = performance.now();
    if (behind > 1 && now >= this.nextSurge && Math.random() < 0.22) {
      this.surge = 2; // Current pull plus two fast follow-ups.
      this.nextSurge = now + 2400;
    }
    if (this.surge > 0) {
      this.surge--;
      return 95;
    }
    return 250 + Math.random() * 72;
  }
}
