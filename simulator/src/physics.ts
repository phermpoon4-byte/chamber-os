import type { Fault, Reading, Telemetry } from '../../shared/protocol.js';

// Saturated water vapour density (g/m³) from the Tetens equation.
function saturation(t: number) {
  return (216.7 * 6.112 * Math.exp((17.67 * t) / (t + 243.5))) / (273.15 + t);
}
const clamp = (x: number, hi = 100) => Math.max(0, Math.min(x, hi));
export class Plant {
  temperature = 21.5;
  water = saturation(21.5) * 0.51;
  ambient = 21.5;
  heater = 0;
  lux = 0;
  private fog = 0;
  private last: Reading = { temp: this.temperature, rh: 51, lux: 0 };
  private age = 0;
  private seconds = 0;

  advance(o: Telemetry, faults: Set<Fault>) {
    const dt = 0.5;
    const t = (this.seconds += dt);
    const door = faults.has('OPEN_DOOR');
    const fan = o.fan / 100;
    this.ambient = faults.has('AMBIENT_HEATWAVE')
      ? 55
      : 21.5 + 1.6 * Math.sin(t / 19) + 0.75 * Math.sin(t / 7);
    // First order response of the heater and atomizer (seconds).
    this.heater += (((faults.has('HEATER_STUCK_ON') ? 100 : o.heater) - this.heater) * dt) / 3;
    this.fog += ((o.mist - this.fog) * dt) / 1.5;
    const watts = (450 * this.heater) / 100 + (o.led ? 22 : 0);
    const conductance = 16 + 4 * fan + (door ? 190 : 0); // W/K
    this.temperature += (dt * (watts - conductance * (this.temperature - this.ambient))) / 2700;
    // Store water mass per volume. Warming at fixed mass reduces RH.
    const externalWater = saturation(21.5) * (0.5 + 0.025 * Math.sin(t / 13));
    const exchange = 0.012 + 0.025 * fan + (door ? 0.16 : 0);
    const evaporation = 0.013 * (1 - this.water / saturation(this.temperature));
    this.water = clamp(
      this.water +
        dt * ((0.115 * this.fog) / 100 + evaporation + exchange * (externalWater - this.water)),
      saturation(this.temperature),
    );
    this.lux = (o.led ? 12400 : 0) + (door ? 450 : 0);
  }

  sample(ms: number, frozen: boolean) {
    if (frozen) this.age += 500;
    else {
      this.age = 0;
      const t = this.seconds;
      // Small repeatable sensor ripple makes runs reproducible.
      this.last = {
        temp: this.temperature + 0.009 * Math.sin(t * 1.2) + 0.005 * Math.sin(t * 3.1),
        rh: clamp((this.water / saturation(this.temperature)) * 100 + 0.045 * Math.cos(t * 2.3)),
        lux: this.lux,
      };
    }
    return {
      type: 'sample',
      ms: ms >>> 0,
      age: this.age,
      minute: (720 + Math.floor(ms / 60000)) % 1440,
      ...this.last,
    };
  }
}
