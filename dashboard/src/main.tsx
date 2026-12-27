import { createRoot } from 'react-dom/client';
import { useState } from 'react';
import {
  LayoutDashboard,
  SlidersHorizontal,
  ScrollText,
  Pause,
  Play,
  Download,
  Clock3,
  Cpu,
} from 'lucide-react';
import { Charts } from './Charts';
import { Alert, Chaos, Events, Schedule, Tuning, TwinPanel } from './Panels';
import { useSession, clock, download } from './session';
import '@fontsource-variable/inter';
import './style.css';

const tabs = [
  ['Overview', LayoutDashboard],
  ['PID tuning', SlidersHorizontal],
  ['Event log', ScrollText],
] as const;
function App() {
  const { online, frames, send, error } = useSession();
  const [tab, setTab] = useState(0);
  const [schedule, setSchedule] = useState(false);
  const f = frames.at(-1);
  const stopped = f?.state === 'EMERGENCY_SHUTDOWN';
  return (
    <>
      <header>
        <div className="wrap topbar">
          <div className="brand">
            <img src={import.meta.env.BASE_URL + 'leaf.svg'} alt="" />
            Canopy<span>OS</span>
          </div>
          <nav>
            {tabs.map(([name, Icon], i) => (
              <button
                key={name}
                aria-current={tab === i ? 'page' : undefined}
                onClick={() => setTab(i)}
              >
                <Icon />
                {name}
              </button>
            ))}
          </nav>
          <div className="connection">
            <span className={online ? 'dot' : 'dot gray'} />
            <span role="status">{online ? 'Connected' : 'Connecting…'}</span>
            <span className="chip">
              <Cpu />
              {import.meta.env.MODE === 'pages' ? 'Browser simulation' : 'ESP32'}
            </span>
          </div>
        </div>
      </header>
      {f ? (
        <main className="wrap">
          <div className="titlebar">
            <div className="flex items-center gap-3.5">
              <h1>Chamber 01</h1>
              <span className={'status ' + (!online || f.paused ? 'hold' : f.reason ? 'bad' : '')}>
                <i />
                {!online
                  ? 'Offline'
                  : f.paused
                    ? 'Paused'
                    : stopped
                      ? 'Shutdown'
                      : f.reason
                        ? 'Warning'
                        : 'Running'}
              </span>
            </div>
            <div className="actions">
              <time title="Chamber time">
                <Clock3 />
                {clock(f.ms)}
              </time>
              <button
                className="btn"
                disabled={!online}
                onClick={() => send({ type: 'pause', active: !f.paused })}
              >
                {f.paused ? (
                  <>
                    <Play />
                    Resume
                  </>
                ) : (
                  <>
                    <Pause />
                    Pause
                  </>
                )}
              </button>
              <button className="btn primary" onClick={() => download(frames)}>
                <Download />
                Export CSV
              </button>
            </div>
          </div>
          {!online && !error && (
            <div role="alert" className="alert">
              Connection lost. Showing last readings while reconnecting.
            </div>
          )}
          {error && (
            <div role="alert" className="alert">
              {error}
            </div>
          )}
          <Alert f={f} send={send} />
          <div className={'layout tab' + tab}>
            {tab === 2 ? <Events frames={frames} /> : <Charts frames={frames} />}
            <aside className="stack">
              {tab === 1 ? (
                <Tuning f={f} send={send} />
              ) : (
                <TwinPanel f={f} schedule={() => setSchedule(true)} />
              )}
              <Chaos f={f} send={send} />
              {tab === 0 && (
                <Events
                  frames={frames}
                  more={() => {
                    setTab(2);
                    window.scrollTo(0, 0);
                  }}
                />
              )}
            </aside>
          </div>
          {schedule && <Schedule f={f} send={send} close={() => setSchedule(false)} />}
        </main>
      ) : error ? (
        <div role="alert" className="wrap alert danger">
          {error}
        </div>
      ) : (
        <div className="text-center p-24 text-slate-500">Connecting to the digital twin…</div>
      )}
    </>
  );
}
createRoot(document.getElementById('root')!).render(<App />);
