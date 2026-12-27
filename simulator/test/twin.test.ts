import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import WebSocket from 'ws';
import { Twin } from '../src/twin.js';
import { serve } from '../src/server.js';
import type { Frame, Response } from '../../shared/protocol.js';
import { ResponseTracker } from '../src/metrics.js';

test('30 simulated minutes with real firmware meet step response limits', async (t) => {
  const twin = new Twin();
  t.after(() => twin.close());
  let frame = await twin.tick();
  const initial = frame;
  let peakT = frame.temp!,
    peakH = frame.rh!;
  for (let i = 0; i < 3600; i++) {
    frame = await twin.tick();
    assert.equal(frame.state, 'RUNNING');
    peakT = Math.max(peakT, frame.temp!);
    peakH = Math.max(peakH, frame.rh!);
  }
  assert.equal(frame.ms, 1800000);
  for (const loop of ['temp', 'rh'] as const) {
    const target = frame.config[loop].target;
    const peak = loop === 'temp' ? peakT : peakH;
    const actual = ((peak - target) / (target - initial[loop]!)) * 100;
    t.diagnostic(
      loop +
        ' overshoot ' +
        actual.toFixed(3) +
        '%, settling ' +
        frame.metrics[loop].settling +
        ' s',
    );
    assert.ok(actual < 5);
    assert.ok(Math.abs(actual - frame.metrics[loop].overshoot!) < 0.0001);
    assert.ok(frame.metrics[loop].settling !== null);
    assert.ok(Math.abs(frame[loop]! - target) < 0.5);
  }
});
test('stuck heater trips thermal interlock and relay diverges from PWM', async (t) => {
  const twin = new Twin();
  t.after(() => twin.close());
  twin.command({ type: 'fault', fault: 'HEATER_STUCK_ON', active: true });
  let f = await twin.tick();
  for (let i = 0; i < 1000 && f.state === 'RUNNING'; i++) f = await twin.tick();
  assert.equal(f.state, 'EMERGENCY_SHUTDOWN');
  assert.equal(f.reason, 'OVER_TEMPERATURE');
  assert.ok(f.actualHeater > 99);
  assert.equal(f.heater, 0);
  assert.equal(f.mist, 0);
  assert.equal(f.led, false);
  twin.command({ type: 'fault', fault: 'HEATER_STUCK_ON', active: false });
  twin.command({ type: 'reset' });
  assert.equal((await twin.tick()).state, 'EMERGENCY_SHUTDOWN');
  for (let i = 0; i < 300; i++) f = await twin.tick();
  assert.ok(f.temp! < 35);
  assert.equal(f.state, 'EMERGENCY_SHUTDOWN');
  twin.command({ type: 'reset' });
  assert.equal((await twin.tick()).state, 'RUNNING');
});
test('door exchanges air, heatwave changes ambient and freeze times out at 2.5 s', async (t) => {
  const twin = new Twin();
  t.after(() => twin.close());
  for (let i = 0; i < 600; i++) await twin.tick();
  const before = await twin.tick();
  twin.command({ type: 'fault', fault: 'OPEN_DOOR', active: true });
  for (let i = 0; i < 20; i++) await twin.tick();
  const after = await twin.tick();
  assert.ok(after.temp! < before.temp! - 1 && after.rh! < before.rh! - 1);
  twin.command({ type: 'fault', fault: 'AMBIENT_HEATWAVE', active: true });
  twin.command({ type: 'fault', fault: 'SENSOR_FREEZE', active: true });
  for (let i = 1; i <= 5; i++) {
    const f = await twin.tick();
    assert.equal(f.ambient, 55);
    assert.equal(f.temp, after.temp);
    assert.equal(f.state, i < 5 ? 'RUNNING' : 'EMERGENCY_SHUTDOWN');
    if (i === 5) assert.equal(f.reason, 'SENSOR_TIMEOUT');
  }
});
test('falling step overshoot, settling and leaving the tolerance band', () => {
  const tracker = new ResponseTracker();
  const g = { target: 25, kp: 5, ki: 0.1, kd: 0 };
  tracker.observe(0, 30, g);
  assert.equal(tracker.observe(500, 24, g).overshoot, 20);
  for (let i = 1; i <= 20; i++) assert.equal(tracker.observe(500 + i * 500, 25, g).settling, null);
  const m = tracker.observe(11000, 25, g);
  assert.equal(m.settling, 1);
  assert.equal(m.error, 0);
  assert.equal(tracker.observe(11500, 27, g).settling, null);
});
test(
  'WebSocket immediately alerts on HEATER_STUCK_ON and rejects unsafe or native-only commands',
  { timeout: 10000 },
  async (t) => {
    const { server, close } = await serve(0, 4);
    t.after(close);
    const addr = server.address();
    assert.ok(typeof addr === 'object' && addr);
    const ws = new WebSocket('ws://127.0.0.1:' + addr.port + '/ws');
    const next = async (): Promise<Response> =>
      JSON.parse((await once(ws, 'message'))[0].toString());
    const history = await next();
    assert.ok(history.type === 'history' && history.frames.length === 5);
    for (const cmd of [
      { type: 'sample' },
      { type: 'tune', loop: 'rh', target: 140, kp: 1, ki: 0, kd: 0 },
    ]) {
      ws.send(JSON.stringify(cmd));
      assert.equal((await next()).type, 'error');
    }
    ws.send(JSON.stringify({ type: 'fault', fault: 'HEATER_STUCK_ON', active: true }));
    const frame = (await next()) as Frame;
    assert.ok(frame.alerts.includes('HEATER_STUCK_ON'));
    assert.equal(frame.ms, 2500);
    const stamp = Date.now();
    const second = (await next()) as Frame;
    assert.ok(Date.now() - stamp > 350);
    assert.equal(second.ms, frame.ms + 500);
    ws.send(JSON.stringify({ type: 'pause', active: true }));
    assert.deepEqual(await next(), { ...second, paused: true });
    ws.send(JSON.stringify({ type: 'pause', active: false }));
    assert.equal(((await next()) as Frame).ms, second.ms + 500);
  },
);
