// Storyboard workspace: the Remotion storyboard engine (04-pipeline/reel-template) now lives inside the Studio editor.
// The editor server starts Remotion Studio for it in the background (port 3123), lists the storyboard jobs,
// and renders them, so the user only ever opens one app: http://localhost:4000 → "Storyboard" tab.
import {spawn, type ChildProcess} from 'node:child_process';
import path from 'node:path';
import fs from 'node:fs';
import net from 'node:net';
import type {Express} from 'express';

const VP = process.env.VIDEO_PRODUCTION ?? '/Volumes/ADATA LEGEN/Video Production';
const RT = process.env.REEL_TEMPLATE ?? path.join(VP, '04-pipeline', 'reel-template');
const PORT = Number(process.env.STORYBOARD_PORT ?? 3123);
const OUT = path.join(RT, 'out'); // symlink → 03-output
const bin = path.join(RT, 'node_modules', '.bin', 'remotion');

type Status = 'missing' | 'stopped' | 'starting' | 'running' | 'external' | 'error';
let status: Status = 'stopped';
let child: ChildProcess | null = null;
const log: string[] = [];
const push = (s: string) => {
  for (const l of s.split('\n')) if (l.trim()) log.push(l.replace(/\x1b\[[0-9;]*m/g, ''));
  if (log.length > 300) log.splice(0, log.length - 300);
};

interface Render {id: string; job: string; status: 'queued' | 'running' | 'done' | 'error' | 'cancelled'; progress: number; file: string; started: number; ended?: number; message?: string; proc?: ChildProcess}
const renders = new Map<string, Render>();

const env = () => ({...process.env, TMPDIR: path.join(VP, '05-work'), npm_config_cache: path.join(VP, '04-pipeline', 'npm-cache')});

const portOpen = (port: number) =>
  new Promise<boolean>((resolve) => {
    const s = net.connect(port, '127.0.0.1');
    s.once('connect', () => (s.destroy(), resolve(true)));
    s.once('error', () => resolve(false));
  });

function listJobs() {
  const dir = path.join(RT, 'public', 'jobs');
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((j) => /^[a-zA-Z0-9-]+$/.test(j) && fs.existsSync(path.join(dir, j, 'storyboard.json')))
    .map((id) => {
      const f = path.join(dir, id, 'storyboard.json');
      let meta: any = {};
      try {
        const sb = JSON.parse(fs.readFileSync(f, 'utf8'));
        meta = {width: sb.width ?? 1080, height: sb.height ?? 1920, fps: sb.fps ?? 30, duration: (sb.duration ?? 0) + (sb.outro?.seconds ?? 0), title: sb.title ?? sb.name ?? ''};
      } catch {
        meta = {broken: true};
      }
      return {id, modified: fs.statSync(f).mtimeMs, ...meta};
    })
    .sort((a, b) => b.modified - a.modified);
}

function syncJobs() {
  return new Promise<void>((resolve) => {
    const p = spawn(process.execPath, ['scripts/sync-jobs.mjs'], {cwd: RT, env: env()});
    p.stdout.on('data', (d) => push(String(d)));
    p.stderr.on('data', (d) => push(String(d)));
    p.on('close', () => resolve());
    p.on('error', (e) => (push(String(e)), resolve()));
  });
}

export async function startStoryboard() {
  if (!fs.existsSync(path.join(RT, 'src', 'index.ts')) || !fs.existsSync(bin)) {
    status = 'missing';
    push(`storyboard engine not found at ${RT}`);
    return;
  }
  if (child) return;
  if (await portOpen(PORT)) {
    status = 'external'; // already running (e.g. the old launcher) – just use it
    return;
  }
  status = 'starting';
  await syncJobs();
  child = spawn(bin, ['studio', 'src/index.ts', '--port', String(PORT), '--no-open'], {cwd: RT, env: env()});
  const onOut = (d: Buffer) => {
    const s = String(d);
    push(s);
    if (status === 'starting' && /localhost:\d+|Server ready|Built in/i.test(s)) status = 'running';
  };
  child.stdout?.on('data', onOut);
  child.stderr?.on('data', onOut);
  child.on('exit', (code) => {
    push(`storyboard engine stopped (code ${code})`);
    child = null;
    status = code ? 'error' : 'stopped';
  });
  // fall back to a port check in case the log line changes between Remotion versions
  for (let i = 0; i < 60 && status === 'starting'; i++) {
    await new Promise((r) => setTimeout(r, 1000));
    if (await portOpen(PORT)) status = 'running';
  }
}

export function stopStoryboard() {
  for (const r of renders.values()) if (r.proc && r.status === 'running') r.proc.kill('SIGTERM');
  if (child) child.kill('SIGTERM');
  child = null;
}
for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const)
  process.once(sig, () => {
    stopStoryboard();
    process.exit(0);
  });
process.once('exit', stopStoryboard);

// Render protection (idea from VideoHub): one render at a time, at low CPU priority (nice 10) so the Mac stays usable,
// and every output in a folder per day: 03-output/YYYY-MM-DD/<job>-<date-time>.mp4
function startRender(job: string) {
  if (!listJobs().some((j) => j.id === job)) throw new Error(`unknown storyboard job: ${job}`);
  const d = new Date(), z = (n: number) => String(n).padStart(2, '0');
  const day = `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`;
  const name = `${job}-${day.replace(/-/g, '')}-${z(d.getHours())}${z(d.getMinutes())}${z(d.getSeconds())}.mp4`;
  const id = `${job}-${Date.now().toString(36)}`;
  fs.mkdirSync(path.join(OUT, day), {recursive: true});
  const r: Render = {id, job, status: 'queued', progress: 0, file: path.join(OUT, day, name), started: Date.now()};
  renders.set(id, r);
  pump();
  return id;
}

function pump() {
  if ([...renders.values()].some((r) => r.status === 'running')) return;
  const r = [...renders.values()].find((x) => x.status === 'queued');
  if (!r) return;
  r.status = 'running';
  r.started = Date.now();
  const p = spawn('/usr/bin/nice', ['-n', '10', bin, 'render', 'src/index.ts', r.job, path.relative(RT, r.file).startsWith('..') ? r.file : path.join('out', path.relative(OUT, r.file))], {cwd: RT, env: env()});
  r.proc = p;
  const onOut = (d: Buffer) => {
    const s = String(d);
    const m = [...s.matchAll(/(\d+)\s*\/\s*(\d+)/g)].pop();
    if (m && Number(m[2]) > 0) r.progress = Math.min(0.99, Number(m[1]) / Number(m[2]));
    const line = s.replace(/\x1b\[[0-9;]*m/g, '').trim().split('\n').pop();
    if (line) r.message = line.slice(0, 200);
  };
  p.stdout.on('data', onOut);
  p.stderr.on('data', onOut);
  p.on('close', (code) => {
    if (r.status !== 'cancelled') {
      r.ended = Date.now();
      r.status = code === 0 && fs.existsSync(r.file) ? 'done' : 'error';
      if (r.status === 'done') r.progress = 1;
    }
    pump();
  });
}

const pub = (r: Render) => ({...r, proc: undefined});

export function mountStoryboard(app: Express) {
  const h = (fn: (req: any) => unknown) => async (req: any, res: any) => {
    try {
      res.json(await fn(req));
    } catch (e: any) {
      res.status(400).json({error: e?.message ?? String(e)});
    }
  };
  app.get('/api/storyboards', h(() => ({status, port: PORT, jobs: listJobs(), renders: [...renders.values()].map(pub).reverse().slice(0, 20)})));
  app.get('/api/storyboards/log', h(() => ({log: log.slice(-120)})));
  app.post('/api/storyboards/start', h(async () => (void startStoryboard(), {status})));
  app.post('/api/storyboards/restart', h(async () => {
    stopStoryboard();
    status = 'stopped';
    await new Promise((r) => setTimeout(r, 800));
    void startStoryboard();
    return {status: 'starting'};
  }));
  // re-list jobs for the Remotion sidebar after Claude creates a new storyboard folder
  app.post('/api/storyboards/sync', h(async () => (await syncJobs(), {jobs: listJobs()})));
  app.post('/api/storyboards/render', h((req) => ({id: startRender(String(req.body?.job ?? ''))})));
  app.post('/api/storyboards/render/:id/cancel', h((req) => {
    const r = renders.get(String(req.params.id));
    if (r?.status === 'queued') r.status = 'cancelled';
    else if (r?.proc && r.status === 'running') (r.status = 'cancelled'), r.proc.kill('SIGTERM'), setTimeout(pump, 500);
    return {ok: true};
  }));
  app.post('/api/storyboards/reveal', h((req) => {
    const r = renders.get(String(req.body?.id ?? ''));
    const target = r?.file && fs.existsSync(r.file) ? r.file : fs.realpathSync(OUT);
    spawn('open', r?.file && fs.existsSync(r.file) ? ['-R', target] : [target]);
    return {ok: true};
  }));
}
