// Optional components: detection, the feature table, and what the ffmpeg renderer says it will leave out.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {ROOT} from '../server/config.mjs';
import {featureTableMarkdown, FEATURES, remotionStatus, REMOTION_PACKAGES} from '../server/optional.mjs';
import {planFfmpeg} from '../server/ffrender';
import {emptyProject} from '../shared/timeline';
import type {Project} from '../shared/types';

test('Remotion detection: absent, installed, switched off', () => {
  const root = path.join(ROOT, '.cache', `test-optional-${process.pid}`);
  fs.rmSync(root, {recursive: true, force: true});
  try {
    const absent = remotionStatus({root});
    assert.equal(absent.installed, false);
    assert.equal(absent.available, false);
    assert.match(absent.reason, /not installed/);
    assert.match(absent.enable, /npm run remotion:install/);
    for (const p of REMOTION_PACKAGES) {
      const dir = path.join(root, 'remotion', 'node_modules', p);
      fs.mkdirSync(dir, {recursive: true});
      fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({name: p, version: '9.9.9'}));
    }
    const on = remotionStatus({root});
    assert.deepEqual([on.installed, on.available, on.version], [true, true, '9.9.9']);
    const off = remotionStatus({root, remotionDisabled: true});
    assert.deepEqual([off.installed, off.available], [true, false]);
    assert.match(off.reason, /STUDIO_REMOTION=off/);
  } finally {
    fs.rmSync(root, {recursive: true, force: true});
  }
});

test('Remotion is not a dependency of the main install', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  const all = {...pkg.dependencies, ...pkg.devDependencies, ...pkg.optionalDependencies};
  for (const name of Object.keys(all)) assert.ok(name !== 'remotion' && !name.startsWith('@remotion/'), `${name} must live in remotion/package.json`);
  const rem = JSON.parse(fs.readFileSync(path.join(ROOT, 'remotion', 'package.json'), 'utf8'));
  for (const p of REMOTION_PACKAGES) assert.ok(rem.dependencies[p], `${p} pinned in remotion/package.json`);
  // nothing outside remotion/ may import Remotion at module load
  for (const dir of ['server', 'shared', 'web', 'mcp']) {
    for (const f of fs.readdirSync(path.join(ROOT, dir))) {
      if (!/\.(ts|tsx|mjs)$/.test(f)) continue;
      const src = fs.readFileSync(path.join(ROOT, dir, f), 'utf8');
      assert.doesNotMatch(src, /^import[^;]*from '(remotion|@remotion\/[^']+)'/m, `${dir}/${f} imports Remotion`);
      assert.doesNotMatch(src, /^import[^;]*from '\.\.\/remotion\//m, `${dir}/${f} imports remotion/ code`);
    }
  }
});

test('README has the optional-components table, identical to server/optional.mjs', () => {
  const readme = fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8');
  assert.ok(readme.includes(featureTableMarkdown()), 'run: node -e "import(\'./server/optional.mjs\').then(m=>console.log(m.featureTableMarkdown()))" and paste it into README.md');
  assert.ok(FEATURES.some((f) => f.needs === 'remotion'));
  assert.ok(FEATURES.some((f) => f.needs === 'whisper'));
  assert.match(readme, /remotion\.dev\/docs\/license/);
});

function sample(): Project {
  const p = emptyProject('t', 'test');
  p.assets.push({id: 'a', name: 'a.mp4', path: '/x/a.mp4', kind: 'video', duration: 10, width: 1920, height: 1080, fps: 25, hasAudio: true});
  p.segments.push({id: 's1', assetId: 'a', in: 0, out: 5, volume: 1, focusX: 0.5, focusY: 0.5, transition: {type: 'none', duration: 0}});
  p.segments.push({id: 's2', assetId: 'a', in: 6, out: 9, volume: 1, focusX: 0.5, focusY: 0.5, transition: {type: 'wipe', duration: 0.5}});
  p.overlays.push({id: 'k', type: 'kinetic', start: 1, end: 2, text: 'hey'});
  p.overlays.push({id: 't', type: 'title', start: 0, end: 1, text: 'Title'});
  p.captions.push({id: 'c', assetId: 'a', srcStart: 0, srcEnd: 2, text: 'hello'});
  return p;
}

test('ffmpeg plan without Remotion and without libass: lists what is left out and what is simplified', () => {
  const plan = planFfmpeg(sample(), {remotion: false, libass: false});
  assert.equal(plan.graphics, 'ffmpeg');
  assert.equal(plan.captions, 'subtitle track');
  assert.ok(plan.omitted.some((x) => x.includes('kinetic') && x.includes('Remotion')));
  assert.ok(plan.omitted.some((x) => x.includes('title') && x.includes('libass')));
  assert.ok(plan.approximated.some((x) => x.includes('wipe')));
});

test('ffmpeg plan with libass draws titles and burns captions; with Remotion nothing is left out', () => {
  const a = planFfmpeg(sample(), {remotion: false, libass: true});
  assert.equal(a.captions, 'burned in');
  assert.ok(!a.omitted.some((x) => x.includes('title')));
  assert.ok(a.omitted.some((x) => x.includes('kinetic')));
  const b = planFfmpeg(sample(), {remotion: true, libass: true});
  assert.deepEqual(b.omitted, []);
  assert.equal(b.graphics, 'remotion');
});
