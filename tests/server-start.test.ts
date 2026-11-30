// Starts the real server on a free port with an empty data folder: first run must create everything and serve.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawn, spawnSync} from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import {DATA_SUBDIRS, ROOT} from '../server/config.mjs';

const hasFfmpeg = !spawnSync('ffmpeg', ['-version']).error && !spawnSync('ffprobe', ['-version']).error;

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.listen(0, '127.0.0.1', () => {
      const p = (s.address() as net.AddressInfo).port;
      s.close(() => resolve(p));
    });
    s.on('error', reject);
  });
}

function startServer(env: Record<string, string>) {
  const child = spawn(process.execPath, ['--import', 'tsx', path.join(ROOT, 'server', 'index.ts')], {
    cwd: ROOT,
    env: {...process.env, STUDIO_CHECKED: '', STORYBOARD_DIR: '', ...env},
  });
  let out = '';
  let err = '';
  child.stdout.on('data', (d) => (out += d));
  child.stderr.on('data', (d) => (err += d));
  const exited = new Promise<number | null>((resolve) => child.on('exit', (code) => resolve(code)));
  return {child, exited, output: () => ({out, err})};
}

test('first run with an empty data folder creates it and serves the API', {skip: !hasFfmpeg && 'ffmpeg not installed', timeout: 120_000}, async () => {
  const data = path.join(ROOT, '.cache', `test-start-${process.pid}`);
  fs.rmSync(data, {recursive: true, force: true});
  const port = await freePort();
  const s = startServer({STUDIO_DATA: data, PORT: String(port)});
  try {
    const t0 = Date.now();
    while (!s.output().out.includes('Studio server on')) {
      if (Date.now() - t0 > 90_000) throw new Error(`server did not start:\n${s.output().out}\n${s.output().err}`);
      if (s.child.exitCode !== null) throw new Error(`server exited ${s.child.exitCode}:\n${s.output().err}`);
      await new Promise((r) => setTimeout(r, 200));
    }
    assert.match(s.output().out, new RegExp(`Studio server on http://127\\.0\\.0\\.1:${port}`));
    for (const d of DATA_SUBDIRS) assert.ok(fs.existsSync(path.join(data, d)), `${d} created`);
    const projects = await (await fetch(`http://127.0.0.1:${port}/api/projects`)).json();
    assert.equal(projects.projects.length, 1);
    assert.equal(fs.readdirSync(path.join(data, 'projects')).filter((f) => f.endsWith('.json')).length, 1);
    const presets = await (await fetch(`http://127.0.0.1:${port}/api/presets`)).json();
    assert.ok(presets.some((p: {name: string}) => p.name === 'exampleTalkingHead'));
    const sb = await (await fetch(`http://127.0.0.1:${port}/api/storyboards`)).json();
    assert.equal(sb.status, 'disabled');
  } finally {
    s.child.kill('SIGTERM');
    await s.exited;
    fs.rmSync(data, {recursive: true, force: true});
  }
});

test('missing ffmpeg: the server explains and exits 1 instead of printing a stack trace', {timeout: 60_000}, async () => {
  const data = path.join(ROOT, '.cache', `test-noff-${process.pid}`);
  const s = startServer({STUDIO_DATA: data, PORT: String(await freePort()), FFMPEG: 'definitely-not-ffmpeg-xyz'});
  const code = await s.exited;
  const {err} = s.output();
  assert.equal(code, 1);
  assert.match(err, /Studio cannot start/);
  assert.match(err, /\[FAIL\] ffmpeg/);
  assert.match(err, /fix: /);
  assert.doesNotMatch(err, /^\s+at .+:\d+:\d+\)?$/m, 'no stack trace');
  assert.ok(!fs.existsSync(data), 'nothing created when prerequisites are missing');
});

test('port already in use: one clear line, exit 1', {skip: !hasFfmpeg && 'ffmpeg not installed', timeout: 120_000}, async () => {
  const blocker = net.createServer().listen(0, '127.0.0.1');
  await new Promise((r) => blocker.once('listening', r));
  const port = (blocker.address() as net.AddressInfo).port;
  const data = path.join(ROOT, '.cache', `test-busy-${process.pid}`);
  try {
    const s = startServer({STUDIO_DATA: data, PORT: String(port)});
    const code = await s.exited;
    assert.equal(code, 1);
    assert.match(s.output().err, new RegExp(`Port ${port} on 127\\.0\\.0\\.1 is already in use`));
    assert.doesNotMatch(s.output().err, /^\s+at .+:\d+:\d+\)?$/m);
  } finally {
    blocker.close();
    fs.rmSync(data, {recursive: true, force: true});
  }
});
