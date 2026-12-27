import { useState } from 'react';
import {
  Box,
  Sun,
  Moon,
  DoorOpen,
  FlaskConical,
  ThermometerSun,
  Flame,
  Unplug,
  SlidersHorizontal,
  RotateCcw,
  History,
  Check,
  Clock3,
  TriangleAlert,
  ChevronRight,
} from 'lucide-react';
import { faults, type Command, type Fault, type Loop, type Frame } from '../../shared/protocol';
import { clock, fmt } from './session';

type Props = { f: Frame; send: (c: Command) => void };
const controls = {
  OPEN_DOOR: [DoorOpen, 'Open door', '#9467cf'],
  SENSOR_FREEZE: [Unplug, 'Sensor freeze', '#3386ea'],
  HEATER_STUCK_ON: [Flame, 'Heater stuck on', '#e45546'],
  AMBIENT_HEATWAVE: [ThermometerSun, 'Heatwave', '#e4891a'],
} as const;
function name(fault: Fault) {
  return controls[fault][1];
}
export function TwinPanel({ f, schedule }: { f: Frame; schedule: () => void }) {
  const vpd =
    f.temp == null || f.rh == null
      ? null
      : 0.6108 * Math.exp((17.27 * f.temp) / (f.temp + 237.3)) * (1 - f.rh / 100);
  return (
    <article className="card twin">
      <div className="scene">
        <div className="card-head">
          <h2>
            <Box />
            Digital twin
          </h2>
          <button title="Edit photoperiod" className="light" onClick={schedule}>
            {f.led ? <Sun color="#de8c0b" /> : <Moon />}LED {f.led ? 'on' : 'off'}
            <ChevronRight size={13} />
          </button>
        </div>
        <img
          src={import.meta.env.BASE_URL + 'chamber.png'}
          alt="Cultivation chamber with LED lights and hydroponic plants"
          className={f.led ? '' : 'night'}
        />
      </div>
      <div className="stats">
        <div>
          Light level
          <b>
            {f.lux?.toLocaleString('en-US') ?? '—'} <span>lx</span>
          </b>
        </div>
        <div title="Vapor pressure deficit">
          VPD
          <b>
            {fmt(vpd, 2)} <span>kPa</span>
          </b>
        </div>
        <div>
          Ambient
          <b>
            {fmt(f.ambient)} <span>°C</span>
          </b>
        </div>
      </div>
    </article>
  );
}
export function Chaos({ f, send }: Props) {
  return (
    <article className="card pad chaos">
      <div className="card-head">
        <h2>
          <FlaskConical />
          Chaos testing
        </h2>
        {f.faults.length > 0 && (
          <button
            className="text-btn"
            onClick={() =>
              f.faults.forEach((fault) => send({ type: 'fault', fault, active: false }))
            }
          >
            Clear all
          </button>
        )}
      </div>
      <p>Inject a fault into the simulation.</p>
      <div className="grid grid-cols-2 gap-2.5">
        {faults.map((fault) => {
          const [Icon, label, color] = controls[fault];
          const active = f.faults.includes(fault);
          return (
            <button
              className="fault"
              disabled={f.paused}
              key={fault}
              aria-pressed={active}
              onClick={() => send({ type: 'fault', fault, active: !active })}
            >
              <Icon size={18} color={color} />
              {label}
            </button>
          );
        })}
      </div>
    </article>
  );
}

export function Alert({ f, send }: Props) {
  if (!f.faults.length && !f.alerts.length) return null;
  const stopped = f.state === 'EMERGENCY_SHUTDOWN';
  const safe = !f.faults.length && f.temp !== null && f.temp < 35 && !f.paused;
  return (
    <section role="alert" className={'alert ' + (f.alerts.length ? 'danger' : '')}>
      <TriangleAlert size={20} />
      <div className="flex-1">
        <strong>
          {stopped ? f.state : 'Fault injection'} ·{' '}
          {[...new Set([...f.faults, ...f.alerts])].join(' / ')}
        </strong>
        {f.faults.includes('HEATER_STUCK_ON') && (
          <p>
            Heater command {fmt(f.heater, 0)}% · Actual heater {fmt(f.actualHeater, 0)}%
          </p>
        )}
        {stopped && <p>Clear faults and wait for a fresh reading below 35°C before reset.</p>}
      </div>
      {f.faults.length > 0 ? (
        <button
          className="btn"
          disabled={f.paused}
          onClick={() => f.faults.forEach((fault) => send({ type: 'fault', fault, active: false }))}
        >
          Clear faults
        </button>
      ) : (
        stopped && (
          <button className="btn" disabled={!safe} onClick={() => send({ type: 'reset' })}>
            <RotateCcw />
            Reset safety
          </button>
        )
      )}
    </section>
  );
}
export function Tuning({ f, send }: Props) {
  const [loop, setLoop] = useState<Loop>('temp');
  const stat = f.metrics[loop],
    temp = loop === 'temp';
  const [applied, setApplied] = useState('');
  const key = loop + JSON.stringify(f.config[loop]);
  return (
    <>
      <article className="card pad tuning">
        <h2>
          <SlidersHorizontal />
          PID tuning
        </h2>
        <div className="segments full">
          {(['temp', 'rh'] as const).map((l) => (
            <button key={l} aria-pressed={l === loop} onClick={() => setLoop(l)}>
              {l === 'temp' ? 'Temperature' : 'Humidity'}
            </button>
          ))}
        </div>
        <form
          key={key}
          onChange={() => setApplied('')}
          onSubmit={(e) => {
            e.preventDefault();
            const d = new FormData(e.currentTarget);
            const gains = {
              target: Number(d.get('target')),
              kp: Number(d.get('kp')),
              ki: Number(d.get('ki')),
              kd: Number(d.get('kd')),
            };
            send({ type: 'tune', loop, ...gains });
            setApplied(loop + JSON.stringify(gains));
          }}
        >
          <label>
            Setpoint ({temp ? '°C' : '%RH'})
            <input
              required
              type="number"
              name="target"
              min={temp ? 15 : 30}
              max={temp ? 35 : 95}
              step="any"
              defaultValue={f.config[loop].target}
            />
          </label>
          <div className="grid grid-cols-3 gap-3 my-5">
            {(['kp', 'ki', 'kd'] as const).map((k) => (
              <label key={k}>
                K{k[1]}
                <input
                  required
                  type="number"
                  name={k}
                  min="0"
                  max="100"
                  step="any"
                  defaultValue={f.config[loop][k]}
                />
              </label>
            ))}
          </div>
          <button disabled={f.paused} className="btn primary w-full">
            {key === applied ? (
              <>
                <Check />
                Applied
              </>
            ) : (
              'Apply settings'
            )}
          </button>
        </form>
      </article>
      <article className="card pad response">
        <h2>Response metrics</h2>
        <p>Since the last {temp ? 'temperature' : 'humidity'} adjustment</p>
        <dl>
          <dt>Overshoot</dt>
          <dd>{fmt(stat.overshoot)}%</dd>
          <dt>Settling time</dt>
          <dd>{fmt(stat.settling)} s</dd>
          <dt>Steady-state error</dt>
          <dd>
            {fmt(stat.error, 2)} {temp ? '°C' : '%RH'}
          </dd>
        </dl>
        <p>Settled after 10 s within ±2% of the target. Error is averaged over the last 10 s.</p>
      </article>
    </>
  );
}
export function Events({ frames, more }: { frames: Frame[]; more?: () => void }) {
  const changes: { ms: number; message: string; level: string }[] = [];
  frames.forEach((f, i) => {
    const prev = frames[i - 1];
    function add(message: string, level = '') {
      changes.push({ ms: f.ms, message, level });
    }
    if (!prev) add(f.ms === 0 ? 'Simulation started' : 'History window begins');
    if (f.state !== prev?.state)
      add(f.state === 'RUNNING' ? 'Controller running' : f.state + ' · ' + f.reason, f.reason);
    if (f.led !== prev?.led) add('Grow LED ' + (f.led ? 'on' : 'off'));
    for (const fault of faults) {
      const active = f.faults.includes(fault);
      if (active !== !!prev?.faults.includes(fault))
        add(name(fault) + (active ? ' injected' : ' cleared'), active ? 'warn' : '');
    }
    if (!prev || prev.config === f.config) return;
    for (const loop of ['temp', 'rh'] as const) {
      const g = f.config[loop];
      if (JSON.stringify(prev.config[loop]) !== JSON.stringify(g))
        add(
          (loop === 'temp' ? 'Temperature' : 'Humidity') +
            ' set to ' +
            g.target +
            (loop === 'temp' ? '°C' : '%') +
            ' · PID ' +
            [g.kp, g.ki, g.kd].join(' / '),
        );
    }
    if (prev.config.start !== f.config.start || prev.config.duration !== f.config.duration)
      add('Photoperiod updated');
  });
  return (
    <article className="card pad events">
      <div className="card-head">
        <h2>
          <History />
          {more ? 'Recent events' : 'Event log'}
        </h2>
        {more && (
          <button className="text-btn" onClick={more}>
            View all <ChevronRight size={14} />
          </button>
        )}
      </div>
      {!more && <p>State changes and commands in the last 15 simulated minutes</p>}
      {changes
        .reverse()
        .slice(0, more ? 3 : undefined)
        .map((e, i) => (
          <div className="event" key={i}>
            <i className={e.level ? 'warn' : ''} />
            {e.message}
            <time>{clock(e.ms)}</time>
          </div>
        ))}
    </article>
  );
}
export function Schedule({ f, send, close }: Props & { close: () => void }) {
  const time = new Date(f.config.start * 60000).toISOString().slice(11, 16);
  return (
    <dialog
      ref={(el) => {
        if (el && !el.open) el.showModal();
      }}
      onCancel={close}
      className="card pad"
    >
      <h2>
        <Clock3 />
        Photoperiod
      </h2>
      <p>Daily grow light schedule · Chamber time {clock(f.ms)}</p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const data = new FormData(e.currentTarget);
          const [h, m] = String(data.get('start')).split(':').map(Number);
          send({ type: 'schedule', start: h * 60 + m, duration: Number(data.get('minutes')) });
          close();
        }}
      >
        <label>
          Lights on
          <input required type="time" name="start" defaultValue={time} />
        </label>
        <label className="mt-4">
          Duration (minutes)
          <input
            required
            type="number"
            name="minutes"
            min={0}
            max={1440}
            defaultValue={f.config.duration}
          />
        </label>
        <div className="flex justify-end gap-3 mt-6">
          <button className="btn" type="button" onClick={close}>
            Cancel
          </button>
          <button disabled={f.paused} className="btn primary">
            Save schedule
          </button>
        </div>
      </form>
    </dialog>
  );
}
