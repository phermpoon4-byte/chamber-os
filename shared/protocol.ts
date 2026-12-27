export const faults = [
  'OPEN_DOOR',
  'SENSOR_FREEZE',
  'HEATER_STUCK_ON',
  'AMBIENT_HEATWAVE',
] as const;
export type Fault = (typeof faults)[number];
export type Loop = 'temp' | 'rh';
export type Gains = { target: number; kp: number; ki: number; kd: number };
export type Command =
  | { type: 'fault'; fault: Fault; active: boolean }
  | { type: 'pause'; active: boolean }
  | { type: 'reset' }
  | { type: 'schedule'; start: number; duration: number }
  | ({ type: 'tune'; loop: Loop } & Gains);
export interface Reading {
  temp: number | null;
  rh: number | null;
  lux: number | null;
}
export interface Telemetry extends Reading {
  type: 'telemetry';
  ms: number;
  minute: number;
  state: 'RUNNING' | 'SENSOR_WARNING' | 'EMERGENCY_SHUTDOWN';
  reason: string;
  heater: number;
  fan: number;
  mist: number;
  led: boolean;
  config: Record<Loop, Gains> & { start: number; duration: number };
}
export type Metrics = { overshoot: number | null; settling: number | null; error: number | null };
export interface Frame extends Telemetry {
  metrics: Record<Loop, Metrics>;
  faults: Fault[];
  alerts: string[];
  actualHeater: number;
  ambient: number;
  paused: boolean;
}
export type Response =
  Frame | { type: 'history'; frames: Frame[] } | { type: 'error'; message: string };

export function validCommand(c: unknown): c is Command {
  if (!c || typeof c !== 'object' || !('type' in c)) return false;
  const v = c as Record<string, unknown>;
  const range = (x: unknown, lo: number, hi: number) => typeof x === 'number' && x >= lo && x <= hi;
  switch (c.type) {
    case 'reset':
      return true;
    case 'pause':
      return typeof v.active === 'boolean';
    case 'fault':
      return typeof v.active === 'boolean' && faults.includes(v.fault as Fault);
    case 'schedule':
      return (
        Number.isInteger(v.start) &&
        range(v.start, 0, 1439) &&
        Number.isInteger(v.duration) &&
        range(v.duration, 0, 1440)
      );
    case 'tune':
      return (
        (v.loop === 'temp'
          ? range(v.target, 15, 35)
          : v.loop === 'rh' && range(v.target, 30, 95)) &&
        [v.kp, v.ki, v.kd].every((x) => range(x, 0, 100))
      );
    default:
      return false;
  }
}
