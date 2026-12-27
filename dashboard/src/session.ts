import { useEffect, useRef, useState } from 'react';
import type { Frame, Response, Command } from '../../shared/protocol';

export function useSession() {
  const ws = useRef<WebSocket | null>(null);
  const [online, setOnline] = useState(false);
  const [frames, setFrames] = useState<Frame[]>([]);
  const [error, setError] = useState('');
  useEffect(() => {
    let disposed = false,
      timer: number,
      deadline: number;
    function connect() {
      const socket = (ws.current = new WebSocket(
        (location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws',
      ));
      function heartbeat() {
        window.clearTimeout(deadline);
        deadline = window.setTimeout(() => socket.close(), 4000);
      }
      heartbeat();
      socket.onmessage = (event) => {
        heartbeat();
        const msg: Response = JSON.parse(event.data);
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
      };
      socket.onclose = () => {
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
      ws.current?.close();
    };
  }, []);
  function send(cmd: Command) {
    if (ws.current?.readyState === WebSocket.OPEN) {
      setError('');
      ws.current.send(JSON.stringify(cmd));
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
