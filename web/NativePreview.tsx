// Built-in preview: plays the edit with the browser's own <video>/<audio> elements and draws grade, zooms,
// transitions, effects, captions, titles, pictures and B-roll with CSS/SVG. Needs no Remotion.
//
// It is a close preview, not a frame-exact one: LUTs are not shown (the export applies them), caption animations are
// simpler, and motion-graphics overlays (which only the optional Remotion renderer draws) appear as labelled boxes.
// When Remotion is installed the editor can use the frame-exact Remotion player instead (remotion/Preview.tsx).
import React, {useEffect, useMemo, useRef, useState} from 'react';
import type {Asset, CaptionStyle, ColorGrade, Effect, Overlay, Project, Word} from '../shared/types';
import {capTlToSrc, layoutSegments, mergeGrade, placedCaptions, placedZooms, projectDuration, speedAt, timelineToSource, type PlacedCaption, type PlacedSegment} from '../shared/timeline';
import {fontStack} from '../shared/fonts';
import {get, set, useStore, MOTION_GRAPHICS} from './store';
import type {PreviewPlayer} from './player';

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const easeInOutCubic = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
const easeOutCubic = (x: number) => 1 - Math.pow(1 - x, 3);
const easeOutBack = (x: number) => 1 + 2.70158 * Math.pow(x - 1, 3) + 1.70158 * Math.pow(x - 1, 2);

type Want = {src: number; rate: number; volume: number; muted: boolean};

/** Which media elements should play where, at timeline time t. Keys match the ref keys below. */
function mediaPlan(p: Project, t: number): Map<string, Want> {
  const want = new Map<string, Want>();
  const hit = timelineToSource(p, t);
  let mainAudible = false;
  if (hit) {
    const a = p.assets.find((x) => x.id === hit.segment.assetId);
    if (a && a.kind === 'video') {
      const rate = speedAt(hit.segment, hit.src);
      const vol = clamp(hit.segment.volume);
      const rampMute = !!hit.segment.ramp?.length && Math.abs(rate - 1) > 0.12;
      mainAudible = a.hasAudio && vol > 0;
      want.set(`v:${a.id}`, {src: hit.src, rate, volume: vol, muted: !!a.cleanAudio || !a.hasAudio || vol === 0 || rampMute});
      if (a.cleanAudio) want.set(`c:${a.id}`, {src: hit.src, rate, volume: vol, muted: vol === 0 || rampMute});
    }
  }
  for (const cl of p.audio) {
    const L = cl.out - cl.in;
    if (t < cl.start || t >= cl.start + L) continue;
    const lt = t - cl.start;
    let v = cl.volume;
    if (cl.fadeIn > 0) v *= Math.min(1, lt / cl.fadeIn);
    if (cl.fadeOut > 0) v *= Math.min(1, (L - lt) / cl.fadeOut);
    if (cl.duck && mainAudible) v *= 0.25;
    want.set(`m:${cl.id}`, {src: cl.in + lt, rate: 1, volume: clamp(v), muted: false});
  }
  for (const o of p.overlays) {
    if ((o.type !== 'broll' && o.type !== 'image') || t < o.start || t >= o.end) continue;
    const a = p.assets.find((x) => x.id === o.assetId);
    if (a?.kind === 'video') want.set(`o:${o.id}`, {src: (o.in ?? 0) + (t - o.start), rate: 1, volume: 1, muted: o.muted ?? true});
  }
  return want;
}

export function NativePreview({project, register}: {project: Project; register: (p: PreviewPlayer | null) => void}) {
  const time = useStore((s) => s.time);
  const projRef = useRef(project);
  projRef.current = project;
  const clock = useRef({playing: false, t0: 0, at: 0});
  const media = useRef(new Map<string, HTMLMediaElement>());
  const refs = useRef(new Map<string, (el: HTMLMediaElement | null) => void>());
  const reg = (key: string) => {
    let f = refs.current.get(key);
    if (!f) {
      f = (el) => (el ? media.current.set(key, el) : media.current.delete(key));
      refs.current.set(key, f);
    }
    return f;
  };

  const sync = (t: number, playing: boolean) => {
    const p = projRef.current;
    const want = mediaPlan(p, t);
    for (const [key, el] of media.current) {
      const w = want.get(key);
      if (!w) {
        if (!el.paused) el.pause();
        continue;
      }
      el.playbackRate = clamp(w.rate, 0.0625, 16);
      el.muted = w.muted;
      el.volume = w.volume;
      const drift = Math.abs(el.currentTime - w.src);
      if (playing) {
        if (drift > 0.25 + 0.1 * w.rate) el.currentTime = w.src;
        if (el.paused) el.play().catch(() => undefined);
      } else {
        if (!el.paused) el.pause();
        if (drift > 0.5 / p.fps) el.currentTime = w.src;
      }
    }
  };

  // transport
  useEffect(() => {
    const c = clock.current;
    register({
      seekTo: (f) => {
        const t = f / projRef.current.fps;
        c.t0 = t;
        c.at = performance.now();
        sync(t, c.playing);
      },
      play: () => {
        let t = get().time;
        if (t >= projectDuration(projRef.current) - 0.01) t = 0;
        Object.assign(c, {t0: t, at: performance.now(), playing: true});
        set({playing: true, time: t});
        sync(t, true);
      },
      pause: () => {
        c.playing = false;
        set({playing: false});
        sync(get().time, false);
      },
      isPlaying: () => c.playing,
    });
    let raf = 0;
    const tick = () => {
      if (c.playing) {
        const D = projectDuration(projRef.current);
        let t = c.t0 + (performance.now() - c.at) / 1000;
        if (t >= D) {
          t = D;
          c.playing = false;
          set({playing: false});
        }
        set({time: t});
        sync(t, c.playing);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      c.playing = false;
      for (const el of media.current.values()) el.pause();
      register(null);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [register]);
  // edits and seeks while paused: show the right frames
  useEffect(() => {
    if (!clock.current.playing) sync(time, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project, time]);

  // fit the W×H stage into the monitor
  const box = useRef<HTMLDivElement>(null);
  const [fit, setFit] = useState({k: 0.3, x: 0, y: 0});
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const measure = () => {
      const k = Math.min(el.clientWidth / project.width, el.clientHeight / project.height);
      setFit({k, x: (el.clientWidth - project.width * k) / 2, y: (el.clientHeight - project.height * k) / 2});
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [project.width, project.height]);

  const segs = useMemo(() => layoutSegments(project), [project]);
  const zooms = useMemo(() => placedZooms(project), [project]);
  const captions = useMemo(() => placedCaptions(project), [project]);
  const assets = useMemo(() => new Map(project.assets.map((a) => [a.id, a])), [project.assets]);
  const t = time;
  const W = project.width;
  const H = project.height;
  const u = Math.min(W, H) / 1080;
  const hit = timelineToSource(project, t);
  const seg = hit?.segment;
  const frame = Math.round(t * project.fps);

  // zoom: scale around a point, eased in and out (same maths as the export)
  let scale = 1;
  let origin = '50% 50%';
  for (const z of zooms) {
    if (t < z.start || t > z.end) continue;
    const r = Math.min(z.ease, (z.end - z.start) / 2);
    const k = r <= 0 ? 1 : Math.min(easeInOutCubic(clamp((t - z.start) / r)), easeInOutCubic(clamp((z.end - t) / r)));
    scale = 1 + (z.scale - 1) * k;
    origin = `${z.x * 100}% ${z.y * 100}%`;
    break;
  }
  const mainVideos = [...new Set(segs.map((s) => s.assetId))].map((id) => assets.get(id)).filter((a): a is Asset => !!a && (a.kind === 'video' || a.kind === 'image'));
  const segStyle = seg ? segmentStyle(seg, t, W, frame) : null;
  const lutOn = !!(seg?.lut ?? project.lut)?.intensity;
  const motion = project.overlays.filter((o) => MOTION_GRAPHICS.includes(o.type));
  const ov = (o: Overlay) => t >= o.start && t < o.end;

  return (
    <div ref={box} className="native-preview" style={{position: 'absolute', inset: 0, overflow: 'hidden', background: '#000'}}>
      <div style={{position: 'absolute', left: fit.x, top: fit.y, width: W, height: H, transform: `scale(${fit.k})`, transformOrigin: '0 0', overflow: 'hidden', background: '#000'}}>
        <svg width="0" height="0" style={{position: 'absolute'}}>
          <defs>
            <GradeFilter id="np-grade-project" g={project.color} />
            {segs.filter((s) => s.color).map((s) => <GradeFilter key={s.id} id={`np-grade-${s.id}`} g={mergeGrade(project.color, s.color)} />)}
            {segs.flatMap((s) => (s.effects ?? []).filter((e) => e.type === 'chromatic' || e.type === 'glow' || e.type === 'vhs').map((e) => <FxFilter key={e.id} id={`np-fx-${e.id}`} e={e} />))}
          </defs>
        </svg>
        {/* main track */}
        <div style={{position: 'absolute', inset: 0, transform: `scale(${scale})`, transformOrigin: origin}}>
          {segStyle?.under && <div style={{position: 'absolute', inset: 0, background: '#000'}} />}
          <div style={{position: 'absolute', inset: 0, ...(segStyle?.wrap ?? {})}}>
            <div style={{position: 'absolute', inset: 0, ...(segStyle?.inner ?? {})}}>
              {mainVideos.map((a) => {
                const active = seg?.assetId === a.id;
                const style: React.CSSProperties = {position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', objectPosition: active && seg ? `${seg.focusX * 100}% ${seg.focusY * 100}%` : '50% 50%', opacity: active ? 1 : 0};
                return a.kind === 'image' ? <img key={a.id} src={`/preview/${a.id}`} style={style} alt="" /> : <video key={a.id} ref={reg(`v:${a.id}`)} src={`/preview/${a.id}`} preload="auto" playsInline style={style} />;
              })}
            </div>
            {segStyle?.grain ? <Grain amount={segStyle.grain} seed={frame} /> : null}
            {segStyle?.scanlines ? <div style={{position: 'absolute', inset: 0, background: `repeating-linear-gradient(0deg, rgba(0,0,0,${0.25 * segStyle.scanlines}) 0px, rgba(0,0,0,${0.25 * segStyle.scanlines}) 2px, transparent 2px, transparent 4px)`}} /> : null}
            {segStyle?.letterbox ? (
              <>
                <div style={{position: 'absolute', left: 0, right: 0, top: 0, height: `${segStyle.letterbox * 12}%`, background: '#000'}} />
                <div style={{position: 'absolute', left: 0, right: 0, bottom: 0, height: `${segStyle.letterbox * 12}%`, background: '#000'}} />
              </>
            ) : null}
          </div>
          {segStyle?.flash ? <div style={{position: 'absolute', inset: 0, background: '#fff', opacity: segStyle.flash}} /> : null}
          {segStyle?.leak ? <div style={{position: 'absolute', inset: 0, background: 'radial-gradient(circle at 80% 20%, rgba(255,170,60,0.95), rgba(255,60,90,0.5) 40%, rgba(0,0,0,0) 75%)', mixBlendMode: 'screen', opacity: segStyle.leak}} /> : null}
        </div>
        {/* sound that is not in the picture */}
        {mainVideos.filter((a) => a.cleanAudio).map((a) => <audio key={`c${a.id}`} ref={reg(`c:${a.id}`)} src={`/preview/${a.id}/clean`} preload="auto" />)}
        {project.audio.map((cl) => <audio key={cl.id} ref={reg(`m:${cl.id}`)} src={`/preview/${cl.assetId}`} preload="auto" />)}

        {/* pictures and B-roll */}
        {project.overlays.filter((o) => o.type === 'broll' || o.type === 'image').map((o) => {
          const a = o.assetId ? assets.get(o.assetId) : undefined;
          if (!a) return null;
          const on = ov(o);
          const fx = enterExit(o.animation ?? 'fade', t - o.start, o.end - o.start);
          const mediaEl = (style: React.CSSProperties) => (a.kind === 'video' ? <video ref={reg(`o:${o.id}`)} src={`/preview/${a.id}`} preload="auto" playsInline muted style={style} /> : <img src={`/preview/${a.id}`} style={style} alt="" />);
          if (o.type === 'broll') return <div key={o.id} style={{position: 'absolute', inset: 0, opacity: on ? fx.opacity : 0, filter: 'url(#np-grade-project)'}}>{mediaEl({width: '100%', height: '100%', objectFit: 'cover'})}</div>;
          return (
            <div key={o.id} style={{position: 'absolute', left: `${(o.x ?? 0.5) * 100}%`, top: `${(o.y ?? 0.5) * 100}%`, width: `${(o.w ?? 0.3) * 100}%`, transform: `translate(-50%, -50%) rotate(${o.rotation ?? 0}deg) ${fx.transform}`, opacity: on ? fx.opacity : 0}}>
              {mediaEl({width: '100%', height: o.h ? o.h * H : 'auto', objectFit: 'cover', display: 'block', borderRadius: (o.radius ?? 16) * u, border: o.border ? `${o.border * u}px solid ${o.borderColor ?? '#fff'}` : undefined, boxShadow: o.shadow === false ? undefined : '0 18px 50px rgba(0,0,0,.55)'})}
            </div>
          );
        })}

        {project.color.vignette > 0 && <div style={{position: 'absolute', inset: 0, background: `radial-gradient(ellipse at center, rgba(0,0,0,0) 45%, rgba(0,0,0,${project.color.vignette}) 100%)`}} />}

        {project.overlays.filter((o) => o.type === 'progress' && ov(o)).map((o) => (
          <div key={o.id} style={{position: 'absolute', left: 0, right: 0, [(o.y ?? 1) < 0.5 ? 'top' : 'bottom']: 0, height: (o.size ?? 10) * u, background: 'rgba(255,255,255,.18)'}}>
            <div style={{height: '100%', width: `${clamp((t - o.start) / (o.end - o.start)) * 100}%`, background: o.color ?? project.brand.secondary}} />
          </div>
        ))}

        {motion.filter(ov).map((o) => <MotionPlaceholder key={o.id} o={o} u={u} />)}
        {project.overlays.filter((o) => (o.type === 'title' || o.type === 'lowerThird' || o.type === 'text') && ov(o)).map((o) => <TextOverlay key={o.id} o={o} project={project} t={t} />)}

        {project.captionStyle.enabled && <NativeCaptions captions={captions} style={project.captionStyle} t={t} u={u} />}

        {project.brand.logoAssetId && project.brand.logoCorner !== 'none' && assets.get(project.brand.logoAssetId) && <Logo a={assets.get(project.brand.logoAssetId)!} corner={project.brand.logoCorner} u={u} />}
      </div>
      <div className="native-badge" title="Built-in preview (no Remotion). The export may differ slightly; motion graphics and LUTs are not drawn here.">
        built-in preview{lutOn ? ' · LUT not shown' : ''}{motion.length ? ` · ${motion.length} motion graphic${motion.length > 1 ? 's' : ''} need Remotion` : ''}
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ main track look
function segmentStyle(seg: PlacedSegment, t: number, W: number, frame: number) {
  const lt = t - seg.start;
  const tr = seg.transition;
  const kLin = tr.type === 'none' || tr.duration <= 0 ? 1 : clamp(lt / tr.duration);
  const k = easeOutCubic(kLin);
  const wrap: React.CSSProperties = {};
  let content = 1;
  let under = false;
  let flash = 0;
  let leak = 0;
  if (kLin < 1) {
    switch (tr.type) {
      case 'fade':
        wrap.opacity = kLin;
        under = true;
        break;
      case 'dip':
        under = true;
        content = Math.max(0, kLin * 2 - 1);
        break;
      case 'slide':
        wrap.transform = `translateX(${(1 - k) * 100}%)`;
        under = true;
        break;
      case 'wipe':
        wrap.clipPath = `inset(0 ${(1 - kLin) * 100}% 0 0)`;
        under = true;
        break;
      case 'zoom':
        wrap.transform = `scale(${1.5 - 0.5 * k})`;
        wrap.opacity = kLin;
        under = true;
        break;
      case 'whip':
        wrap.transform = `translateX(${(1 - k) * -100}%)`;
        wrap.filter = `blur(${(1 - k) * 40 * (W / 1920)}px)`;
        under = true;
        break;
      case 'flash':
        flash = 1 - kLin;
        break;
      case 'leak':
        wrap.opacity = kLin;
        leak = Math.sin(Math.PI * kLin);
        under = true;
        break;
    }
  }
  const css: string[] = [`url(#${seg.color ? `np-grade-${seg.id}` : 'np-grade-project'})`];
  let transform = '';
  let grain = 0;
  let letterbox = 0;
  let scanlines = 0;
  const dur = Math.max(0.1, seg.end - seg.start);
  for (const e of seg.effects ?? []) {
    const a = e.amount;
    if (e.type === 'blur') css.push(`blur(${a * 30 * (W / 1920)}px)`);
    if (e.type === 'bw') css.push(`grayscale(${a})`);
    if (e.type === 'sepia') css.push(`sepia(${a})`);
    if (e.type === 'chromatic' || e.type === 'glow' || e.type === 'vhs') css.push(`url(#np-fx-${e.id})`);
    if (e.type === 'grain') grain = Math.max(grain, a);
    if (e.type === 'vhs') {
      grain = Math.max(grain, a * 0.6);
      scanlines = a;
    }
    if (e.type === 'letterbox') letterbox = a;
    if (e.type === 'kenburns') transform += ` scale(${1 + 0.18 * a * (lt / dur)})`;
    if (e.type === 'punch') transform += ` scale(${1 + 0.25 * a})`;
    if (e.type === 'mirror') transform += ' scaleX(-1)';
    if (e.type === 'shake') {
      const amp = a * 14 * (W / 1920);
      const r = (s: number) => (Math.sin(frame * 12.9898 + s * 78.233) * 43758.5453) % 1;
      transform += ` translate(${r(1) * amp}px, ${r(2) * amp}px) rotate(${r(3) * a * 0.8}deg)`;
    }
  }
  return {under, wrap, inner: {opacity: content, filter: css.join(' '), transform: transform || undefined} as React.CSSProperties, grain, letterbox, scanlines, flash, leak};
}

/** Lift / gamma / gain + exposure, contrast, saturation, temperature, tint – as an SVG filter (same as the export). */
function GradeFilter({id, g}: {id: string; g: ColorGrade}) {
  const ex = Math.pow(2, g.exposure);
  const c = g.contrast;
  const temp = g.temperature * 0.12;
  const tint = g.tint * 0.08;
  const ch = (k: 'r' | 'g' | 'b') => ({amplitude: g.gain[k], exponent: 1 / Math.max(0.1, g.gamma[k]), offset: g.lift[k]});
  return (
    <filter id={id} colorInterpolationFilters="sRGB" x="0" y="0" width="100%" height="100%">
      <feComponentTransfer>
        <feFuncR type="linear" slope={ex * c} intercept={0.5 - 0.5 * c} />
        <feFuncG type="linear" slope={ex * c} intercept={0.5 - 0.5 * c} />
        <feFuncB type="linear" slope={ex * c} intercept={0.5 - 0.5 * c} />
      </feComponentTransfer>
      <feColorMatrix type="saturate" values={String(g.saturation)} />
      <feColorMatrix type="matrix" values={`${1 + temp + tint / 2} 0 0 0 0  0 ${1 - tint} 0 0 0  0 0 ${1 - temp + tint / 2} 0 0  0 0 0 1 0`} />
      <feComponentTransfer>
        <feFuncR type="gamma" {...ch('r')} />
        <feFuncG type="gamma" {...ch('g')} />
        <feFuncB type="gamma" {...ch('b')} />
      </feComponentTransfer>
    </filter>
  );
}

function FxFilter({id, e}: {id: string; e: Effect}) {
  if (e.type === 'glow') {
    return (
      <filter id={id} colorInterpolationFilters="sRGB" x="0" y="0" width="100%" height="100%">
        <feGaussianBlur in="SourceGraphic" stdDeviation={6 + 18 * e.amount} result="b" />
        <feComponentTransfer in="b" result="bb">
          <feFuncR type="linear" slope={0.6 + e.amount} />
          <feFuncG type="linear" slope={0.6 + e.amount} />
          <feFuncB type="linear" slope={0.6 + e.amount} />
        </feComponentTransfer>
        <feBlend in="SourceGraphic" in2="bb" mode="screen" />
      </filter>
    );
  }
  const d = (e.type === 'vhs' ? 4 : 2) + 10 * e.amount;
  return (
    <filter id={id} colorInterpolationFilters="sRGB" x="0" y="0" width="100%" height="100%">
      <feColorMatrix in="SourceGraphic" type="matrix" values="1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0" result="r" />
      <feOffset in="r" dx={d} dy="0" result="r2" />
      <feColorMatrix in="SourceGraphic" type="matrix" values="0 0 0 0 0  0 1 0 0 0  0 0 0 0 0  0 0 0 1 0" result="g" />
      <feColorMatrix in="SourceGraphic" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 1 0 0  0 0 0 1 0" result="b" />
      <feOffset in="b" dx={-d} dy="0" result="b2" />
      <feBlend in="r2" in2="g" mode="screen" result="rg" />
      <feBlend in="rg" in2="b2" mode="screen" />
    </filter>
  );
}

function Grain({amount, seed}: {amount: number; seed: number}) {
  return (
    <div style={{position: 'absolute', inset: 0, mixBlendMode: 'overlay', opacity: 0.35 + 0.5 * amount}}>
      <svg width="100%" height="100%">
        <filter id={`np-grain-${seed % 997}`}>
          <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed={seed % 997} stitchTiles="stitch" />
          <feColorMatrix type="saturate" values="0" />
        </filter>
        <rect width="100%" height="100%" filter={`url(#np-grain-${seed % 997})`} />
      </svg>
    </div>
  );
}

// ------------------------------------------------------------------ overlays
function enterExit(anim: Overlay['animation'] | undefined, lt: number, dur: number) {
  const outK = clamp((dur - lt) / 0.3);
  const inK = clamp(lt / 0.35);
  if (anim === 'none' || anim === 'typewriter' || anim === 'words' || anim === 'draw') return {opacity: anim === 'none' ? 1 : outK, transform: 'none'};
  if (anim === 'pop') return {opacity: Math.min(1, inK * 2) * outK, transform: `scale(${0.6 + 0.4 * easeOutBack(inK)})`};
  if (anim === 'slide') return {opacity: outK, transform: `translateX(${(1 - easeOutCubic(inK)) * -120}%)`};
  return {opacity: clamp(lt / 0.3) * outK, transform: 'none'};
}
function revealText(text: string, anim: Overlay['animation'], t: number): string {
  if (anim === 'typewriter') return [...text].slice(0, Math.floor(t / 0.045)).join('');
  if (anim === 'words') return text.split(/(\s+)/).slice(0, Math.floor(t / 0.18) * 2 + 1).join('');
  return text;
}

function TextOverlay({o, project, t}: {o: Overlay; project: Project; t: number}) {
  const W = project.width;
  const H = project.height;
  const u = Math.min(W, H) / 1080;
  const b = project.brand;
  const font = fontStack(o.font ?? b.font);
  const lt = t - o.start;
  const fx = enterExit(o.animation ?? (o.type === 'lowerThird' ? 'slide' : 'pop'), lt, o.end - o.start);
  const text = revealText(o.text ?? '', o.animation, lt);
  if (o.type === 'title') {
    return (
      <div style={{position: 'absolute', inset: 0, background: `linear-gradient(135deg, ${b.primary}, #0b1020)`, display: 'flex', alignItems: 'center', justifyContent: 'center', opacity: fx.opacity}}>
        <div style={{transform: fx.transform, textAlign: 'center', fontFamily: font, color: b.text, padding: 60 * u}}>
          <div style={{fontSize: (o.size ?? 96) * u, fontWeight: 700, lineHeight: 1.2}}>{text}</div>
          {o.subtitle && <div style={{fontSize: 44 * u, marginTop: 24 * u, color: b.secondary, fontWeight: 600}}>{o.subtitle}</div>}
        </div>
      </div>
    );
  }
  if (o.type === 'lowerThird') {
    return (
      <div style={{position: 'absolute', left: 70 * u, ...(H > W ? {top: H * 0.1} : {bottom: 150 * u}), transform: fx.transform, opacity: fx.opacity, fontFamily: font}}>
        <div style={{background: b.primary, color: b.text, fontSize: (o.size ?? 46) * u, fontWeight: 700, padding: `${12 * u}px ${28 * u}px`, borderLeft: `${10 * u}px solid ${b.secondary}`}}>{text}</div>
        {o.subtitle && <div style={{background: 'rgba(0,0,0,.75)', color: '#fff', fontSize: 30 * u, padding: `${8 * u}px ${28 * u}px`, display: 'inline-block'}}>{o.subtitle}</div>}
      </div>
    );
  }
  return (
    <div style={{position: 'absolute', left: `${(o.x ?? 0.5) * 100}%`, top: `${(o.y ?? 0.2) * 100}%`, transform: `translate(-50%, -50%) rotate(${o.rotation ?? 0}deg) ${fx.transform}`, opacity: fx.opacity, fontFamily: font, fontWeight: 800, fontSize: (o.size ?? 72) * u, color: o.color ?? b.text, textAlign: 'center', textShadow: '0 4px 18px rgba(0,0,0,.6)', whiteSpace: 'pre-wrap', width: 'max-content', maxWidth: W * 0.9}}>
      {text}
    </div>
  );
}

/** Motion graphics are drawn only by the optional Remotion renderer: show where they are, and why they are not drawn. */
function MotionPlaceholder({o, u}: {o: Overlay; u: number}) {
  const w = Math.max(0.3, Math.min(0.6, o.w ?? 0.3));
  return (
    <div title="Motion graphics are drawn only by the optional Remotion renderer (npm run remotion:install). ffmpeg exports leave this out." style={{position: 'absolute', left: `${(o.x ?? 0.5) * 100}%`, top: `${(o.y ?? 0.5) * 100}%`, width: `${w * 100}%`, transform: 'translate(-50%, -50%)', border: `${3 * u}px dashed rgba(255,255,255,.75)`, borderRadius: 12 * u, background: 'rgba(0,0,0,.35)', color: '#fff', fontFamily: 'Inter, sans-serif', fontSize: 40 * u, padding: `${14 * u}px ${18 * u}px`, textAlign: 'center', lineHeight: 1.3}}>
      <b>{o.type}</b>
      {o.text ? `: ${String(o.text).replace(/\*/g, '').split('\n')[0].slice(0, 40)}` : ''}
      <div style={{fontSize: 30 * u, opacity: 0.8}}>motion graphic - needs Remotion</div>
    </div>
  );
}

function Logo({a, corner, u}: {a: Asset; corner: string; u: number}) {
  const m = 40 * u;
  const pos: React.CSSProperties = {position: 'absolute', height: 90 * u, opacity: 0.9};
  if (corner.includes('t')) pos.top = m;
  else pos.bottom = m;
  if (corner.includes('l')) pos.left = m;
  else pos.right = m;
  return <img src={`/preview/${a.id}`} style={pos} alt="" />;
}

// ------------------------------------------------------------------ captions (simplified styles)
function wordsOf(c: PlacedCaption): Word[] {
  if (c.words && c.words.length) return c.words;
  const parts = c.text.split(/\s+/).filter(Boolean);
  const d = (c.srcEnd - c.srcStart) / Math.max(1, parts.length);
  return parts.map((w, i) => ({w, t0: c.srcStart + i * d, t1: c.srcStart + (i + 1) * d}));
}

function NativeCaptions({captions, style, t, u}: {captions: PlacedCaption[]; style: CaptionStyle; t: number; u: number}) {
  const c = captions.find((x) => t >= x.start && t < x.end);
  if (!c) return null;
  const preset = style.preset ?? 'classic';
  const lt = t - c.start;
  const srcT = capTlToSrc(c, t);
  const words = wordsOf(c);
  const cur = words.findIndex((w) => srcT >= w.t0 && srcT < w.t1);
  const k = style.animation === 'pop' ? easeOutBack(clamp(lt / 0.14)) : 1;
  const opacity = style.animation === 'fade' ? Math.min(1, lt / 0.15) : 1;
  const size = style.size * u;
  const upper = style.uppercase || preset === 'outline';
  const base: React.CSSProperties = {
    fontFamily: fontStack(style.font),
    fontSize: preset === 'kinetic' ? size * 1.8 : preset === 'minimal' ? size * 0.75 : size,
    fontWeight: preset === 'minimal' ? 500 : (style.weight ?? 800),
    color: style.color,
    lineHeight: 1.3,
    textTransform: upper ? 'uppercase' : 'none',
    WebkitTextStroke: preset === 'outline' ? `${Math.max(6, style.stroke) * u}px #000` : style.stroke ? `${style.stroke * u}px #000` : undefined,
    paintOrder: 'stroke fill',
    textShadow: preset === 'neon' ? `0 0 ${8 * u}px ${style.highlight}, 0 0 ${22 * u}px ${style.highlight}` : style.background ? undefined : '0 3px 12px rgba(0,0,0,.7)',
    background: (preset === 'classic' || preset === 'karaoke') && style.background ? style.background : undefined,
    padding: style.background ? `${8 * u}px ${22 * u}px` : 0,
    borderRadius: 10 * u,
  };
  let content: React.ReactNode;
  if (preset === 'minimal') content = c.text;
  else if (preset === 'kinetic') content = cur >= 0 ? <span style={{color: cur % 3 === 1 ? style.highlight : style.color}}>{words[cur].w}</span> : null;
  else
    content = words.map((w, i) => {
      if (preset === 'stagger' && srcT < w.t0) return null;
      const on = preset === 'karaoke' ? srcT >= w.t0 : i === cur;
      const chip = preset === 'box' && i === cur;
      return (
        <span key={i} style={{color: on ? (chip ? '#000' : style.highlight) : style.color, background: chip ? style.highlight : undefined, borderRadius: chip ? 0.18 * size : undefined, padding: chip ? `0 ${0.18 * size}px` : undefined, marginRight: '0.25em', display: 'inline-block'}}>
          {w.w}
        </span>
      );
    });
  if (content === null) return null;
  return (
    <div style={{position: 'absolute', left: 0, right: 0, top: `${style.y * 100}%`, display: 'flex', justifyContent: 'center', transform: `translateY(-50%) scale(${0.85 + 0.15 * k})`, opacity, pointerEvents: 'none'}}>
      <div style={{maxWidth: `${style.maxWidth * 100}%`, textAlign: 'center', ...base}}>{content}</div>
    </div>
  );
}
