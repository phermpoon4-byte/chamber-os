import { ResponseTracker } from './metrics.js';
import { Plant } from './physics.js';
import type { Command, Fault, Frame, Telemetry } from '../../shared/protocol.js';

interface Firmware {
  transact(input: object[]): Promise<Telemetry>;
  close(): void;
}

export class Simulation {
  constructor(private firmware: Firmware) {}

  async warmup(steps = 600) {
    const frames: Frame[] = [];
    for (let i = 0; i <= steps; i++) frames.push(await this.tick());
    return frames;
  }

  private plant = new Plant();
  private ms = 0;
  private temp = new ResponseTracker();
  private rh = new ResponseTracker();
  private commands: Command[] = [];
  private faults = new Set<Fault>();
  private paused = false;
  private previous?: Frame;

  command(c: Command) {
    if (c.type === 'pause') this.paused = c.active;
    else if (c.type === 'fault') {
      if (c.active) this.faults.add(c.fault);
      else this.faults.delete(c.fault);
    } else if (c.type !== 'reset' || !this.faults.size) this.commands.push(c);
  }

  async tick(): Promise<Frame> {
    if (this.paused && this.previous) return { ...this.previous, paused: true };
    const faults = new Set(this.faults);
    if (this.previous) this.plant.advance(this.previous, faults);
    const sample = this.plant.sample(this.ms, faults.has('SENSOR_FREEZE'));
    const o = await this.firmware.transact([...this.commands.splice(0), sample]);
    const alerts: string[] = [];
    if (faults.has('HEATER_STUCK_ON')) alerts.push('HEATER_STUCK_ON');
    if (o.reason) alerts.push(o.reason);
    this.previous = {
      ...o,
      ms: this.ms,
      paused: false,
      faults: [...faults],
      alerts,
      metrics: {
        temp: this.temp.observe(this.ms, o.temp, o.config.temp),
        rh: this.rh.observe(this.ms, o.rh, o.config.rh),
      },
      actualHeater: this.plant.heater,
      ambient: this.plant.ambient,
    };
    this.ms += 500;
    return this.previous;
  }
  close() {
    this.firmware.close();
  }
}
