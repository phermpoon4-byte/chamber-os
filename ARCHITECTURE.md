# ESP32 Smart Cultivation Chamber OS + Digital Twin

```
React dashboard  <--- JSON /ws, 2 Hz --->  Node physics + session
                                             | stdin/stdout NDJSON
ESP32 sensors -> HAL -> chamber controller <- native HAL
ESP32 drivers <- HAL <-   + ring log       -> native HAL
```

The same C++ code runs at 500 ms intervals. The board samples BME280 or DHT22 and analog light, owns PWM and relay timing and feeds the ESP task watchdog. The PC binary consumes timestamped samples. The simulator owns virtual time, advances the plant from the previous outputs and waits for exactly one controller response per tick. Vite proxies the loopback WebSocket. A single shared simulation supplies recent history on join. A pause freezes virtual time only. There is no route from the browser to real GPIO.

Temperature PID drives split-range heating or cooling. Humidity PID requests a time-proportional relay duty. Both integrate only away from saturation, differentiate measurements and track the previous command on retune. The light schedule uses minute of day modulo 1440. Invalid inputs immediately inhibit heat, light and mist. Five consecutive invalid frames, age >= 2500 ms, a missed loop deadline or a reading >= 40 °C latch emergency shutdown. Thermal checks take precedence over invalid companion sensors. Recovery requires explicit reset and fresh readings below 35 °C. A simulated stuck heater overrides commanded PWM until the fault clears.

Use a normally open independent high-limit contactor, thermal fuse and fail-off pull-downs. Software cannot remove power from welded contacts. This prototype and its illustrative plant parameters require calibration and hardware validation before unattended use.

See [wire contract](shared/PROTOCOL.md). Native acceptance requires <5% overshoot relative to step magnitude and final error <0.1 unit on the reference plants.

## Discrete plant

Each 0.5 s Euler step uses the preceding firmware command. Let H be actual heater power as a fraction, M actual mist fraction, F commanded fan fraction and D an open-door indicator. The heater and atomizer follow first-order responses with time constants 3 and 1.5 seconds. A stuck heater forces its input to one. The plant uses

```
C dT/dt = 450 H + 22 LED - (16 + 4 F + 190 D)(T - T_air)
dw/dt   = 0.115 M + 0.013(1 - w/w_sat(T)) + (0.012 + 0.025 F + 0.16 D)(w_air - w)
RH      = 100 w / w_sat(T)
```

C is 2700 J/K. Water density w in g/m³ is capped at saturation using a Tetens approximation. Normal outside air oscillates around 21.5°C with small deterministic changes in moisture and sensor noise. Heatwave raises air temperature to 55°C. LED input is binary. The model averages relay duty and omits detailed airflow, latent heat and crop growth. Parameters describe a demonstration chamber and are not measurements of a physical cabinet.

## GitHub Pages

The Pages workflow publishes only the Vite output from `dashboard/dist` under `/chamber-os/`. In Pages mode the dashboard instantiates a WebAssembly build of the same C++ JSON pipe in each tab. Both that adapter and the Node child process feed the same TypeScript simulation, metrics and 500 ms updates. The Pages site has no server, shared state or hardware access. Reloading starts a fresh simulation. Normal local builds keep the WebSocket transport and require no WASI compiler.
