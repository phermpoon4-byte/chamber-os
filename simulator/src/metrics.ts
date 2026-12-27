import type { Gains, Metrics } from '../../shared/protocol.js';

export class ResponseTracker {
  private start = 0;
  private first = 0;
  private peak = 0;
  private config = '';
  private bandSince: number | null = null;
  private errors: number[] = [];
  observe(ms: number, x: number | null, g: Gains): Metrics {
    if (x === null) {
      this.bandSince = null;
      this.errors = [];
      return { overshoot: null, settling: null, error: null };
    }
    const config = JSON.stringify(g);
    if (config !== this.config) {
      this.config = config;
      this.first = x;
      this.start = ms;
      this.peak = 0;
      this.bandSince = null;
      this.errors = [];
    }
    const err = g.target - x,
      step = g.target - this.first;
    this.peak = Math.max(this.peak, -Math.sign(step) * err);
    this.bandSince = Math.abs(err) <= g.target * 0.02 ? (this.bandSince ?? ms) : null;
    this.errors.push(err);
    if (this.errors.length > 20) this.errors.shift();
    const stable = this.bandSince !== null && ms - this.bandSince >= 10000;
    return {
      overshoot: Math.abs(step) < 0.01 ? null : (100 * this.peak) / Math.abs(step),
      settling: stable ? (this.bandSince! - this.start) / 1000 : null,
      error: stable ? this.errors.reduce((a, b) => a + b, 0) / 20 : null,
    };
  }
}
