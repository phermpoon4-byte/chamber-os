import { Simulation } from './simulation.js';
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { resolve } from 'node:path';
import type { Telemetry } from '../../shared/protocol.js';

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

export class Twin extends Simulation {
  constructor() {
    super(new Controller());
  }
}
