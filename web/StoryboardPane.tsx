// Storyboard workspace: the old "Video Studio" (Remotion storyboard engine) inside the editor.
// Left: every storyboard job. Centre: live Remotion preview of the selected job. Right: render queue.
import React, {useEffect, useState} from 'react';
import {api, set, useStore} from './store';
import {Clapperboard, RefreshCw, Download, ExternalLink, FolderOpen, Loader2, RotateCcw, X, Pencil} from 'lucide-react';

interface SbJob {id: string; modified: number; width?: number; height?: number; fps?: number; duration?: number; title?: string; broken?: boolean}
interface SbRender {id: string; job: string; status: 'queued' | 'running' | 'done' | 'error' | 'cancelled'; progress: number; file: string; started: number; ended?: number; message?: string}
interface SbState {status: string; port: number; dir?: string; jobs: SbJob[]; renders: SbRender[]}

const STATUS_TEXT: Record<string, string> = {
  running: 'চালু আছে',
  external: 'চালু আছে',
  starting: 'চালু হচ্ছে…',
  stopped: 'বন্ধ',
  error: 'সমস্যা হয়েছে',
  missing: 'storyboard project not found',
  disabled: 'off (STORYBOARD_DIR not set)',
};

export function StoryboardPane() {
  const [st, setSt] = useState<SbState | null>(null);
  const [job, setJob] = useState<string>(() => {
    try {
      return localStorage.getItem('studio.sbJob') ?? '';
    } catch {
      return '';
    }
  });
  const [nonce, setNonce] = useState(0);
  const [showLog, setShowLog] = useState(false);
  const [log, setLog] = useState<string[]>([]);

  const refresh = async () => {
    try {
      setSt(await api<SbState>('GET', '/api/storyboards'));
    } catch {
      /* toast shown by api() */
    }
  };
  useEffect(() => {
    void refresh();
    const t = setInterval(refresh, 2000);
    return () => clearInterval(t);
  }, []);
  useEffect(() => {
    if (!showLog) return;
    const load = () => api<{log: string[]}>('GET', '/api/storyboards/log').then((r) => setLog(r.log)).catch(() => {});
    void load();
    const t = setInterval(load, 2000);
    return () => clearInterval(t);
  }, [showLog]);

  const jobs = st?.jobs ?? [];
  const current = job && jobs.some((j) => j.id === job) ? job : jobs[0]?.id ?? '';
  const pick = (id: string) => {
    setJob(id);
    try {
      localStorage.setItem('studio.sbJob', id);
    } catch {
      /* private mode */
    }
  };
  const ready = st?.status === 'running' || st?.status === 'external';
  const url = st ? `${window.location.protocol}//${window.location.hostname}:${st.port}/${current}` : '';
  const active = (st?.renders ?? []).filter((r) => r.status === 'running');

  return (
    <div className="sb-wrap">
      <aside className="sb-jobs panel">
        <div className="sb-head">
          <Clapperboard size={14} /> স্টোরিবোর্ড জব
          <button className="ghost icon" title="নতুন জব খোঁজো" onClick={() => api('POST', '/api/storyboards/sync').then(() => (refresh(), setNonce((n) => n + 1)))}>
            <RefreshCw size={13} />
          </button>
        </div>
        <div className="sb-list">
          {jobs.length === 0 && <div className="sb-empty">এখনো কোনো স্টোরিবোর্ড নেই। Claude-কে এডিট করতে দিলে এখানে দেখাবে।</div>}
          {jobs.map((j) => (
            <button key={j.id} className={`sb-job ${j.id === current ? 'on' : ''}`} onClick={() => pick(j.id)}>
              <span className="sb-name">{j.title || j.id}</span>
              <span className="sb-meta">
                {j.broken ? 'storyboard.json ভাঙা' : `${j.width}×${j.height} · ${Math.round(j.duration ?? 0)}s`} · {new Date(j.modified).toLocaleDateString()}
              </span>
            </button>
          ))}
        </div>
      </aside>

      <section className="sb-main panel">
        <div className="sb-bar">
          <span className={`sb-dot ${ready ? 'ok' : st?.status === 'starting' ? 'wait' : 'bad'}`} />
          প্রিভিউ ইঞ্জিন: {STATUS_TEXT[st?.status ?? 'stopped'] ?? st?.status}
          <div style={{flex: 1}} />
          <button className="ghost" onClick={() => setNonce((n) => n + 1)} title="প্রিভিউ রিলোড">
            <RotateCcw size={13} /> রিলোড
          </button>
          <button className="ghost" disabled={!ready || !current} onClick={() => window.open(url, '_blank')} title="নতুন ট্যাবে খোলো">
            <ExternalLink size={13} /> নতুন ট্যাবে
          </button>
          <button className="ghost" onClick={() => setShowLog((v) => !v)}>লগ</button>
          {!ready && st?.status !== 'starting' && st?.status !== 'missing' && st?.status !== 'disabled' && (
            <button onClick={() => api('POST', '/api/storyboards/restart').then(refresh)}>চালু করো</button>
          )}
          <button className="primary" disabled={!current || st?.status === 'missing' || st?.status === 'disabled'} onClick={() => api('POST', '/api/storyboards/render', {job: current}).then(refresh)}>
            <Download size={13} /> রেন্ডার করো
          </button>
        </div>
        <div className="sb-frame">
          {ready && current ? (
            <iframe key={`${current}-${nonce}`} src={url} title="Storyboard preview" allow="autoplay; fullscreen" />
          ) : (
            <div className="sb-wait">
              {st?.status === 'starting' ? (
                <>
                  <Loader2 className="spin" size={22} /> প্রিভিউ ইঞ্জিন চালু হচ্ছে, প্রথমবার ২০–৪০ সেকেন্ড লাগতে পারে…
                </>
              ) : st?.status === 'disabled' ? (
                'Storyboards are optional and off. To use them, set STORYBOARD_DIR in .env to a Remotion project folder (with src/index.ts and node_modules) and restart Studio.'
              ) : st?.status === 'missing' ? (
                `No Remotion project found at STORYBOARD_DIR (${st.dir ?? ''}): it needs src/index.ts and node_modules/.bin/remotion (run npm install there).`
              ) : !current ? (
                'বাঁ দিক থেকে একটা জব বেছে নিন।'
              ) : (
                'প্রিভিউ ইঞ্জিন বন্ধ আছে। ওপরে "চালু করো" চাপুন।'
              )}
            </div>
          )}
          {showLog && (
            <pre className="sb-log">
              {log.join('\n') || 'লগ খালি'}
            </pre>
          )}
        </div>
      </section>

      <aside className="sb-renders panel">
        <div className="sb-head">
          রেন্ডার {active.length ? `(${active.length} চলছে)` : ''}
          <button className="ghost icon" title="আউটপুট ফোল্ডার খোলো" onClick={() => api('POST', '/api/storyboards/reveal', {})}>
            <FolderOpen size={13} />
          </button>
        </div>
        <div className="sb-list">
          {(st?.renders ?? []).length === 0 && <div className="sb-empty">রেন্ডার করা ভিডিও 03-output ফোল্ডারে জমা হয়।</div>}
          {(st?.renders ?? []).map((r) => (
            <div key={r.id} className={`sb-render ${r.status}`}>
              <div className="sb-name">{r.job}</div>
              <div className="sb-prog">
                <i style={{width: `${Math.round(r.progress * 100)}%`}} />
              </div>
              <div className="sb-meta">
                {r.status === 'queued' ? 'লাইনে আছে (একবারে একটা রেন্ডার)' : r.status === 'running' ? `${Math.round(r.progress * 100)}%` : r.status === 'done' ? 'শেষ ✓' : r.status === 'cancelled' ? 'বাতিল' : 'ব্যর্থ'}
                {r.status === 'error' && r.message ? ` · ${r.message}` : ''}
              </div>
              <div className="sb-actions">
                {(r.status === 'running' || r.status === 'queued') && (
                  <button className="ghost icon" title="বাতিল" onClick={() => api('POST', `/api/storyboards/render/${r.id}/cancel`).then(refresh)}>
                    <X size={12} />
                  </button>
                )}
                {r.status === 'done' && (
                  <button className="ghost icon" title="Show in file manager" onClick={() => api('POST', '/api/storyboards/reveal', {id: r.id})}>
                    <FolderOpen size={12} />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
        <button className="ghost sb-back" onClick={() => setWorkspace('editor')}>
          <Pencil size={13} /> এডিটরে ফিরে যাও
        </button>
      </aside>
    </div>
  );
}

export function setWorkspace(ws: 'editor' | 'storyboard') {
  set({workspace: ws});
  try {
    localStorage.setItem('studio.workspace', ws);
  } catch {
    /* private mode */
  }
}

export function WorkspaceSwitch() {
  const value = useStore((s) => s.workspace);
  return (
    <div className="group ws-switch" title="ওয়ার্কস্পেস">
      <button className={value === 'editor' ? 'on' : ''} onClick={() => setWorkspace('editor')}>
        <Pencil size={13} /> <span className="lbl">এডিটর</span>
      </button>
      <button className={value === 'storyboard' ? 'on' : ''} onClick={() => setWorkspace('storyboard')}>
        <Clapperboard size={13} /> <span className="lbl">স্টোরিবোর্ড</span>
      </button>
    </div>
  );
}
