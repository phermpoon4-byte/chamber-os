import { useEffect, useRef, useState } from 'react';
import type { Frame, Response, Command } from '../../shared/protocol';

export function useSession() {
  const dispatch = useRef<((cmd: Command) => void) | null>(null);
  const [online, setOnline] = useState(false);
  const [frames, setFrames] = useState<Frame[]>([]);
  const [error, setError] = useState('');
  useEffect(() => {
    let disposed = false,
      timer: number,
      deadline: number;
    function receive(msg: Response) {
      if (disposed) return;
      if (msg.type === 'error') {
        setError(msg.message);
        return;
      }
      setOnline(true);
      if (msg.type === 'history') setFrames(msg.frames);
      else
        setFrames((prev) => [
          ...(prev.at(-1)?.ms === msg.ms ? prev.slice(0, -1) : prev).slice(-1800),
          msg,
        ]);
    }

    if (import.meta.env.MODE === 'pages') {
      let interval: number;
      function fail(e: unknown) {
        clearInterval(interval);
        dispatch.current = null;
        if (!disposed) {
          console.error(e);
          setOnline(false);
          setError('The browser simulation could not run. Reload the page to retry.');
        }
      }
      import('./browser')
        .then(async ({ createSimulation }) => {
          const twin = await createSimulation();
          const frames = await twin.warmup();
          if (disposed) return;
          dispatch.current = (cmd) => twin.command(cmd);
          receive({ type: 'history', frames });
          interval = window.setInterval(() => twin.tick().then(receive).catch(fail), 500);
        })
        .catch(fail);
      return () => {
        disposed = true;
        dispatch.current = null;
        clearInterval(interval);
      };
    }

    let socket: WebSocket;
    function connect() {
      socket = new WebSocket(
        (location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws',
      );
      function heartbeat() {
        window.clearTimeout(deadline);
        deadline = window.setTimeout(() => socket.close(), 4000);
      }
      heartbeat();
      socket.onopen = () => {
        dispatch.current = (cmd) => socket.send(JSON.stringify(cmd));
      };
      socket.onmessage = (event) => {
        heartbeat();
        receive(JSON.parse(event.data));
      };
      socket.onclose = () => {
        dispatch.current = null;
        window.clearTimeout(deadline);
        setOnline(false);
        if (!disposed) timer = window.setTimeout(connect, 1200);
      };
    }
    connect();
    return () => {
      disposed = true;
      clearTimeout(timer);
      clearTimeout(deadline);
      socket.close();
    };
  }, []);
  function send(cmd: Command) {
    if (dispatch.current) {
      setError('');
      dispatch.current(cmd);
    } else setError('Connection lost. Reconnect to send a command.');
  }
  return { online, frames, send, error };
}

export const fmt = (x: number | null | undefined, d = 1) => (x == null ? '—' : x.toFixed(d));
export function clock(ms: number) {
  return new Date(ms + 43200000).toISOString().slice(11, 19);
}
export function download(frames: Frame[]) {
  const header =
    'ms,time,temp_C,target_C,rh_pct,target_rh,lux,ambient_C,heater_pct,actual_heater_pct,fan_pct,mist_pct,led,state,reason,faults,alerts,temp_kp,temp_ki,temp_kd,rh_kp,rh_ki,rh_kd';
  const rows = frames.map((f) => {
    const { temp, rh } = f.config;
    return [
      f.ms,
      clock(f.ms),
      f.temp,
      temp.target,
      f.rh,
      rh.target,
      f.lux,
      f.ambient,
      f.heater,
      f.actualHeater,
      f.fan,
      f.mist,
      f.led,
      f.state,
      f.reason,
      f.faults.join('|'),
      f.alerts.join('|'),
      temp.kp,
      temp.ki,
      temp.kd,
      rh.kp,
      rh.ki,
      rh.kd,
    ].join(',');
  });
  const url = URL.createObjectURL(new Blob([[header, ...rows].join('\r\n')], { type: 'text/csv' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = 'chamber-01-' + frames.at(-1)?.ms + '.csv';
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
