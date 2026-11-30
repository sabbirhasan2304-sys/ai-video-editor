// Fast export: renders lecture-style projects with one ffmpeg pass instead of
// screenshotting every frame in Chrome. Cuts, reframe, grade, LUT, zooms, dips,
// simple effects, captions (ASS/libass with Bengali shaping), logo, progress bar
// and the audio mix are done natively; only graphics (titles, kinetic text, shapes,
// B-roll, Lottie…) are rendered by Remotion – just for the seconds where they appear –
// as transparent ProRes 4444 clips and composited on top.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawn, spawnSync} from 'node:child_process';

// ffmpeg >= 7 reads an option's value from a file with "-/option file"; -filter_complex_script was removed in 7.x/8.
let ffMajor: number | null = null;
let ffFilters: string | null = null;
/** Some ffmpeg builds (e.g. current Homebrew) ship without libass/freetype: check before using ass/drawtext. */
export function ffmpegHasFilter(name: string): boolean {
  if (ffFilters === null) ffFilters = spawnSync(FFMPEG, ['-hide_banner', '-filters'], {encoding: 'utf8'}).stdout ?? '';
  return new RegExp(`\\s${name}\\s`).test(ffFilters);
}
function filterScriptArgs(file: string): string[] {
  if (ffMajor === null) {
    const m = /ffmpeg version n?(\d+)/.exec(spawnSync(FFMPEG, ['-version'], {encoding: 'utf8'}).stdout ?? '');
    ffMajor = m ? Number(m[1]) : 7;
  }
  return ffMajor >= 7 ? ['-/filter_complex', file] : ['-filter_complex_script', file];
}
import {openBrowser, renderMedia, selectComposition} from '@remotion/renderer';
import type {CaptionStyle, Project} from '../shared/types';
import {capSrcToTl, layoutSegments, mergeGrade, placedCaptions, placedZooms, projectDuration, speedOf} from '../shared/timeline';
import {FFMPEG} from './media';
import {getBundle} from './render';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FAST_FX = new Set(['bw', 'sepia', 'blur', 'grain', 'letterbox', 'punch']);
const NATIVE_OVERLAYS = new Set(['progress']);

/** Why this project cannot use the fast path (empty = it can). */
export function fastRenderBlockers(p: Project): string[] {
  const r: string[] = [];
  const segs = layoutSegments(p);
  if (!segs.length) r.push('empty timeline');
  const ids = new Set(segs.map((s) => s.assetId));
  if (ids.size > 1) r.push('more than one source clip on the main track');
  const a = p.assets.find((x) => x.id === segs[0]?.assetId);
  if (a && a.kind !== 'video') r.push('main track is not a video');
  for (let i = 1; i < segs.length; i++) if (segs[i].in < segs[i - 1].out - 1e-3) r.push('clips are reordered or overlap');
  if (segs.some((s) => speedOf(s) !== 1 || s.ramp?.length)) r.push('speed changes / speed ramps');
  if (segs.some((s) => s.color)) r.push('per-clip colour grades');
  if (segs.some((s) => s.lut && JSON.stringify(s.lut) !== JSON.stringify(p.lut))) r.push('per-clip LUTs');
  if (segs.some((s) => !['none', 'fade', 'dip'].includes(s.transition.type))) r.push('slide/wipe/zoom/whip/flash/leak transitions');
  if (p.captionStyle.enabled && p.captions.length && !ffmpegHasFilter('ass')) r.push('this ffmpeg has no libass (caption burn-in), so captions need the Remotion engine');
  const fx = new Set(segs.flatMap((s) => (s.effects ?? []).map((e) => e.type)).filter((t) => !FAST_FX.has(t)));
  if (fx.size) r.push(`effects: ${[...fx].join(', ')}`);
  return [...new Set(r)];
}

// ---------------------------------------------------------------- helpers
const n = (v: number) => (Math.round(v * 10000) / 10000).toString();
/** ASS colour from #rrggbb / rgba() */
function assColor(c: string, alpha = 0): string {
  let r = 255,
    g = 255,
    b = 255,
    a = alpha;
  const m = c.match(/^#([0-9a-f]{6})$/i);
  if (m) {
    r = parseInt(m[1].slice(0, 2), 16);
    g = parseInt(m[1].slice(2, 4), 16);
    b = parseInt(m[1].slice(4, 6), 16);
  } else {
    const k = c.match(/rgba?\(([^)]+)\)/);
    if (k) {
      const parts = k[1].split(',').map((x) => parseFloat(x));
      [r, g, b] = parts;
      if (parts[3] !== undefined) a = Math.round((1 - parts[3]) * 255);
    }
  }
  const h = (v: number) => Math.round(v).toString(16).padStart(2, '0').toUpperCase();
  return `&H${h(a)}${h(b)}${h(g)}${h(r)}`;
}
const assTime = (t: number) => {
  const cs = Math.max(0, Math.round(t * 100));
  const h = Math.floor(cs / 360000);
  const m = Math.floor((cs % 360000) / 6000);
  const s = Math.floor((cs % 6000) / 100);
  return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(cs % 100).padStart(2, '0')}`;
};
const esc = (t: string) => t.replace(/\\/g, '\\\\').replace(/{/g, '(').replace(/}/g, ')').replace(/\n/g, '\\N');

const TTF_FAMILIES = ['Hind Siliguri', 'Anek Bangla', 'Baloo Da 2', 'Noto Sans Bengali', 'Anton', 'Bebas Neue'];

/** Captions → ASS. Word-timed presets become one event per word interval with the current word coloured. */
export function buildAss(p: Project): string {
  const st: CaptionStyle = p.captionStyle;
  const u = Math.min(p.width, p.height) / 1080;
  const preset = st.preset ?? 'classic';
  const font = TTF_FAMILIES.includes(st.font) ? st.font : 'Hind Siliguri';
  const bold = (st.weight ?? 800) >= 600 ? -1 : 0;
  let size = st.size * u * 1.55; // ASS font size ≈ 1.55 × CSS px for these fonts
  if (preset === 'kinetic') size *= 1.8;
  if (preset === 'minimal') size *= 0.75;
  const box = !!st.background && (preset === 'classic' || preset === 'karaoke');
  const outline = box ? 10 * u : preset === 'outline' ? Math.max(6, st.stroke) * u : st.stroke ? st.stroke * u : 2.5 * u;
  const primary = preset === 'lime' ? '#e8ff6a' : st.color;
  const outlineCol = box ? assColor(st.background) : '&H00000000';
  const margin = Math.round(((1 - st.maxWidth) / 2) * p.width);
  const header = [
    '[Script Info]',
    'ScriptType: v4.00+',
    `PlayResX: ${p.width}`,
    `PlayResY: ${p.height}`,
    'WrapStyle: 0',
    'ScaledBorderAndShadow: yes',
    '',
    '[V4+ Styles]',
    'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding',
    `Style: Cap,${font},${n(size)},${assColor(primary)},${assColor(st.highlight)},${outlineCol},${box ? outlineCol : '&H96000000'},${bold},0,0,0,100,100,0,0,${box ? 3 : 1},${n(outline)},${box ? 0 : n(2 * u)},5,${margin},${margin},0,1`,
    '',
    '[Events]',
    'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text',
  ];
  const x = Math.round(p.width / 2);
  const y = Math.round(st.y * p.height);
  const anim = st.animation === 'pop' ? '\\fscx85\\fscy85\\t(0,140,\\fscx100\\fscy100)' : st.animation === 'fade' ? '\\fad(150,0)' : '';
  const hl = assColor(preset === 'box' ? '#000000' : st.highlight);
  const lines: string[] = [];
  const up = (s: string) => (st.uppercase || preset === 'outline' ? s.toUpperCase() : s);
  for (const c of placedCaptions(p)) {
    const ws = (c.words?.length ? c.words : spread(c.text, c.srcStart, c.srcEnd)).map((w) => ({w: up(w.w), a: Math.max(c.start, capSrcToTl(c, w.t0)), b: Math.min(c.end, capSrcToTl(c, w.t1))}));
    const head = `{\\an5\\pos(${x},${y})${anim}}`;
    if (preset === 'minimal') {
      lines.push(`Dialogue: 0,${assTime(c.start)},${assTime(c.end)},Cap,,0,0,0,,${head}${esc(up(c.text))}`);
      continue;
    }
    // one event per word interval (first word event starts at the caption start)
    for (let i = 0; i < ws.length; i++) {
      const a = i === 0 ? c.start : ws[i].a;
      const b = i === ws.length - 1 ? c.end : ws[i + 1].a;
      if (b <= a) continue;
      let text: string;
      if (preset === 'kinetic') text = `{\\an5\\pos(${x},${y})\\fscx60\\fscy60\\t(0,120,\\fscx100\\fscy100)${i % 3 === 1 ? `\\c${hl}` : ''}}${esc(ws[i].w)}`;
      else if (preset === 'stagger') text = head.replace(anim, '') + ws.slice(0, i + 1).map((w, k) => (k === i ? `{\\c${hl}}${esc(w.w)}{\\c${assColor(primary)}}` : esc(w.w))).join(' ');
      else if (preset === 'karaoke') text = head + ws.map((w, k) => (k <= i ? `{\\c${hl}}${esc(w.w)}` : `{\\c${assColor(primary)}}${esc(w.w)}`)).join(' ');
      else if (preset === 'box') text = head + ws.map((w, k) => (k === i ? `{\\3c${assColor(st.highlight)}\\bord${n(8 * u)}\\c${hl}}${esc(w.w)}{\\3c&H00000000\\bord${n(outline)}\\c${assColor(primary)}}` : esc(w.w))).join(' ');
      else if (preset === 'neon') text = `{\\an5\\pos(${x},${y})\\3c${assColor(st.highlight)}\\bord${n(4 * u)}\\blur${n(6 * u)}}` + ws.map((w, k) => (k === i ? `{\\c&H00FFFFFF&}${esc(w.w)}{\\c${assColor(primary)}}` : esc(w.w))).join(' ');
      else text = head + ws.map((w, k) => (k === i ? `{\\c${hl}}${esc(w.w)}{\\c${assColor(primary)}}` : esc(w.w))).join(' ');
      // the pop/fade animation only on the first word of a line
      if (i > 0) text = text.replace(anim, '');
      lines.push(`Dialogue: 0,${assTime(a)},${assTime(b)},Cap,,0,0,0,,${text}`);
    }
  }
  return [...header, ...lines].join('\n') + '\n';
}
function spread(text: string, s: number, e: number) {
  const parts = text.split(/\s+/).filter(Boolean);
  const d = (e - s) / Math.max(1, parts.length);
  return parts.map((w, i) => ({w, t0: s + i * d, t1: s + (i + 1) * d}));
}

/** Piecewise value by timeline intervals as an ffmpeg expression. */
function piecewise(items: {a: number; b: number; v: string}[], otherwise: string): string {
  if (!items.length) return otherwise;
  let e = otherwise;
  for (const it of [...items].reverse()) e = `if(between(t,${n(it.a)},${n(it.b)}),${it.v},${e})`;
  return e;
}
const easeInOut = (x: string) => `if(lt(${x},0.5),4*pow(${x},3),1-pow(-2*${x}+2,3)/2)`;

/** Build the ffmpeg filter graph + inputs. */
export function buildGraph(p: Project, files: {assFile?: string; fontsDir: string; lutDir: string; overlays: {file: string; start: number; end: number}[]; logo?: string}) {
  const segs = layoutSegments(p);
  const asset = p.assets.find((a) => a.id === segs[0].assetId)!;
  const W = p.width;
  const H = p.height;
  const D = projectDuration(p);
  const inputs: string[][] = [];
  const add = (...args: string[]) => (inputs.push(args), inputs.length - 1);
  const vIn = add('-i', asset.path);
  const aIn = asset.hasAudio ? (asset.cleanAudio ? add('-i', asset.cleanAudio) : vIn) : -1;

  const keep = segs.map((s) => `between(t,${n(s.in)},${n(s.out - 1e-4)})`).join('+');
  const v: string[] = [];
  v.push(`[${vIn}:v]select='${keep}',setpts=N/FRAME_RATE/TB,fps=${p.fps}`);
  // cover + focus (reframe)
  const fx = piecewise(segs.map((s) => ({a: s.start, b: s.end, v: n(s.focusX)})), '0.5');
  const fy = piecewise(segs.map((s) => ({a: s.start, b: s.end, v: n(s.focusY)})), '0.5');
  // zoom (and punch-in): zoompan crops a region of the full-resolution source and scales it to the
  // output size per frame – sharp zooms from 4K. Same maths as the composition (scale around a point).
  const zooms = placedZooms(p);
  const zs: string[] = [];
  const zx: {a: number; b: number; v: string}[] = [];
  const zy: {a: number; b: number; v: string}[] = [];
  for (const z of zooms) {
    const r = Math.max(0.001, Math.min(z.ease, (z.end - z.start) / 2));
    const kin = easeInOut(`clip((it-${n(z.start)})/${n(r)},0,1)`);
    const kout = easeInOut(`clip((${n(z.end)}-it)/${n(r)},0,1)`);
    zs.push(`between(it,${n(z.start)},${n(z.end)})*${n(z.scale - 1)}*min(${kin},${kout})`);
    zx.push({a: z.start, b: z.end, v: n(z.x)});
    zy.push({a: z.start, b: z.end, v: n(z.y)});
  }
  for (const s of segs) for (const e of s.effects ?? []) if (e.type === 'punch') zs.push(`between(it,${n(s.start)},${n(s.end)})*${n(0.25 * e.amount)}`);
  if (zs.length) {
    const X = piecewise(zx, '0.5').replace(/between\(t,/g, 'between(it,');
    const Y = piecewise(zy, '0.5').replace(/between\(t,/g, 'between(it,');
    // 1) crop the source to the output aspect around the focus point (no scaling yet)
    v.push(`crop=w='min(iw,ih*${W}/${H})':h='min(ih,iw*${H}/${W})':x='(iw-ow)*(${fx})':y='(ih-oh)*(${fy})'`);
    // 2) zoompan: region iw/zoom × ih/zoom anchored so the zoom point stays fixed, scaled to W×H
    v.push(`zoompan=z='1+${zs.join('+')}':x='(${X})*(iw-iw/zoom)':y='(${Y})*(ih-ih/zoom)':d=1:s=${W}x${H}:fps=${p.fps}`);
  } else {
    v.push(`scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H}:x='(iw-ow)*(${fx})':y='(ih-oh)*(${fy})'`);
  }
  v.push('format=gbrp');
  // LUT (+ intensity) – applied first, like the canvas in the composition
  if (p.lut && p.lut.intensity > 0) {
    const lut = path.join(files.lutDir, `${p.lut.id}.cube`).replace(/\\/g, '/').replace(/:/g, '\\:');
    if (p.lut.intensity >= 0.999) v.push(`lut3d=file='${lut}':interp=tetrahedral`);
    else v.push(`split[lo][li];[li]lut3d=file='${lut}':interp=tetrahedral[lt];[lo][lt]blend=all_mode=normal:all_opacity=${n(p.lut.intensity)}`);
  }
  // grade – same maths as the SVG filter in the composition
  const g = mergeGrade(p.color, undefined);
  const ex = Math.pow(2, g.exposure);
  const c = g.contrast;
  if (Math.abs(ex * c - 1) > 1e-3 || Math.abs(c - 1) > 1e-3) {
    const f = `clip((val/255*${n(ex * c)}+${n(0.5 - 0.5 * c)})*255,0,255)`;
    v.push(`lutrgb=r='${f}':g='${f}':b='${f}'`);
  }
  {
    const s = g.saturation;
    const t = g.temperature * 0.12;
    const ti = g.tint * 0.08;
    const kr = 1 + t + ti / 2;
    const kg = 1 - ti;
    const kb = 1 - t + ti / 2;
    if (Math.abs(s - 1) > 1e-3 || Math.abs(t) > 1e-4 || Math.abs(ti) > 1e-4) {
      const m = [
        [0.213 + 0.787 * s, 0.715 - 0.715 * s, 0.072 - 0.072 * s],
        [0.213 - 0.213 * s, 0.715 + 0.285 * s, 0.072 - 0.072 * s],
        [0.213 - 0.213 * s, 0.715 - 0.715 * s, 0.072 + 0.928 * s],
      ];
      const k = [kr, kg, kb];
      const ch = ['r', 'g', 'b'];
      v.push('colorchannelmixer=' + ch.flatMap((o, i) => ch.map((src, j) => `${o}${src}=${n(m[i][j] * k[i])}`)).join(':'));
    }
  }
  const lgg = (['r', 'g', 'b'] as const).map((k) => `clip(255*(${n(g.gain[k])}*pow(val/255,${n(1 / Math.max(0.1, g.gamma[k]))})+${n(g.lift[k])}),0,255)`);
  if (['r', 'g', 'b'].some((k) => g.gain[k as 'r'] !== 1 || g.gamma[k as 'r'] !== 1 || g.lift[k as 'r'] !== 0)) v.push(`lutrgb=r='${lgg[0]}':g='${lgg[1]}':b='${lgg[2]}'`);
  // simple per-clip effects with timeline enable
  for (const s of segs) {
    const en = `enable='between(t,${n(s.start)},${n(s.end)})'`;
    for (const e of s.effects ?? []) {
      if (e.type === 'bw') v.push(`hue=s=${n(1 - e.amount)}:${en}`);
      if (e.type === 'sepia') v.push(`colorchannelmixer=rr=${n(1 - 0.607 * e.amount)}:rg=${n(0.769 * e.amount)}:rb=${n(0.189 * e.amount)}:gr=${n(0.349 * e.amount)}:gg=${n(1 - 0.314 * e.amount)}:gb=${n(0.168 * e.amount)}:br=${n(0.272 * e.amount)}:bg=${n(0.534 * e.amount)}:bb=${n(1 - 0.869 * e.amount)}:${en}`);
      if (e.type === 'blur') v.push(`gblur=sigma=${n(e.amount * 30 * (W / 1920))}:${en}`);
      if (e.type === 'grain') v.push(`noise=alls=${Math.round(8 + 30 * e.amount)}:allf=t:${en}`);
    }
  }
  // dip transitions (fade/dip) – brightness ramp from black at the start of the clip
  const dips = segs.filter((s) => s.transition.type !== 'none' && s.transition.duration > 0);
  if (dips.length) {
    const k = dips.map((s) => `between(t,${n(s.start)},${n(s.start + s.transition.duration)})*(1-(t-${n(s.start)})/${n(s.transition.duration)})`).join('+');
    v.push(`format=yuv444p,eq=brightness='-(${k})':eval=frame`);
  }
  for (const s of segs) for (const e of s.effects ?? []) if (e.type === 'letterbox') {
    const bh = Math.round(H * 0.12 * e.amount);
    v.push(`drawbox=x=0:y=0:w=iw:h=${bh}:color=black:t=fill:enable='between(t,${n(s.start)},${n(s.end)})',drawbox=x=0:y=ih-${bh}:w=iw:h=${bh}:color=black:t=fill:enable='between(t,${n(s.start)},${n(s.end)})'`);
  }
  if (g.vignette > 0) v.push(`vignette=angle=${n(0.25 + g.vignette * 0.55)}`);
  let label = 'base';
  const graph: string[] = [`${v.join(',')}[${label}]`];

  // graphics rendered by Remotion (transparent), only where they appear
  for (const o of files.overlays) {
    const i = add('-itsoffset', n(o.start), '-i', o.file);
    const next = `ov${i}`;
    graph.push(`[${label}][${i}:v]overlay=eof_action=pass:enable='between(t,${n(o.start)},${n(o.end)})'[${next}]`);
    label = next;
  }
  // progress bars
  for (const o of p.overlays.filter((x) => x.type === 'progress')) {
    const u = Math.min(W, H) / 1080;
    const bh = Math.max(2, Math.round((o.size ?? 10) * u));
    const top = (o.y ?? 1) < 0.5;
    const col = (o.color ?? p.brand.secondary).replace('#', '0x');
    const i = add('-f', 'lavfi', '-i', `color=c=${col}:s=${W}x${bh}:r=${p.fps}:d=${n(D)}`);
    const yb = top ? 0 : H - bh;
    const nl = `pb${i}`;
    graph.push(`[${label}]drawbox=x=0:y=${yb}:w=iw:h=${bh}:color=white@0.18:t=fill:enable='between(t,${n(o.start)},${n(o.end)})'[pbg${i}];[pbg${i}][${i}:v]overlay=x='-w+w*clip((t-${n(o.start)})/${n(o.end - o.start)},0,1)':y=${yb}:enable='between(t,${n(o.start)},${n(o.end)})':shortest=1[${nl}]`);
    label = nl;
  }
  // captions
  if (files.assFile && p.captionStyle.enabled && p.captions.length) {
    const f = files.assFile.replace(/\\/g, '/').replace(/:/g, '\\:').replace(/'/g, "\\'");
    const fd = files.fontsDir.replace(/\\/g, '/').replace(/:/g, '\\:');
    graph.push(`[${label}]ass='${f}':fontsdir='${fd}':shaping=complex[cap]`);
    label = 'cap';
  }
  // logo
  if (files.logo && p.brand.logoCorner !== 'none') {
    const u = Math.min(W, H) / 1080;
    const m = Math.round(40 * u);
    const lh = Math.round(90 * u);
    const i = add('-loop', '1', '-i', files.logo);
    const c = p.brand.logoCorner;
    const x = c.includes('l') ? `${m}` : `W-w-${m}`;
    const y = c.includes('t') ? `${m}` : `H-h-${m}`;
    graph.push(`[${i}:v]scale=-2:${lh},format=rgba,colorchannelmixer=aa=0.9[logo];[${label}][logo]overlay=x=${x}:y=${y}:shortest=1[lg]`);
    label = 'lg';
  }
  graph.push(`[${label}]format=yuv420p[vout]`);

  // ---- audio
  const amix: string[] = [];
  if (aIn >= 0) {
    const vol = segs.some((s) => s.volume !== 1) ? `,volume='${piecewise(segs.map((s) => ({a: s.start, b: s.end, v: n(s.volume)})), '1')}':eval=frame` : '';
    graph.push(`[${aIn}:a]aselect='${keep}',asetpts=N/SR/TB,aresample=48000${vol}[voice]`);
  }
  const ducked: string[] = [];
  const plain: string[] = [];
  for (const cl of p.audio) {
    const a = p.assets.find((x) => x.id === cl.assetId);
    if (!a) continue;
    const i = add('-i', a.path);
    const len = cl.out - cl.in;
    const fades = `${cl.fadeIn > 0 ? `,afade=t=in:st=0:d=${n(cl.fadeIn)}` : ''}${cl.fadeOut > 0 ? `,afade=t=out:st=${n(Math.max(0, len - cl.fadeOut))}:d=${n(cl.fadeOut)}` : ''}`;
    const ms = Math.round(cl.start * 1000);
    graph.push(`[${i}:a]atrim=${n(cl.in)}:${n(cl.out)},asetpts=PTS-STARTPTS,aresample=48000,aformat=channel_layouts=stereo,volume=${n(cl.volume)}${fades},adelay=${ms}|${ms}[m${i}]`);
    (cl.duck && aIn >= 0 ? ducked : plain).push(`[m${i}]`);
  }
  let voiceLabel = aIn >= 0 ? '[voice]' : '';
  if (ducked.length) {
    graph.push(`${voiceLabel}asplit=2[vmain][vsc]`);
    graph.push(`${ducked.join('')}amix=inputs=${ducked.length}:normalize=0[mus]`);
    graph.push(`[mus][vsc]sidechaincompress=threshold=0.03:ratio=8:attack=20:release=400:makeup=1[musd]`);
    voiceLabel = '[vmain]';
    plain.push('[musd]');
  }
  const all = [voiceLabel, ...plain].filter(Boolean);
  if (all.length) amix.push(`${all.join('')}amix=inputs=${all.length}:normalize=0:duration=longest,atrim=0:${n(D)},loudnorm=I=-14:TP=-1.5:LRA=11[aout]`);
  graph.push(...amix);
  return {inputs: inputs.flat(), graph: graph.join(';'), hasAudio: all.length > 0, duration: D};
}

/** Render only the graphics, on transparent ProRes 4444, for each interval where graphics exist. */
async function renderOverlayClips(p: Project, mediaBase: string, dir: string, onProgress: (k: number) => void) {
  const items = p.overlays.filter((o) => !NATIVE_OVERLAYS.has(o.type)).map((o) => ({a: o.start, b: o.end})).sort((x, y) => x.a - y.a);
  const groups: {a: number; b: number}[] = [];
  for (const it of items) {
    const last = groups[groups.length - 1];
    if (last && it.a <= last.b + 0.5) last.b = Math.max(last.b, it.b);
    else groups.push({...it});
  }
  if (!groups.length) return [];
  const serveUrl = await getBundle();
  const inputProps = {project: p, mediaBase, layer: 'overlays'};
  const gl = (process.env.RENDER_GL ?? (process.platform === 'linux' ? 'swangle' : 'angle')) as 'angle' | 'swangle';
  // one browser for all graphics clips
  const browser = await openBrowser('chrome', {browserExecutable: process.env.REMOTION_BROWSER || null, chromiumOptions: {gl}});
  const composition = await selectComposition({serveUrl, id: 'Studio', inputProps, puppeteerInstance: browser});
  const out: {file: string; start: number; end: number}[] = [];
  try {
  for (let i = 0; i < groups.length; i++) {
    const g = groups[i];
    const fa = Math.max(0, Math.floor(g.a * p.fps));
    const fb = Math.min(composition.durationInFrames - 1, Math.ceil(g.b * p.fps));
    const file = path.join(dir, `ov${i}.mov`);
    await renderMedia({
      serveUrl,
      composition,
      inputProps,
      codec: 'prores',
      proResProfile: '4444',
      imageFormat: 'png',
      pixelFormat: 'yuva444p10le',
      muted: true,
      frameRange: [fa, fb],
      outputLocation: file,
      puppeteerInstance: browser,
      onProgress: ({progress}) => onProgress((i + progress) / groups.length),
    });
    out.push({file, start: fa / p.fps, end: (fb + 1) / p.fps});
  }
  } finally {
    await browser.close({silent: true});
  }
  return out;
}

export async function fastExport(p: Project, opts: {output: string; mediaBase: string; dataDir: string; lutDir: string}, onProgress: (k: number, stage: string) => void) {
  const blockers = fastRenderBlockers(p);
  if (blockers.length) throw new Error(`fast export not possible: ${blockers.join('; ')}`);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'fast-'));
  try {
    onProgress(0.01, 'graphics');
    const t0 = Date.now();
    const overlays = await renderOverlayClips(p, opts.mediaBase, tmp, (k) => onProgress(0.01 + k * 0.29, 'graphics'));
    const t1 = Date.now();
    const fontsDir = ensureFonts(opts.dataDir);
    let assFile: string | undefined;
    if (p.captions.length && p.captionStyle.enabled) {
      assFile = path.join(tmp, 'captions.ass');
      fs.writeFileSync(assFile, buildAss(p));
    }
    const logo = p.brand.logoAssetId ? p.assets.find((a) => a.id === p.brand.logoAssetId)?.path : undefined;
    const {inputs, graph, hasAudio, duration} = buildGraph(p, {assFile, fontsDir, lutDir: opts.lutDir, overlays, logo});
    const scriptFile = path.join(tmp, 'graph.txt');
    fs.writeFileSync(scriptFile, graph);
    const enc = process.env.FAST_ENCODER ?? (process.platform === 'darwin' ? 'h264_videotoolbox' : 'libx264');
    const vcodec = enc === 'libx264' ? ['-c:v', 'libx264', '-preset', process.env.X264_PRESET ?? 'fast', '-crf', '18'] : ['-c:v', enc, '-b:v', p.width >= 3000 ? '40M' : '12M'];
    fs.mkdirSync(path.dirname(opts.output), {recursive: true});
    const args = ['-y', '-v', 'error', '-progress', 'pipe:1', ...inputs, ...filterScriptArgs(scriptFile), '-map', '[vout]', ...(hasAudio ? ['-map', '[aout]', '-c:a', 'aac', '-b:a', '192k'] : []), ...vcodec, '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '-t', n(duration), opts.output];
    fs.writeFileSync(path.join(tmp, 'args.json'), JSON.stringify(args)); // for debugging with KEEP_FAST_TMP=1
    await new Promise<void>((resolve, reject) => {
      const pr = spawn(FFMPEG, args);
      let err = '';
      pr.stdout.on('data', (d: Buffer) => {
        const m = d.toString().match(/out_time_us=(\d+)/g);
        if (m) onProgress(0.3 + 0.7 * Math.min(1, Number(m[m.length - 1].split('=')[1]) / 1e6 / duration), 'encoding');
      });
      pr.stderr.on('data', (d) => (err += d));
      pr.on('error', reject);
      pr.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg ${code}: ${err.split('\n').filter((l) => l.trim() && l.length < 400).slice(-8).join(' | ') || err.slice(-1500)}`))));
    });
    console.log(`fast export ${path.basename(opts.output)}: graphics ${((t1 - t0) / 1000).toFixed(1)}s, ffmpeg ${((Date.now() - t1) / 1000).toFixed(1)}s for ${duration.toFixed(1)}s of video`);
    onProgress(1, 'done');
    return opts.output;
  } finally {
    if (!process.env.KEEP_FAST_TMP) fs.rmSync(tmp, {recursive: true, force: true});
  }
}

/** Copy the bundled TTF fonts into one folder for libass. */
export function ensureFonts(dataDir: string) {
  const dir = path.join(dataDir, 'fonts');
  fs.mkdirSync(dir, {recursive: true});
  const base = path.join(root, 'node_modules', '@expo-google-fonts');
  if (fs.existsSync(base)) {
    for (const fam of fs.readdirSync(base)) {
      const famDir = path.join(base, fam);
      if (!fs.statSync(famDir).isDirectory()) continue;
      for (const w of fs.readdirSync(famDir)) {
        const wd = path.join(famDir, w);
        if (!fs.statSync(wd).isDirectory()) continue;
        for (const f of fs.readdirSync(wd)) if (f.endsWith('.ttf') && !fs.existsSync(path.join(dir, f))) fs.copyFileSync(path.join(wd, f), path.join(dir, f));
      }
    }
  }
  return dir;
}
