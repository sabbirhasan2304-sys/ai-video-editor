// Server-side rendering with Remotion: full exports and single "what the viewer sees" stills.
import path from 'node:path';
import fs from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {bundle} from '@remotion/bundler';
import {renderMedia, renderStill, selectComposition} from '@remotion/renderer';
import type {Project} from '../shared/types';
import {run, FFMPEG} from './media';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let bundlePromise: Promise<string> | null = null;

export function getBundle(): Promise<string> {
  if (!bundlePromise) {
    bundlePromise = bundle({entryPoint: path.join(root, 'remotion/index.ts'), onProgress: () => undefined}).catch((e) => {
      bundlePromise = null;
      throw e;
    });
  }
  return bundlePromise;
}

const browserExecutable = process.env.REMOTION_BROWSER || null;
const concurrency = process.env.RENDER_CONCURRENCY ? Number(process.env.RENDER_CONCURRENCY) : null;
// WebGL is needed for LUTs. 'angle' works on macOS; headless Linux needs 'swangle'.
const chromiumOptions = {gl: (process.env.RENDER_GL ?? (process.platform === 'linux' ? 'swangle' : 'angle')) as 'angle' | 'swangle'};

async function comp(project: Project, mediaBase: string) {
  const serveUrl = await getBundle();
  const inputProps = {project, mediaBase};
  const composition = await selectComposition({serveUrl, id: 'Studio', inputProps, browserExecutable, chromiumOptions});
  return {serveUrl, inputProps, composition};
}

/** Render the frame at `time` exactly as it will look in the export (grade, zoom, captions, overlays). */
export async function still(project: Project, mediaBase: string, time: number, scale = 0.5): Promise<Buffer> {
  const {serveUrl, inputProps, composition} = await comp(project, mediaBase);
  const frame = Math.min(composition.durationInFrames - 1, Math.max(0, Math.round(time * project.fps)));
  const res = await renderStill({serveUrl, composition, inputProps, frame, imageFormat: 'jpeg', jpegQuality: 88, scale, output: null, browserExecutable, chromiumOptions});
  return res.buffer as Buffer;
}

export interface ExportOptions {
  output: string;
  start?: number;
  end?: number;
  crf?: number;
  normalizeAudio?: boolean; // EBU R128 loudness normalisation to -14 LUFS (YouTube/Facebook)
  scale?: number;
}

export async function exportVideo(project: Project, mediaBase: string, opts: ExportOptions, onProgress: (p: number, stage: string) => void): Promise<string> {
  const {serveUrl, inputProps, composition} = await comp(project, mediaBase);
  const fps = project.fps;
  const frameRange: [number, number] | null =
    opts.start !== undefined || opts.end !== undefined
      ? [Math.max(0, Math.round((opts.start ?? 0) * fps)), Math.min(composition.durationInFrames - 1, Math.round((opts.end ?? Infinity) * fps) - 1)]
      : null;
  await fs.mkdir(path.dirname(opts.output), {recursive: true});
  const raw = opts.normalizeAudio ? opts.output.replace(/\.mp4$/, '.raw.mp4') : opts.output;
  await renderMedia({
    serveUrl,
    composition,
    inputProps,
    codec: 'h264',
    crf: opts.crf ?? 18,
    outputLocation: raw,
    frameRange,
    scale: opts.scale ?? 1,
    browserExecutable,
    chromiumOptions,
    concurrency,
    onProgress: ({progress}) => onProgress(progress * (opts.normalizeAudio ? 0.9 : 1), 'rendering'),
  });
  if (opts.normalizeAudio) {
    onProgress(0.92, 'normalizing audio');
    // two-pass loudnorm: measure, then apply linearly (single-pass undershoots, e.g. -15.6 instead of -14)
    let af = 'loudnorm=I=-14:TP=-1.5:LRA=11';
    try {
      const {spawnSync} = await import('node:child_process');
      const m = spawnSync(FFMPEG, ['-hide_banner', '-i', raw, '-af', 'loudnorm=I=-14:TP=-1.5:LRA=11:print_format=json', '-f', 'null', '-'], {encoding: 'utf8'}).stderr;
      const j = JSON.parse(m.slice(m.lastIndexOf('{'), m.lastIndexOf('}') + 1));
      af += `:measured_I=${j.input_i}:measured_TP=${j.input_tp}:measured_LRA=${j.input_lra}:measured_thresh=${j.input_thresh}:offset=${j.target_offset}:linear=true`;
    } catch {
      /* fall back to single pass */
    }
    await run(FFMPEG, ['-y', '-v', 'error', '-i', raw, '-c:v', 'copy', '-af', af, '-c:a', 'aac', '-b:a', '192k', opts.output]);
    await fs.rm(raw, {force: true});
  }
  onProgress(1, 'done');
  return opts.output;
}
