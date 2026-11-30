// The ffmpeg renderer: the default export engine and the source of rendered frames for agents.
// It needs nothing but ffmpeg.
//
// One ffmpeg run renders any timeline window:
//   main track   - pieces of footage (any number of clips, any order, constant speed, speed ramps in short steps,
//                  per-clip grade and LUT) are cut from their sources and joined with the concat filter;
//   timeline     - zooms / punch-in / Ken Burns (zoompan from a supersampled frame), dips and flashes, effects,
//                  vignette, picture-in-picture images and videos, B-roll, progress bars, logo;
//   text         - captions and text titles through libass, when this ffmpeg has it; otherwise the captions go into
//                  the file as a subtitle track and the titles are listed as left out;
//   motion graphics (kinetic text, shapes, Lottie, cards...) are drawn only by the optional Remotion renderer. When it
//                  is installed they are rendered by Remotion just for the seconds they are on screen and laid over
//                  the picture; when it is not, they are left out and listed in the plan.
//   audio        - voice (or the enhanced voice), music and sound effects with fades, ducking and loudness.
//
// planFfmpeg() says in advance exactly what the result will leave out or approximate, so the UI, the MCP tools and
// the export job can tell the user.
import fs from 'node:fs';
import path from 'node:path';
import {spawn, spawnSync} from 'node:child_process';
import type {Asset, CaptionStyle, Overlay, Project} from '../shared/types';
import {capSrcToTl, layoutSegments, mergeGrade, placedCaptions, placedZooms, projectDuration, segLocalToSrc, speedOf, type PlacedSegment} from '../shared/timeline';
import {FFMPEG, hasFilter} from './media';
import {config, ROOT as root} from './config.mjs';

// ---------------------------------------------------------------- what the renderer can do
/** Graphics that only the Remotion renderer can draw. */
export const MOTION_GRAPHICS = new Set<Overlay['type']>(['kinetic', 'shape', 'counter', 'lottie', 'subscribe', 'stat', 'comment', 'post', 'icons', 'network', 'growth']);
/** Graphics the ffmpeg renderer draws with libass. */
export const TEXT_GRAPHICS = new Set<Overlay['type']>(['title', 'lowerThird', 'text']);
/** Caption presets libass draws faithfully; the others are drawn as the classic word highlight. */
const ASS_CAPTION_PRESETS = new Set(['classic', 'karaoke', 'lime', 'stagger', 'minimal', 'box', 'outline', 'kinetic', 'neon']);
const EXACT_TRANSITIONS = new Set(['none', 'dip', 'flash']);

export interface FfCaps {
  /** optional Remotion renderer installed and on: motion graphics are rendered by it and laid over the picture */
  remotion: boolean;
  /** this ffmpeg has libass: captions and text titles are burned in */
  libass: boolean;
}

export interface FfPlan {
  /** things the result will not contain */
  omitted: string[];
  /** things the result will contain in a simpler form */
  approximated: string[];
  /** how captions come out */
  captions: 'burned in' | 'subtitle track' | 'none';
  /** who draws the graphics */
  graphics: 'remotion' | 'ffmpeg';
}

const plural = (k: number, one: string, many = `${one}s`) => `${k} ${k === 1 ? one : many}`;

/** What the ffmpeg renderer will leave out or approximate for this project. Pure, fast. */
export function planFfmpeg(p: Project, caps: FfCaps): FfPlan {
  const omitted: string[] = [];
  const approximated: string[] = [];
  const segs = layoutSegments(p);
  const motion = p.overlays.filter((o) => MOTION_GRAPHICS.has(o.type));
  const texts = p.overlays.filter((o) => TEXT_GRAPHICS.has(o.type));
  const graphics = caps.remotion ? 'remotion' : 'ffmpeg';
  if (!caps.remotion) {
    if (motion.length) omitted.push(`${plural(motion.length, 'motion graphic')} (${[...new Set(motion.map((o) => o.type))].join(', ')}): they need the optional Remotion renderer`);
    if (texts.length && !caps.libass) omitted.push(`${plural(texts.length, 'text title')} (${[...new Set(texts.map((o) => o.type))].join(', ')}): this ffmpeg has no libass`);
    if (texts.some((o) => o.animation === 'typewriter' || o.animation === 'words')) approximated.push('typewriter / word-by-word text animations are shown as a fade');
    if (p.overlays.some((o) => o.type === 'image')) approximated.push('picture-in-picture frames (rounded corners, border, shadow) are not drawn');
  }
  let captions: FfPlan['captions'] = 'none';
  if (p.captionStyle.enabled && p.captions.length) {
    captions = caps.libass ? 'burned in' : 'subtitle track';
    if (!caps.libass) approximated.push('captions are added as a subtitle track and an .srt file, not burned into the picture (this ffmpeg has no libass)');
    else if (!ASS_CAPTION_PRESETS.has(p.captionStyle.preset ?? 'classic')) approximated.push(`caption style "${p.captionStyle.preset}" is drawn as the classic word highlight`);
  }
  const tr = [...new Set(segs.filter((s, i) => s.transition.duration > 0 && !EXACT_TRANSITIONS.has(s.transition.type) && !(i === 0 && s.transition.type === 'fade')).map((s) => s.transition.type))];
  if (tr.length) approximated.push(`${tr.join(', ')} transition${tr.length > 1 ? 's' : ''} → fade from black`);
  const fx = new Set(segs.flatMap((s) => (s.effects ?? []).map((e) => e.type)));
  if (fx.has('shake')) omitted.push('camera shake effect');
  if (fx.has('vhs')) approximated.push('VHS effect → grain + RGB split');
  if (segs.some((s) => s.ramp?.length)) approximated.push('speed ramps play in short constant-speed steps; sound is muted where the speed is not ~1×');
  return {omitted, approximated, captions, graphics};
}

// ---------------------------------------------------------------- small helpers
const n = (v: number) => (Math.round(v * 10000) / 10000).toString();
const even = (v: number) => Math.max(2, Math.round(v / 2) * 2);
/** path inside a filter-graph option value */
const fpath = (f: string) => f.replace(/\\/g, '/').replace(/:/g, '\\:').replace(/'/g, "\\'");
const hex = (c: string | undefined, fallback: string) => (/^#[0-9a-f]{6}$/i.test(c ?? '') ? c! : fallback).replace('#', '0x');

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

/** Families shipped as TTF (devDependency @expo-google-fonts) that libass can use. */
const TTF_FAMILIES = ['Hind Siliguri', 'Anek Bangla', 'Baloo Da 2', 'Noto Sans Bengali', 'Anton', 'Bebas Neue'];
const assFont = (f?: string) => (f && TTF_FAMILIES.includes(f) ? f : 'Hind Siliguri');

function spread(text: string, s: number, e: number) {
  const parts = text.split(/\s+/).filter(Boolean);
  const d = (e - s) / Math.max(1, parts.length);
  return parts.map((w, i) => ({w, t0: s + i * d, t1: s + (i + 1) * d}));
}

/**
 * Captions and text titles as an ASS subtitle script for libass. Times are relative to `offset` (the window start).
 * Word-timed caption presets become one event per word interval with the current word coloured.
 */
export function buildAss(p: Project, opts: {offset?: number; captions?: boolean; texts?: Overlay[]} = {}): string {
  const A = opts.offset ?? 0;
  const st: CaptionStyle = p.captionStyle;
  const u = Math.min(p.width, p.height) / 1080;
  const preset = st.preset ?? 'classic';
  const font = assFont(st.font);
  const bold = (st.weight ?? 800) >= 600 ? -1 : 0;
  let size = st.size * u * 1.55; // ASS font size ≈ 1.55 × CSS px for these fonts
  if (preset === 'kinetic') size *= 1.8;
  if (preset === 'minimal') size *= 0.75;
  const box = !!st.background && (preset === 'classic' || preset === 'karaoke');
  const outline = box ? 10 * u : preset === 'outline' ? Math.max(6, st.stroke) * u : st.stroke ? st.stroke * u : 2.5 * u;
  const primary = preset === 'lime' ? '#e8ff6a' : st.color;
  const outlineCol = box ? assColor(st.background) : '&H00000000';
  const margin = Math.round(((1 - st.maxWidth) / 2) * p.width);
  const b = p.brand;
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
    `Style: Txt,${assFont(b.font)},${n(72 * u * 1.55)},${assColor(b.text)},${assColor(b.secondary)},&H64000000,&H96000000,-1,0,0,0,100,100,0,0,1,${n(1.5 * u)},${n(4 * u)},5,0,0,0,1`,
    `Style: LT1,${assFont(b.font)},${n(46 * u * 1.55)},${assColor(b.text)},${assColor(b.secondary)},${assColor(b.primary)},${assColor(b.primary)},-1,0,0,0,100,100,0,0,3,${n(14 * u)},0,1,0,0,0,1`,
    `Style: LT2,${assFont(b.font)},${n(30 * u * 1.55)},&H00FFFFFF,&H00FFFFFF,&H40000000,&H40000000,0,0,0,0,100,100,0,0,3,${n(9 * u)},0,7,0,0,0,1`,
    '',
    '[Events]',
    'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text',
  ];
  const lines: string[] = [];
  const ev = (layer: number, a: number, e: number, style: string, text: string) => {
    if (e - A <= 0) return;
    lines.push(`Dialogue: ${layer},${assTime(a - A)},${assTime(e - A)},${style},,0,0,0,,${text}`);
  };

  // ---- text titles
  for (const o of opts.texts ?? []) {
    const fade = o.animation === 'none' ? '' : o.animation === 'pop' ? '\\fscx60\\fscy60\\t(0,250,\\fscx100\\fscy100)\\fad(120,300)' : '\\fad(300,300)';
    const txt = esc(o.text ?? '');
    const fn = o.font ? `\\fn${assFont(o.font)}` : '';
    if (o.type === 'title') {
      const y = Math.round(p.height / 2 - (o.subtitle ? 40 * u : 0));
      ev(2, o.start, o.end, 'Txt', `{\\an5\\pos(${Math.round(p.width / 2)},${y})\\fs${n((o.size ?? 96) * u * 1.55)}\\bord0\\shad0${fn}${fade}}${txt}`);
      if (o.subtitle) ev(2, o.start, o.end, 'Txt', `{\\an5\\pos(${Math.round(p.width / 2)},${Math.round(y + ((o.size ?? 96) * 0.7 + 44) * u)})\\fs${n(44 * u * 1.55)}\\c${assColor(b.secondary)}\\bord0\\shad0${fade}}${esc(o.subtitle)}`);
    } else if (o.type === 'lowerThird') {
      const portrait = p.height > p.width;
      const x = Math.round(98 * u);
      const y = Math.round(portrait ? p.height * 0.1 + 60 * u : p.height - 150 * u - (o.subtitle ? 50 * u : 0));
      ev(2, o.start, o.end, 'LT1', `{\\an1\\pos(${x},${y})\\fs${n((o.size ?? 46) * u * 1.55)}${fn}${fade}}${txt}`);
      if (o.subtitle) ev(2, o.start, o.end, 'LT2', `{\\an7\\pos(${x},${Math.round(y + 16 * u)})${fade}}${esc(o.subtitle)}`);
    } else {
      const col = o.color ? `\\c${assColor(o.color)}` : '';
      ev(2, o.start, o.end, 'Txt', `{\\an5\\pos(${Math.round((o.x ?? 0.5) * p.width)},${Math.round((o.y ?? 0.2) * p.height)})\\fs${n((o.size ?? 72) * u * 1.55)}${o.rotation ? `\\frz${n(-o.rotation)}` : ''}${col}${fn}${fade}}${txt}`);
    }
  }

  // ---- captions
  if (opts.captions !== false && st.enabled) {
    const x = Math.round(p.width / 2);
    const y = Math.round(st.y * p.height);
    const anim = st.animation === 'pop' ? '\\fscx85\\fscy85\\t(0,140,\\fscx100\\fscy100)' : st.animation === 'fade' ? '\\fad(150,0)' : '';
    const hl = assColor(preset === 'box' ? '#000000' : st.highlight);
    const up = (s: string) => (st.uppercase || preset === 'outline' ? s.toUpperCase() : s);
    for (const c of placedCaptions(p)) {
      if (c.end <= A) continue;
      const ws = (c.words?.length ? c.words : spread(c.text, c.srcStart, c.srcEnd)).map((w) => ({w: up(w.w), a: Math.max(c.start, capSrcToTl(c, w.t0)), b: Math.min(c.end, capSrcToTl(c, w.t1))}));
      const head = `{\\an5\\pos(${x},${y})${anim}}`;
      if (preset === 'minimal') {
        ev(0, c.start, c.end, 'Cap', `${head}${esc(up(c.text))}`);
        continue;
      }
      // one event per word interval (first word event starts at the caption start)
      for (let i = 0; i < ws.length; i++) {
        const a = i === 0 ? c.start : ws[i].a;
        const e = i === ws.length - 1 ? c.end : ws[i + 1].a;
        if (e <= a) continue;
        let text: string;
        if (preset === 'kinetic') text = `{\\an5\\pos(${x},${y})\\fscx60\\fscy60\\t(0,120,\\fscx100\\fscy100)${i % 3 === 1 ? `\\c${hl}` : ''}}${esc(ws[i].w)}`;
        else if (preset === 'stagger') text = head.replace(anim, '') + ws.slice(0, i + 1).map((w, k) => (k === i ? `{\\c${hl}}${esc(w.w)}{\\c${assColor(primary)}}` : esc(w.w))).join(' ');
        else if (preset === 'karaoke') text = head + ws.map((w, k) => (k <= i ? `{\\c${hl}}${esc(w.w)}` : `{\\c${assColor(primary)}}${esc(w.w)}`)).join(' ');
        else if (preset === 'box') text = head + ws.map((w, k) => (k === i ? `{\\3c${assColor(st.highlight)}\\bord${n(8 * u)}\\c${hl}}${esc(w.w)}{\\3c&H00000000\\bord${n(outline)}\\c${assColor(primary)}}` : esc(w.w))).join(' ');
        else if (preset === 'neon') text = `{\\an5\\pos(${x},${y})\\3c${assColor(st.highlight)}\\bord${n(4 * u)}\\blur${n(6 * u)}}` + ws.map((w, k) => (k === i ? `{\\c&H00FFFFFF&}${esc(w.w)}{\\c${assColor(primary)}}` : esc(w.w))).join(' ');
        else text = head + ws.map((w, k) => (k === i ? `{\\c${hl}}${esc(w.w)}{\\c${assColor(primary)}}` : esc(w.w))).join(' ');
        // the pop/fade animation only on the first word of a line
        if (i > 0 && anim) text = text.replace(anim, '');
        ev(0, a, e, 'Cap', text);
      }
    }
  }
  return [...header, ...lines].join('\n') + '\n';
}

/** Captions of the window as SRT (used when libass is missing: soft subtitle track + sidecar file). */
export function buildSrt(p: Project, from = 0, to = Infinity): string {
  const ts = (t: number) => new Date(Math.max(0, t) * 1000).toISOString().slice(11, 23).replace('.', ',');
  return placedCaptions(p)
    .filter((c) => c.end > from && c.start < to)
    .map((c, i) => `${i + 1}\n${ts(c.start - from)} --> ${ts(Math.min(c.end, to) - from)}\n${c.text}\n`)
    .join('\n');
}

/** Piecewise value by timeline intervals as an ffmpeg expression. */
function piecewise(items: {a: number; b: number; v: string}[], otherwise: string, tv = 't'): string {
  let e = otherwise;
  for (const it of [...items].reverse()) e = `if(between(${tv},${n(it.a)},${n(it.b)}),${it.v},${e})`;
  return e;
}
const easeInOut = (x: string) => `if(lt(${x},0.5),4*pow(${x},3),1-pow(-2*${x}+2,3)/2)`;
function atempo(speed: number): string[] {
  const out: string[] = [];
  let s = speed;
  while (s > 2) (out.push('atempo=2'), (s /= 2));
  while (s < 0.5) (out.push('atempo=0.5'), (s /= 0.5));
  if (Math.abs(s - 1) > 1e-4) out.push(`atempo=${n(s)}`);
  return out;
}

// ---------------------------------------------------------------- main track pieces
interface Piece {
  seg: PlacedSegment;
  asset: Asset;
  a: number; // timeline window-clipped
  b: number;
  s0: number; // source
  s1: number;
  speed: number;
  ramp: boolean;
}

/** Cut the main track inside [A, B) into pieces of constant speed. Speed ramps become short steps. */
export function mainPieces(p: Project, A: number, B: number): Piece[] {
  const out: Piece[] = [];
  const minLen = 0.5 / p.fps;
  for (const s of layoutSegments(p)) {
    const a = Math.max(s.start, A);
    const b = Math.min(s.end, B);
    if (b - a < minLen) continue;
    const asset = p.assets.find((x) => x.id === s.assetId);
    if (!asset) continue;
    const src = (t: number) => segLocalToSrc(s, t - s.start);
    if (s.ramp?.length) {
      const steps = Math.max(1, Math.min(40, Math.floor((b - a) / (3 / p.fps))));
      for (let k = 0; k < steps; k++) {
        const t = a + ((b - a) * k) / steps;
        const e = k === steps - 1 ? b : a + ((b - a) * (k + 1)) / steps;
        const s0 = src(t);
        const s1 = src(e);
        out.push({seg: s, asset, a: t, b: e, s0, s1, speed: Math.max(0.05, (s1 - s0) / (e - t)), ramp: true});
      }
    } else {
      out.push({seg: s, asset, a, b, s0: src(a), s1: src(b), speed: speedOf(s), ramp: false});
    }
  }
  return out;
}

interface Run {
  asset: Asset;
  pieces: Piece[];
}
/** Join neighbouring pieces that can be read from one input with select (same clip, forward, normal speed, same look). */
function runsOf(p: Project, pieces: Piece[]): Run[] {
  const key = (x: Piece) => JSON.stringify([x.asset.id, x.seg.color ?? null, x.seg.lut ?? p.lut ?? null, x.seg.focusX, x.seg.focusY, x.seg.volume]);
  const runs: Run[] = [];
  for (const pc of pieces) {
    const last = runs[runs.length - 1];
    const prev = last?.pieces[last.pieces.length - 1];
    const joinable = pc.asset.kind === 'video' && !pc.ramp && pc.speed === 1;
    if (last && prev && joinable && !prev.ramp && prev.speed === 1 && key(prev) === key(pc) && pc.s0 >= prev.s1 - 1e-3) last.pieces.push(pc);
    else runs.push({asset: pc.asset, pieces: [pc]});
  }
  return runs;
}

// ---------------------------------------------------------------- graph
export interface GraphFiles {
  lutDir: string;
  fontsDir: string;
  assFile?: string;
  srtFile?: string;
  logo?: string;
  /** transparent motion-graphics clips from Remotion, times relative to the window start */
  gfx: {file: string; start: number; end: number}[];
}

/** Build the ffmpeg inputs and filter graph for the timeline window [A, B). */
export function buildGraph(p: Project, A: number, B: number, files: GraphFiles, opts: {still?: boolean; scale?: number; normalizeAudio?: boolean; caps: FfCaps}) {
  const W = p.width;
  const H = p.height;
  const FPS = p.fps;
  const D = Math.max(1 / FPS, B - A);
  const u = Math.min(W, H) / 1080;
  const inputs: string[][] = [];
  const add = (...args: string[]) => (inputs.push(args), inputs.length - 1);
  const graph: string[] = [];
  const withAudio = !opts.still;
  const T = (x: number) => x - A; // timeline → window time

  // zooms need a bigger frame to stay sharp (zoompan crops it and scales down to W×H)
  const segs = layoutSegments(p);
  const zooms = placedZooms(p).filter((z) => z.end > A && z.start < B);
  const zoomFx = segs.filter((s) => s.end > A && s.start < B).flatMap((s) => (s.effects ?? []).filter((e) => e.type === 'punch' || e.type === 'kenburns').map((e) => ({s, e})));
  const zooming = zooms.length > 0 || zoomFx.length > 0;
  const pieces = mainPieces(p, A, B);
  const srcShort = Math.max(0, ...pieces.map((x) => Math.min(x.asset.width || 0, x.asset.height || 0)));
  const ss = zooming ? Math.min(2, Math.max(1, srcShort / Math.min(W, H))) : 1;
  const RW = even(W * ss);
  const RH = even(H * ss);

  // ---- main track
  const runs = runsOf(p, pieces);
  const parts: string[] = [];
  runs.forEach((r, ri) => {
    const first = r.pieces[0];
    const seg = first.seg;
    const dur = r.pieces.reduce((x, pc) => x + (pc.b - pc.a), 0);
    const v: string[] = [];
    let vin: number;
    let S = 0;
    if (r.asset.kind === 'image') {
      vin = add('-loop', '1', '-framerate', String(FPS), '-t', n(dur + 0.5), '-i', r.asset.path);
      v.push(`[${vin}:v]fps=${FPS}`);
    } else {
      S = Math.max(0, Math.min(...r.pieces.map((pc) => pc.s0)));
      const len = Math.max(...r.pieces.map((pc) => pc.s1)) - S + 0.2;
      vin = add('-ss', n(S), '-t', n(len), '-i', r.asset.path);
      if (r.pieces.length > 1) {
        const keep = r.pieces.map((pc) => `between(t,${n(pc.s0 - S)},${n(pc.s1 - S - 1e-4)})`).join('+');
        v.push(`[${vin}:v]select='${keep}',setpts=N/FRAME_RATE/TB,fps=${FPS}`);
      } else {
        v.push(`[${vin}:v]trim=start=${n(first.s0 - S)}:end=${n(first.s1 - S)},setpts=(PTS-STARTPTS)/${n(first.speed)},fps=${FPS}`);
      }
    }
    // cover the frame around the focus point (reframe)
    v.push(`scale=${RW}:${RH}:force_original_aspect_ratio=increase,crop=${RW}:${RH}:x='(iw-ow)*${n(seg.focusX)}':y='(ih-oh)*${n(seg.focusY)}',setsar=1,format=gbrp`);
    v.push(...colorFilters(p, seg, files.lutDir, `r${ri}`));
    v.push(`format=yuv444p,tpad=stop_mode=clone:stop_duration=1,trim=duration=${n(dur)},setpts=PTS-STARTPTS[v${ri}]`);
    graph.push(v.join(','));
    parts.push(`[v${ri}]`);
    if (!withAudio) return;
    const a: string[] = [];
    const hasAudio = r.asset.kind === 'video' && r.asset.hasAudio && seg.volume > 0 && !(first.ramp && Math.abs(first.speed - 1) > 0.12);
    if (hasAudio) {
      const ain = r.asset.cleanAudio ? add('-ss', n(S), '-t', n(Math.max(...r.pieces.map((pc) => pc.s1)) - S + 0.2), '-i', r.asset.cleanAudio) : vin;
      if (r.pieces.length > 1) a.push(`[${ain}:a]aselect='${r.pieces.map((pc) => `between(t,${n(pc.s0 - S)},${n(pc.s1 - S - 1e-4)})`).join('+')}',asetpts=N/SR/TB`);
      else a.push(`[${ain}:a]atrim=start=${n(first.s0 - S)}:end=${n(first.s1 - S)},asetpts=PTS-STARTPTS`, ...atempo(first.speed));
      a.push(`aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,volume=${n(seg.volume)}`);
    } else {
      a.push('anullsrc=r=48000:cl=stereo');
    }
    a.push(`apad,atrim=0:${n(dur)},asetpts=PTS-STARTPTS[a${ri}]`);
    graph.push(a.join(','));
    parts.push(`[a${ri}]`);
  });
  const mainLen = pieces.reduce((x, pc) => x + (pc.b - pc.a), 0);
  let vl = 'vmain';
  if (runs.length === 0) {
    graph.push(`color=c=black:s=${RW}x${RH}:r=${FPS}:d=${n(D)},format=yuv444p[vmain]`);
    if (withAudio) graph.push(`anullsrc=r=48000:cl=stereo,atrim=0:${n(D)}[amain]`);
  } else {
    const pad = Math.max(0, D - mainLen);
    if (runs.length === 1) {
      graph.push(`[v0]${pad > 1e-3 ? `tpad=stop_mode=add:stop_duration=${n(pad)}:color=black` : 'null'}[vmain]`);
      if (withAudio) graph.push(`[a0]apad,atrim=0:${n(D)}[amain]`);
    } else {
      graph.push(`${parts.join('')}concat=n=${runs.length}:v=1:a=${withAudio ? 1 : 0}[vcat]${withAudio ? '[acat]' : ''}`);
      graph.push(`[vcat]${pad > 1e-3 ? `tpad=stop_mode=add:stop_duration=${n(pad)}:color=black` : 'null'}[vmain]`);
      if (withAudio) graph.push(`[acat]apad,atrim=0:${n(D)}[amain]`);
    }
  }

  // ---- timeline filters
  const v: string[] = [];
  if (zooming) {
    const zs: string[] = [];
    const zx: {a: number; b: number; v: string}[] = [];
    const zy: {a: number; b: number; v: string}[] = [];
    for (const z of zooms) {
      const r = Math.max(0.001, Math.min(z.ease, (z.end - z.start) / 2));
      const kin = easeInOut(`clip((it-${n(T(z.start))})/${n(r)},0,1)`);
      const kout = easeInOut(`clip((${n(T(z.end))}-it)/${n(r)},0,1)`);
      zs.push(`between(it,${n(T(z.start))},${n(T(z.end))})*${n(z.scale - 1)}*min(${kin},${kout})`);
      zx.push({a: T(z.start), b: T(z.end), v: n(z.x)});
      zy.push({a: T(z.start), b: T(z.end), v: n(z.y)});
    }
    for (const {s, e} of zoomFx) {
      if (e.type === 'punch') zs.push(`between(it,${n(T(s.start))},${n(T(s.end))})*${n(0.25 * e.amount)}`);
      else zs.push(`between(it,${n(T(s.start))},${n(T(s.end))})*${n(0.18 * e.amount)}*(it-${n(T(s.start))})/${n(Math.max(0.1, s.end - s.start))}`);
    }
    // zoompan: a region iw/zoom × ih/zoom anchored so the zoom point stays put, scaled to W×H
    v.push(`zoompan=z='1+${zs.join('+')}':x='(${piecewise(zx, '0.5', 'it')})*(iw-iw/zoom)':y='(${piecewise(zy, '0.5', 'it')})*(ih-ih/zoom)':d=1:s=${W}x${H}:fps=${FPS}`);
  } else if (RW !== W || RH !== H) v.push(`scale=${W}:${H}`);

  // effects, on the timeline span of their clip
  for (const s of segs) {
    if (s.end <= A || s.start >= B) continue;
    const en = `enable='between(t,${n(T(s.start))},${n(T(s.end))})'`;
    for (const e of s.effects ?? []) {
      const k = e.amount;
      if (e.type === 'bw') v.push(`hue=s=${n(1 - k)}:${en}`);
      if (e.type === 'sepia') v.push(`colorchannelmixer=rr=${n(1 - 0.607 * k)}:rg=${n(0.769 * k)}:rb=${n(0.189 * k)}:gr=${n(0.349 * k)}:gg=${n(1 - 0.314 * k)}:gb=${n(0.168 * k)}:br=${n(0.272 * k)}:bg=${n(0.534 * k)}:bb=${n(1 - 0.869 * k)}:${en}`);
      if (e.type === 'blur') v.push(`gblur=sigma=${n(Math.max(0.1, k * 30 * (W / 1920)))}:${en}`);
      if (e.type === 'grain' || e.type === 'vhs') v.push(`noise=alls=${Math.round(8 + (e.type === 'vhs' ? 18 : 30) * k)}:allf=t:${en}`);
      if (e.type === 'chromatic' || e.type === 'vhs') {
        const d = Math.round(((e.type === 'vhs' ? 4 : 2) + 10 * k) * (W / 1920));
        v.push(`rgbashift=rh=${d}:bh=${-d}:${en}`);
      }
      if (e.type === 'mirror') v.push(`hflip=${en}`);
      if (e.type === 'glow') {
        const g = `gl${v.length}`;
        v.push(`format=gbrp,split[${g}a][${g}b];[${g}b]gblur=sigma=${n((6 + 18 * k) * (W / 1920))}[${g}c];[${g}a][${g}c]blend=all_mode=screen:all_opacity=${n(Math.min(1, 0.4 + 0.5 * k))}:${en}`);
      }
      if (e.type === 'letterbox') {
        const bh = Math.round(H * 0.12 * k);
        v.push(`drawbox=x=0:y=0:w=iw:h=${bh}:color=black:t=fill:${en},drawbox=x=0:y=ih-${bh}:w=iw:h=${bh}:color=black:t=fill:${en}`);
      }
    }
  }
  // transitions in: dip from black (fade, dip and the approximated ones) or from white (flash)
  const dark: string[] = [];
  const light: string[] = [];
  for (const s of segs) {
    const d = s.transition.duration;
    if (s.transition.type === 'none' || d <= 0 || s.start + d <= A || s.start >= B) continue;
    const k = `between(t,${n(T(s.start))},${n(T(s.start + d))})*(1-(t-${n(T(s.start))})/${n(d)})`;
    (s.transition.type === 'flash' ? light : dark).push(k);
  }
  if (dark.length || light.length) v.push(`eq=brightness='${light.length ? light.join('+') : '0'}-(${dark.length ? dark.join('+') : '0'})':eval=frame`);
  if (p.color.vignette > 0) v.push(`vignette=angle=${n(0.25 + p.color.vignette * 0.55)}`);
  graph.push(`[${vl}]${v.length ? v.join(',') : 'null'}[base]`);
  vl = 'base';
  const over = (src: string, x: string, y: string, a: number, b: number) => {
    const next = `o${graph.length}`;
    graph.push(`[${vl}][${src}]overlay=x=${x}:y=${y}:eof_action=pass:enable='between(t,${n(T(a))},${n(T(b))})'[${next}]`);
    vl = next;
  };
  const fadeAlpha = (d: number, anim?: string) => (anim === 'none' ? '' : `,fade=t=in:st=0:d=${n(Math.min(0.3, d / 3))}:alpha=1,fade=t=out:st=${n(Math.max(0, d - 0.3))}:d=${n(Math.min(0.3, d / 3))}:alpha=1`);
  const inWindow = (o: Overlay) => o.end > A && o.start < B;
  const extraAudio: string[] = [];

  // ---- pictures and B-roll (drawn by ffmpeg unless Remotion draws all graphics)
  if (!opts.caps.remotion) {
    for (const o of p.overlays.filter((x) => (x.type === 'broll' || x.type === 'image') && inWindow(x))) {
      const asset = p.assets.find((x) => x.id === o.assetId);
      if (!asset || asset.kind === 'audio' || asset.kind === 'lottie') continue;
      const cut = Math.max(0, A - o.start); // seconds of the overlay before the window
      const d = Math.min(o.end, B) - Math.max(o.start, A);
      const full = o.end - o.start;
      const i = asset.kind === 'image' ? add('-loop', '1', '-framerate', String(FPS), '-t', n(full), '-i', asset.path) : add('-ss', n((o.in ?? 0) + cut), '-t', n(d + 0.2), '-i', asset.path);
      const trimImg = asset.kind === 'image' ? `,trim=start=${n(cut)},setpts=PTS-STARTPTS` : '';
      let size: string;
      if (o.type === 'broll') size = `scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H}`;
      else {
        const pw = even((o.w ?? 0.3) * W);
        size = o.h ? `scale=${pw}:${even(o.h * H)}:force_original_aspect_ratio=increase,crop=${pw}:${even(o.h * H)}` : `scale=${pw}:-2`;
      }
      const label = `pic${i}`;
      // fades are computed on the full overlay, then the part before the window is dropped
      graph.push(`[${i}:v]fps=${FPS},${size},setsar=1,format=rgba${asset.kind === 'image' ? fadeAlpha(full, o.animation ?? 'fade') + trimImg : fadeAlpha(d, o.animation ?? 'fade')},setpts=PTS+${n(Math.max(0, T(o.start)))}/TB[${label}]`);
      if (o.type === 'broll') over(label, '0', '0', o.start, o.end);
      else over(label, `${n((o.x ?? 0.5) * W)}-w/2`, `${n((o.y ?? 0.5) * H)}-h/2`, o.start, o.end);
      if (withAudio && asset.kind === 'video' && asset.hasAudio && o.muted === false) {
        graph.push(`[${i}:a]asetpts=PTS-STARTPTS,aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,atrim=0:${n(d)},adelay=${Math.round(Math.max(0, T(o.start)) * 1000)}:all=1[bra${i}]`);
        extraAudio.push(`[bra${i}]`);
      }
    }
  }
  // ---- graphics from the optional Remotion renderer
  for (const g of files.gfx) {
    const i = add('-itsoffset', n(g.start), '-i', g.file);
    over(`${i}:v`, '0', '0', g.start + A, g.end + A);
  }
  // ---- progress bars
  for (const o of p.overlays.filter((x) => x.type === 'progress' && inWindow(x))) {
    const bh = Math.max(2, Math.round((o.size ?? 10) * u));
    const top = (o.y ?? 1) < 0.5;
    const i = add('-f', 'lavfi', '-i', `color=c=${hex(o.color ?? p.brand.secondary, '#ffd400')}:s=${W}x${bh}:r=${FPS}:d=${n(D)}`);
    const yb = top ? 0 : H - bh;
    const nl = `pb${i}`;
    graph.push(`[${vl}]drawbox=x=0:y=${yb}:w=iw:h=${bh}:color=white@0.18:t=fill:enable='between(t,${n(T(o.start))},${n(T(o.end))})'[pbg${i}];[pbg${i}][${i}:v]overlay=x='-w+w*clip((t-${n(T(o.start))})/${n(o.end - o.start)},0,1)':y=${yb}:enable='between(t,${n(T(o.start))},${n(T(o.end))})':shortest=1[${nl}]`);
    vl = nl;
  }
  // ---- title cards: a brand-coloured background under the libass title text
  if (!opts.caps.remotion && opts.caps.libass) {
    for (const o of p.overlays.filter((x) => x.type === 'title' && inWindow(x))) {
      const full = o.end - o.start;
      const i = add('-f', 'lavfi', '-i', `color=c=${hex(p.brand.primary, '#1f6feb')}:s=${W}x${H}:r=${FPS}:d=${n(full)}`);
      graph.push(`[${i}:v]format=rgba${fadeAlpha(full, o.animation ?? 'pop')},trim=start=${n(Math.max(0, A - o.start))},setpts=PTS-STARTPTS+${n(Math.max(0, T(o.start)))}/TB[tc${i}]`);
      over(`tc${i}`, '0', '0', o.start, o.end);
    }
  }
  // ---- captions and text titles (libass)
  if (files.assFile) {
    // the script uses timeline times: shift the window to timeline time for libass, so animations that started
    // before the window (fades, pops) are at the right point instead of restarting at the window start
    const shift = A > 0 ? [`setpts=PTS+${n(A)}/TB`, `setpts=PTS-${n(A)}/TB`] : ['', ''];
    graph.push(`[${vl}]${shift[0] ? `${shift[0]},` : ''}ass='${fpath(files.assFile)}':fontsdir='${fpath(files.fontsDir)}':shaping=complex${shift[1] ? `,${shift[1]}` : ''}[ass]`);
    vl = 'ass';
  }
  // ---- logo
  if (files.logo && p.brand.logoCorner !== 'none') {
    const m = Math.round(40 * u);
    const lh = Math.round(90 * u);
    const i = add('-loop', '1', '-framerate', String(FPS), '-t', n(D), '-i', files.logo);
    const c = p.brand.logoCorner;
    graph.push(`[${i}:v]scale=-2:${lh},format=rgba,colorchannelmixer=aa=0.9[logo]`);
    const next = 'lg';
    graph.push(`[${vl}][logo]overlay=x=${c.includes('l') ? m : `W-w-${m}`}:y=${c.includes('t') ? m : `H-h-${m}`}:eof_action=pass[${next}]`);
    vl = next;
  }
  const sc = opts.scale && opts.scale !== 1 ? `scale=${even(W * opts.scale)}:${even(H * opts.scale)},` : '';
  graph.push(`[${vl}]${sc}format=yuv420p[vout]`);

  // ---- audio: voice + music + sound effects
  let hasAudio = false;
  if (withAudio) {
    const ducked: string[] = [];
    const plain: string[] = [...extraAudio];
    for (const cl of p.audio) {
      const a = p.assets.find((x) => x.id === cl.assetId);
      const L = cl.out - cl.in;
      if (!a || cl.start + L <= A || cl.start >= B) continue;
      const off = Math.max(0, A - cl.start);
      const len = Math.min(L - off, B - Math.max(A, cl.start));
      const i = add('-ss', n(cl.in + off), '-t', n(len + 0.1), '-i', a.path);
      const fi = cl.fadeIn > 0 ? `*min(1,(t+${n(off)})/${n(cl.fadeIn)})` : '';
      const fo = cl.fadeOut > 0 ? `*min(1,max(0,${n(L)}-(t+${n(off)}))/${n(cl.fadeOut)})` : '';
      const ms = Math.round(Math.max(0, T(cl.start)) * 1000);
      graph.push(`[${i}:a]asetpts=PTS-STARTPTS,aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,atrim=0:${n(len)},volume='${n(cl.volume)}${fi}${fo}':eval=frame,adelay=${ms}:all=1[m${i}]`);
      (cl.duck ? ducked : plain).push(`[m${i}]`);
    }
    let voice = '[amain]';
    if (ducked.length) {
      graph.push(`[amain]asplit=2[vmainA][vsc]`);
      graph.push(`${ducked.join('')}amix=inputs=${ducked.length}:normalize=0[mus]`);
      graph.push(`[mus][vsc]sidechaincompress=threshold=0.03:ratio=8:attack=20:release=400:makeup=1[musd]`);
      voice = '[vmainA]';
      plain.push('[musd]');
    }
    const all = [voice, ...plain];
    const norm = opts.normalizeAudio === false ? '' : ',loudnorm=I=-14:TP=-1.5:LRA=11';
    graph.push(`${all.join('')}amix=inputs=${all.length}:normalize=0:duration=first,atrim=0:${n(D)}${norm},aresample=48000[aout]`);
    hasAudio = true;
  }
  return {inputs: inputs.flat(), graph: graph.join(';\n'), hasAudio, duration: D, inputCount: inputs.length};
}

/** LUT + grade for one clip (project grade merged with the clip's own), same maths as the preview. */
function colorFilters(p: Project, seg: PlacedSegment, lutDir: string, tag: string): string[] {
  const v: string[] = [];
  const lut = seg.lut ?? p.lut;
  if (lut && lut.intensity > 0) {
    const f = path.join(lutDir, `${lut.id}.cube`);
    if (fs.existsSync(f)) {
      const lp = fpath(f);
      if (lut.intensity >= 0.999) v.push(`lut3d=file='${lp}':interp=tetrahedral`);
      else v.push(`split[lo${tag}][li${tag}];[li${tag}]lut3d=file='${lp}':interp=tetrahedral[lt${tag}];[lo${tag}][lt${tag}]blend=all_mode=normal:all_opacity=${n(lut.intensity)}`);
    }
  }
  const g = mergeGrade(p.color, seg.color);
  const ex = Math.pow(2, g.exposure);
  const c = g.contrast;
  if (Math.abs(ex * c - 1) > 1e-3 || Math.abs(c - 1) > 1e-3) {
    const f = `clip((val/255*${n(ex * c)}+${n(0.5 - 0.5 * c)})*255,0,255)`;
    v.push(`lutrgb=r='${f}':g='${f}':b='${f}'`);
  }
  const s = g.saturation;
  const t = g.temperature * 0.12;
  const ti = g.tint * 0.08;
  if (Math.abs(s - 1) > 1e-3 || Math.abs(t) > 1e-4 || Math.abs(ti) > 1e-4) {
    const m = [
      [0.213 + 0.787 * s, 0.715 - 0.715 * s, 0.072 - 0.072 * s],
      [0.213 - 0.213 * s, 0.715 + 0.285 * s, 0.072 - 0.072 * s],
      [0.213 - 0.213 * s, 0.715 - 0.715 * s, 0.072 + 0.928 * s],
    ];
    const k = [1 + t + ti / 2, 1 - ti, 1 - t + ti / 2];
    const ch = ['r', 'g', 'b'];
    v.push('colorchannelmixer=' + ch.flatMap((o, i) => ch.map((src, j) => `${o}${src}=${n(m[i][j] * k[i])}`)).join(':'));
  }
  const lgg = (['r', 'g', 'b'] as const).map((k) => `clip(255*(${n(g.gain[k])}*pow(val/255,${n(1 / Math.max(0.1, g.gamma[k]))})+${n(g.lift[k])}),0,255)`);
  if ((['r', 'g', 'b'] as const).some((k) => g.gain[k] !== 1 || g.gamma[k] !== 1 || g.lift[k] !== 0)) v.push(`lutrgb=r='${lgg[0]}':g='${lgg[1]}':b='${lgg[2]}'`);
  return v;
}

// ---------------------------------------------------------------- running ffmpeg
let ffMajor: number | null = null;
/** ffmpeg >= 7 reads an option value from a file with "-/option file"; -filter_complex_script was removed in 7.x/8. */
function filterScriptArgs(file: string): string[] {
  if (ffMajor === null) {
    const m = /ffmpeg version n?(\d+)/.exec(spawnSync(FFMPEG, ['-version'], {encoding: 'utf8'}).stdout ?? '');
    ffMajor = m ? Number(m[1]) : 7;
  }
  return ffMajor >= 7 ? ['-/filter_complex', file] : ['-filter_complex_script', file];
}

export function ffCaps(remotion: boolean): FfCaps {
  return {remotion, libass: hasFilter('ass')};
}

export interface FfRenderOptions {
  output: string;
  start?: number;
  end?: number;
  scale?: number;
  normalizeAudio?: boolean;
  /** write one JPEG frame (at `start`) instead of a video */
  still?: boolean;
  dataDir: string;
  lutDir: string;
  /** scratch folder (default: STUDIO_TMP) */
  tmpDir?: string;
  caps: FfCaps;
  /** renders the motion graphics of a window with Remotion (only called when caps.remotion) */
  gfx?: (p: Project, dir: string, items: {a: number; b: number}[], from: number, to: number, onProgress: (k: number) => void) => Promise<{file: string; start: number; end: number}[]>;
}

/** Render a window of the project with ffmpeg. Returns the plan (what was left out / approximated). */
export async function ffmpegRender(p: Project, opts: FfRenderOptions, onProgress: (k: number, stage: string) => void = () => undefined): Promise<FfPlan & {output: string; subtitles?: string}> {
  const plan = planFfmpeg(p, opts.caps);
  const D = projectDuration(p);
  const A = Math.max(0, Math.min(opts.start ?? 0, D));
  const B = opts.still ? A + 2 / p.fps : Math.min(D, Math.max(A + 1 / p.fps, opts.end ?? D));
  const tmpRoot = opts.tmpDir ?? config.tmpDir;
  fs.mkdirSync(tmpRoot, {recursive: true});
  const tmp = fs.mkdtempSync(path.join(tmpRoot, opts.still ? 'still-' : 'render-'));
  try {
    let gfx: GraphFiles['gfx'] = [];
    if (opts.caps.remotion && opts.gfx) {
      // Remotion's 'overlays' layer draws every overlay except progress bars (ffmpeg draws those)
      const items = p.overlays.filter((o) => o.type !== 'progress').map((o) => ({a: o.start, b: o.end}));
      if (items.some((it) => it.b > A && it.a < B)) {
        onProgress(0.01, 'graphics (Remotion)');
        gfx = await opts.gfx(p, tmp, items, A, B, (k) => onProgress(0.01 + 0.29 * k, 'graphics (Remotion)'));
      }
    }
    const fontsDir = ensureFonts(opts.dataDir);
    const texts = opts.caps.remotion ? [] : p.overlays.filter((o) => TEXT_GRAPHICS.has(o.type) && o.end > A && o.start < B);
    const caps = p.captionStyle.enabled && p.captions.length > 0;
    let assFile: string | undefined;
    if (opts.caps.libass && (caps || texts.length)) {
      assFile = path.join(tmp, 'text.ass');
      fs.writeFileSync(assFile, buildAss(p, {captions: caps, texts})); // timeline times; buildGraph shifts the window
    }
    let srtFile: string | undefined;
    if (!opts.caps.libass && caps && !opts.still) {
      const srt = buildSrt(p, A, B);
      if (srt.trim()) {
        srtFile = path.join(tmp, 'captions.srt');
        fs.writeFileSync(srtFile, srt);
      }
    }
    const logo = p.brand.logoAssetId ? p.assets.find((a) => a.id === p.brand.logoAssetId)?.path : undefined;
    const g = buildGraph(p, A, B, {lutDir: opts.lutDir, fontsDir, assFile, logo, gfx}, {still: opts.still, scale: opts.scale, normalizeAudio: opts.normalizeAudio, caps: opts.caps});
    const scriptFile = path.join(tmp, 'graph.txt');
    fs.writeFileSync(scriptFile, g.graph);
    fs.mkdirSync(path.dirname(opts.output), {recursive: true});
    let args: string[];
    if (opts.still) {
      args = ['-y', '-v', 'error', ...g.inputs, ...filterScriptArgs(scriptFile), '-map', '[vout]', '-frames:v', '1', '-q:v', '3', '-update', '1', opts.output];
    } else {
      const enc = config.videoEncoder;
      const vcodec = enc === 'libx264' ? ['-c:v', 'libx264', '-preset', process.env.X264_PRESET ?? 'fast', '-crf', '18'] : ['-c:v', enc, '-b:v', p.width >= 3000 ? '40M' : '12M'];
      const subs = srtFile ? ['-i', srtFile] : [];
      const subMap = srtFile ? ['-map', `${g.inputCount}:s`, '-c:s', 'mov_text', '-metadata:s:s:0', 'title=Captions'] : [];
      args = ['-y', '-v', 'error', '-progress', 'pipe:1', ...g.inputs, ...subs, ...filterScriptArgs(scriptFile), '-map', '[vout]', ...(g.hasAudio ? ['-map', '[aout]', '-c:a', 'aac', '-b:a', '192k'] : []), ...subMap, ...vcodec, '-pix_fmt', 'yuv420p', '-r', String(p.fps), '-movflags', '+faststart', '-t', n(g.duration), opts.output];
    }
    fs.writeFileSync(path.join(tmp, 'args.json'), JSON.stringify(args)); // for debugging with KEEP_RENDER_TMP=1
    const t0 = Date.now();
    await new Promise<void>((resolve, reject) => {
      const pr = spawn(FFMPEG, args);
      let err = '';
      pr.stdout.on('data', (d: Buffer) => {
        const m = d.toString().match(/out_time_us=(\d+)/g);
        if (m) onProgress(0.3 + 0.7 * Math.min(1, Number(m[m.length - 1].split('=')[1]) / 1e6 / g.duration), 'encoding (ffmpeg)');
      });
      pr.stderr.on('data', (d) => (err += d));
      pr.on('error', (e: NodeJS.ErrnoException) => reject(e.code === 'ENOENT' ? new Error(`"${FFMPEG}" was not found. Install ffmpeg (npm run doctor) or set FFMPEG in .env.`) : e));
      pr.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg ${code}: ${err.split('\n').filter((l) => l.trim() && l.length < 400).slice(-8).join(' | ') || err.slice(-1500)}`))));
    });
    if (!opts.still) console.log(`ffmpeg render ${path.basename(opts.output)}: ${((Date.now() - t0) / 1000).toFixed(1)}s for ${g.duration.toFixed(1)}s of video`);
    let subtitles: string | undefined;
    if (srtFile) {
      subtitles = opts.output.replace(/\.[^./\\]+$/, '') + '.srt';
      fs.copyFileSync(srtFile, subtitles);
    }
    onProgress(1, 'done');
    return {...plan, output: opts.output, subtitles};
  } finally {
    if (!process.env.KEEP_RENDER_TMP) fs.rmSync(tmp, {recursive: true, force: true});
  }
}

/** Render one frame (JPEG) of the edit with ffmpeg: the agents' "eyes" when Remotion is not installed. */
export async function ffmpegStill(p: Project, time: number, scale: number, opts: Omit<FfRenderOptions, 'output' | 'still' | 'start' | 'scale' | 'gfx'> & {gfx?: FfRenderOptions['gfx']}): Promise<Buffer> {
  const tmpRoot = opts.tmpDir ?? config.tmpDir;
  fs.mkdirSync(tmpRoot, {recursive: true});
  const file = path.join(tmpRoot, `frame-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.jpg`);
  const D = projectDuration(p);
  try {
    await ffmpegRender(p, {...opts, output: file, still: true, start: Math.max(0, Math.min(time, D - 1 / p.fps)), scale});
    return fs.readFileSync(file);
  } finally {
    fs.rmSync(file, {force: true});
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
