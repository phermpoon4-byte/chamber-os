import { useState } from 'react';
import { Activity, Droplets, Thermometer, ChartNoAxesCombined } from 'lucide-react';
import type { Frame, Loop } from '../../shared/protocol';
import { clock, fmt } from './session';

const channels = [
  { key: 'heater', name: 'Heater', color: '#ef7738' },
  { key: 'fan', name: 'Fan', color: '#168565' },
  { key: 'mist', name: 'Mist', color: '#3487ed' },
  { key: 'actualHeater', name: 'Actual heat', color: '#ab54bd' },
] as const;
type Plot = Loop | 'output';
function scale(min: number, max: number) {
  const raw = Math.max(0.1, (max - min) / 3);
  const order = 10 ** Math.floor(Math.log10(raw));
  const step = ([1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].find((s) => s * order >= raw) ?? 10) * order;
  const bottom = Math.floor((min + max) / 2 / step - 1.5) * step;
  return { bottom: bottom + 4 * step < max ? bottom + step : bottom, step };
}
function Graph({ frames, kind }: { frames: Frame[]; kind: Plot }) {
  const [hover, setHover] = useState<number | null>(null);
  const pwm = kind === 'output';
  const color = kind === 'temp' ? '#f17b32' : '#3386ea';
  const series = pwm
    ? channels
        .slice(0, frames.some((f) => f.faults.includes('HEATER_STUCK_ON')) ? 4 : 3)
        .map((c) => ({ ...c, values: frames.map((f) => f[c.key]) }))
    : [
        { name: 'Actual', color, values: frames.map((f) => f[kind]) },
        { name: 'Target', color, values: frames.map((f) => f.config[kind].target) },
      ];
  const values = series.flatMap((s) => s.values).filter((x): x is number => x !== null);
  const { bottom, step } = pwm
    ? { bottom: 0, step: 25 }
    : scale(Math.min(...values), Math.max(...values));
  const x = (i: number) => (1000 * i) / Math.max(frames.length - 1, 1);
  const y = (v: number) => 100 - ((v - bottom) * 25) / step;
  const index = (ratio: number) => Math.round(ratio * (frames.length - 1));
  function path(arr: (number | null)[], stairs: boolean) {
    let d = '',
      prev: number | null = null;
    arr.forEach((v, i) => {
      if (v !== null) {
        if (prev === null) d += 'M' + x(i).toFixed(2) + ' ' + y(v).toFixed(2);
        else if (stairs) {
          if (v !== prev || i === arr.length - 1)
            d += 'H' + x(i).toFixed(2) + 'V' + y(v).toFixed(2);
        } else d += 'L' + x(i).toFixed(2) + ' ' + y(v).toFixed(2);
      }
      prev = v;
    });
    return d;
  }
  const at = index(hover ?? 1);
  return (
    <div
      className="plot"
      role="img"
      aria-label={kind + ' history'}
      onPointerMove={(e) => {
        const box = e.currentTarget.getBoundingClientRect();
        setHover(Math.max(0, Math.min(1, (e.clientX - box.left) / box.width)));
      }}
      onPointerLeave={() => setHover(null)}
    >
      {[0, 1, 2, 3, 4].map((n) => (
        <div className="gridline" key={n} style={{ bottom: n * 25 + '%' }}>
          <span>{+(bottom + n * step).toFixed(2)}</span>
        </div>
      ))}
      {[0, 1 / 6, 2 / 6, 0.5, 4 / 6, 5 / 6, 1].map((r) => (
        <span className="tick" key={r} style={{ left: r * 100 + '%' }}>
          {clock(frames[index(r)].ms)}
        </span>
      ))}
      <svg
        viewBox="0 0 1000 100"
        preserveAspectRatio="none"
        className="absolute inset-0 w-full h-full overflow-visible"
      >
        <defs>
          <linearGradient id={kind} x2="0%" y2="100%">
            <stop stopColor={color} stopOpacity=".18" />
            <stop offset="1" stopColor={color} stopOpacity=".015" />
          </linearGradient>
        </defs>
        {!pwm && series[0].values.every((v) => v !== null) && (
          <path d={path(series[0].values, false) + 'L1000 100H0Z'} fill={'url(#' + kind + ')'} />
        )}
        {series.map((s, i) => {
          const target = !pwm && i === 1;
          return (
            <path
              key={s.name}
              d={path(s.values, target)}
              fill="none"
              stroke={target ? '#84918e' : s.color}
              strokeWidth={target ? 1.5 : 2.1}
              strokeDasharray={target ? '6 5' : undefined}
              vectorEffect="non-scaling-stroke"
              strokeLinejoin="round"
            />
          );
        })}
      </svg>
      {series.map(
        (s, i) =>
          !(!pwm && i === 1) &&
          s.values[at] != null && (
            <i
              key={s.name}
              className="end-dot"
              style={{ left: x(at) / 10 + '%', top: y(s.values[at]!) + '%', background: s.color }}
            />
          ),
      )}
      {hover !== null && (
        <div className="cursor-line" style={{ left: hover * 100 + '%' }}>
          <div className={'tip ' + (hover > 0.6 ? 'right-2' : 'left-2')}>
            {clock(frames[at].ms)}
            {series.map((s) => (
              <div key={s.name}>
                {s.name} <b>{fmt(s.values[at], 2)}</b>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function Trend({ kind, frames }: { kind: Loop; frames: Frame[] }) {
  const f = frames.at(-1)!;
  const temp = kind === 'temp';
  const Icon = temp ? Thermometer : Droplets;
  const unit = temp ? '°C' : '%';
  return (
    <section className={'trend ' + kind}>
      <div className="flex items-center gap-2.5">
        <span className="sensor-icon">
          <Icon size={20} />
        </span>
        <h3>{temp ? 'Temperature' : 'Humidity'}</h3>
        <div className="reading" data-testid={kind}>
          {fmt(f[kind])}
          <span>{unit}</span>
        </div>
        <span className="target ml-auto">
          Target {fmt(f.config[kind].target)}
          {unit}
        </span>
      </div>
      <Graph kind={kind} frames={frames} />
    </section>
  );
}

export function Charts({ frames }: { frames: Frame[] }) {
  const [minutes, setMinutes] = useState(5);
  const visible = frames.slice(-minutes * 120 - 1);
  const last = frames.at(-1)!;
  return (
    <div className="stack min-w-0">
      <article className="card climate">
        <div className="card-head">
          <h2>
            <Activity />
            Climate telemetry
          </h2>
          <div className="segments">
            {[1, 5, 15].map((m) => (
              <button key={m} aria-pressed={m === minutes} onClick={() => setMinutes(m)}>
                {m}m
              </button>
            ))}
          </div>
        </div>
        <Trend kind="temp" frames={visible} />
        <Trend kind="rh" frames={visible} />
      </article>
      <article className="card outputs">
        <div className="card-head">
          <h2>
            <ChartNoAxesCombined />
            Actuator output
          </h2>
          <span className="small">PWM (%)</span>
        </div>
        <div className="legend">
          {channels
            .slice(0, visible.some((f) => f.faults.includes('HEATER_STUCK_ON')) ? 4 : 3)
            .map((c) => (
              <span key={c.key}>
                <i style={{ background: c.color }} />
                {c.name} <b>{fmt(last[c.key], 0)}%</b>
              </span>
            ))}
        </div>
        <Graph frames={visible} kind="output" />
      </article>
    </div>
  );
}
