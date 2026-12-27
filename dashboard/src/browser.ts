import { Simulation } from '../../simulator/src/simulation';
import type { Telemetry } from '../../shared/protocol';
import wasmURL from '../../firmware/build/controller.wasm?url';

interface Controller {
  memory: WebAssembly.Memory;
  _initialize(): void;
  inbox(): number;
  exchangeLine(): number;
}

export async function createSimulation() {
  const response = await fetch(wasmURL);
  if (!response.ok) throw new Error('Could not load controller: ' + response.status);
  // WASI libc links file functions even though the controller only uses memory.
  // No file descriptors or polling are available in the browser.
  const unsupported = () => 52; // WASI ENOSYS
  const { instance } = await WebAssembly.instantiate(await response.arrayBuffer(), {
    wasi_snapshot_preview1: {
      fd_close: unsupported,
      fd_seek: unsupported,
      fd_write: unsupported,
      poll_oneoff: unsupported,
    },
  });
  const api = instance.exports as unknown as Controller;
  api._initialize();
  const encoder = new TextEncoder();
  const decoder = new TextDecoder();

  return new Simulation({
    async transact(messages) {
      for (const message of messages) {
        const bytes = encoder.encode(JSON.stringify(message) + '\0');
        if (bytes.length > 513) throw new Error('Firmware message too long');
        new Uint8Array(api.memory.buffer, api.inbox(), 513).set(bytes);
        const ptr = api.exchangeLine();
        const output = new Uint8Array(api.memory.buffer, ptr);
        if (output[0] === 0) continue;
        const reply = JSON.parse(decoder.decode(output.subarray(0, output.indexOf(0))));
        if (reply.type !== 'telemetry') throw new Error(reply.message);
        return reply as Telemetry;
      }
      throw new Error('No telemetry from firmware');
    },
    close() {}, // Memory is scoped to this tab and reclaimed with the instance.
  });
}
