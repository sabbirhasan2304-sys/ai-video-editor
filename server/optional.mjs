// Optional components: what is installed, and which feature needs which component.
//
// Studio needs only Node.js and ffmpeg. Everything below is optional, and the editor works without it:
//   - Remotion (NOT MIT: free for individuals and companies of up to three people, paid above that) renders the
//     motion-graphics templates. It lives in remotion/node_modules and is installed only by `npm run remotion:install`.
//   - Python with a Whisper engine makes automatic captions. Without it, captions come from an imported SRT file.
//   - An ffmpeg build with libass burns captions and text titles into the picture.
//
// Plain JavaScript without dependencies so setup, doctor and the server can all use it.
import fs from 'node:fs';
import path from 'node:path';

export const REMOTION_ENABLE = 'npm run remotion:install, then restart Studio';
export const REMOTION_LICENCE = 'Remotion is not MIT-licensed: it is free for individuals and companies of up to three people; larger companies need a paid licence (https://www.remotion.dev/docs/license).';
export const WHISPER_ENABLE = 'install Python 3 and a Whisper engine (pip install faster-whisper, or mlx-whisper on Apple Silicon), then restart Studio';
export const LIBASS_ENABLE = 'use an ffmpeg build with libass (most full builds have it; check with: ffmpeg -filters | grep ass)';

/** Packages the optional renderer needs, relative to remotion/node_modules. */
export const REMOTION_PACKAGES = ['remotion', '@remotion/renderer', '@remotion/bundler', '@remotion/player', '@remotion/lottie'];

/**
 * Is the optional Remotion renderer installed (in remotion/node_modules) and switched on?
 * @param {{root: string, remotionDisabled?: boolean}} cfg
 */
export function remotionStatus(cfg) {
  const dir = path.join(cfg.root, 'remotion', 'node_modules');
  const missing = REMOTION_PACKAGES.filter((p) => !fs.existsSync(path.join(dir, p, 'package.json')));
  const installed = missing.length === 0;
  let version = '';
  if (installed) {
    try {
      version = JSON.parse(fs.readFileSync(path.join(dir, 'remotion', 'package.json'), 'utf8')).version ?? '';
    } catch {
      /* unreadable package.json: treat as installed without a version */
    }
  }
  const disabled = installed && !!cfg.remotionDisabled;
  const available = installed && !disabled;
  const reason = available ? '' : disabled ? 'Remotion is installed but switched off with STUDIO_REMOTION=off' : 'Remotion is not installed (it is optional)';
  return {installed, available, disabled, version, reason, enable: disabled ? 'remove STUDIO_REMOTION=off and restart Studio' : REMOTION_ENABLE};
}

/**
 * The feature table: which feature needs which optional component, and what happens without it.
 * README.md shows the same table (tests/optional.test.ts keeps them in step).
 * needs: 'ffmpeg' = only the required programs; otherwise the optional component.
 * @type {{feature: string, needs: 'ffmpeg' | 'remotion' | 'whisper' | 'libass' | 'drawtext', without: string}[]}
 */
export const FEATURES = [
  {feature: 'Import, cut, split, trim, reorder, undo, markers, transcript editing, silence removal, QA', needs: 'ffmpeg', without: '-'},
  {feature: 'Editor preview: cuts, speed, reframe, grade, zooms, transitions, effects, captions, text titles, pictures, B-roll (LUTs are not shown)', needs: 'ffmpeg', without: '-'},
  {feature: 'MP4 export: several clips, any order, speed and speed ramps, grade, LUTs, zooms, effects, fades, pictures, B-roll, logo, progress bar, music, ducking, loudness', needs: 'ffmpeg', without: '-'},
  {feature: 'Agent "eyes": rendered frames, contact sheets, scopes, thumbnails', needs: 'ffmpeg', without: '-'},
  {feature: 'Captions and text titles (title, lower third, text) burned into the picture', needs: 'libass', without: 'captions go into the MP4 as a subtitle track and an .srt file; text titles are left out and listed'},
  {feature: 'Timestamps printed on contact sheets', needs: 'drawtext', without: 'contact sheets have no labels'},
  {feature: 'Motion-graphics templates: kinetic text, shapes, counters, Lottie, stat / comment / post cards, icon badges, network, growth chart, subscribe button', needs: 'remotion', without: 'shown as labelled boxes in the preview, left out of ffmpeg exports and listed'},
  {feature: 'Slide, wipe, zoom, whip and light-leak transitions; camera shake; the exact VHS look', needs: 'remotion', without: 'the ffmpeg renderer uses a fade from black, grain + RGB split for VHS, and leaves out shake; the export says so'},
  {feature: 'The 10 newer caption styles (lectureBar, underline, gradient, shadow3d, reveal, bounce, duo, glass, tag, focus); picture-in-picture frames (rounded corners, border, shadow)', needs: 'remotion', without: 'ffmpeg exports draw those captions as the classic word highlight and pictures as plain rectangles'},
  {feature: 'Frame-exact preview of everything; the "full (Remotion)" export engine', needs: 'remotion', without: 'the built-in preview and the ffmpeg renderer'},
  {feature: 'Storyboard workspace (a separate Remotion project you point STORYBOARD_DIR at)', needs: 'remotion', without: 'off; the Storyboard tab says how to turn it on'},
  {feature: 'Automatic captions (speech to text)', needs: 'whisper', without: 'import an SRT file (editor: Import SRT button; agents: the import_srt tool)'},
];

export const COMPONENTS = {
  ffmpeg: {label: 'nothing extra (Node.js + ffmpeg)', enable: ''},
  remotion: {label: 'Remotion (optional, not MIT)', enable: REMOTION_ENABLE},
  whisper: {label: 'Python + a Whisper engine (optional)', enable: WHISPER_ENABLE},
  libass: {label: 'ffmpeg built with libass (optional)', enable: LIBASS_ENABLE},
  drawtext: {label: 'ffmpeg built with freetype/drawtext (optional)', enable: 'use an ffmpeg build with freetype'},
};

/** The feature table as Markdown (README.md contains exactly this). */
export function featureTableMarkdown() {
  const rows = FEATURES.map((f) => `| ${f.feature} | ${COMPONENTS[f.needs].label} | ${f.without} |`);
  return ['| Feature | Needs | Without it |', '|---|---|---|', ...rows].join('\n');
}
