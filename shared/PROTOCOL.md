# Chamber protocol v1

UTF-8 JSON, one object per line over serial (115200 baud) or native pipes, one object per WebSocket message. Time in monotonic milliseconds. All numbers finite except unavailable readings encoded as null. Gains in output percent per engineering unit, seconds for time. Commands are volatile. Each full gain tuple is applied atomically.

## Inputs

- `{"type":"tune","loop":"temp","target":26,"kp":21,"ki":0.09,"kd":4}` selects temp [15,35] °C or rh [30,95] %RH. Gains [0,100].
- `{"type":"schedule","start":360,"duration":960}` sets minute of day [0,1439] and on minutes [0,1440], wrapping across midnight.
- `{"type":"reset"}` requests unlatch at next safe tick. Remove injected faults first.
- Serial only `{"type":"log"}` dumps the last 64 sample summaries as individual log objects (ms,temp,rh,heater,state).
- Native only `{"type":"sample","ms":500,"age":0,"minute":720,"temp":22,"rh":55,"lux":0}`. Age of last sensor update, in ms. One telemetry reply. Other successful native commands are silent. Invalid command returns `{"type":"error","message":"Invalid command"}`.
- WS only `{"type":"fault","fault":"SENSOR_FREEZE","active":true}`. Fault names OPEN_DOOR, SENSOR_FREEZE, HEATER_STUCK_ON, AMBIENT_HEATWAVE. Toggle independently. `{"type":"pause","active":true}` holds the twin until false. Commands reflected in following frames.

## Output

```json
{"type":"telemetry","ms":500,"minute":720,"temp":22,"rh":55,"lux":0,"state":"RUNNING","reason":"","heater":64,"fan":0,"mist":60,"led":true,"config":{"temp":{"target":26,"kp":21,"ki":0.09,"kd":4},"rh":{"target":65,"kp":16,"ki":0.14,"kd":1},"start":360,"duration":960}}
```

Duty commands range from 0 to 100. States RUNNING, SENSOR_WARNING and EMERGENCY_SHUTDOWN. Reasons empty, SENSOR_INVALID, SENSOR_TIMEOUT, WATCHDOG or OVER_TEMPERATURE. WS adds faults (active names), alerts (strings), actualHeater (%), ambient (°C), paused (boolean). On connection `{"type":"history","frames":[...]}` contains recent frames oldest first. Duplicate timestamps replace prior frames. The same error envelope is used at the bridge.

WS metrics are per loop, e.g. `"metrics":{"temp":{"overshoot":4.3,"settling":50,"error":-0.12},"rh":{"overshoot":3.8,"settling":168.5,"error":0.2}}`. Metrics restart on gains or target change. Overshoot is the maximum excursion beyond target in the direction of the step, as a percentage of the absolute initial gap. Gaps below 0.01 yield null. Settling is the first entry time in seconds of the current uninterrupted stay within ±2% of target, reported after 10 s. Error is the trailing 20-sample mean of target minus reading. Both are null until settled. Held readings during a freeze are still measurements from the controller's perspective. Check faults before interpreting a response.

An injected stuck heater raises an immediate alert because the simulator knows the injected state. Thermal cutoff uses only sensor inputs. A real heater circuit would need independent current or contact feedback to diagnose a stuck relay. Inputs over 512 bytes are unsupported. Pausing holds time and measurements. Resume before applying adjustments. The bridge relays the last 15 minutes of simulated history, including the initial five-minute warm-up if still in range.
