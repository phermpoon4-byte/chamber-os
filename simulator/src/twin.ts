import { ResponseTracker } from './metrics.js';
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { resolve } from 'node:path';
import type { Command, Fault, Frame, Telemetry } from '../../shared/protocol.js';
import { Plant } from './physics.js';

class Controller {
  private child = spawn(resolve('../firmware/build/controller'), [], {
    stdio: ['pipe', 'pipe', 'inherit'],
  });
  private pending?: { resolve: (value: Telemetry) => void; reject: (e: Error) => void };
  private failed?: Error;
  constructor() {
    const fail = (e: Error) => {
      this.failed = e;
      this.pending?.reject(e);
      this.pending = undefined;
    };
    this.child.on('error', fail);
    this.child.stdin.on('error', fail);
    this.child.on('exit', () => fail(new Error('Firmware exited')));
    createInterface({ input: this.child.stdout }).on('line', (line) => {
      try {
        const reply = JSON.parse(line);
        if (reply.type !== 'telemetry' || !this.pending)
          throw new Error('Unexpected firmware reply: ' + line);
        this.pending.resolve(reply);
        this.pending = undefined;
      } catch (e) {
        fail(e as Error);
      }
    });
  }
  transact(input: object[]) {
    return new Promise<Telemetry>((resolve, reject) => {
      if (this.failed) return reject(this.failed);
      if (this.pending) return reject(new Error('Overlapping ticks'));
      const timer = setTimeout(() => reject(new Error('Firmware timeout')), 2000);
      this.pending = {
        resolve: (value) => {
          clearTimeout(timer);
          resolve(value);
        },
        reject: (e) => {
          clearTimeout(timer);
          reject(e);
        },
      };
      this.child.stdin.write(input.map((v) => JSON.stringify(v) + '\n').join(''));
    });
  }
  close() {
    this.child.kill();
  }
}

export class Twin {
  private firmware = new Controller();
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
