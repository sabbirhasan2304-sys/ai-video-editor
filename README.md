# Studio — AI-agent video editor (v0.2)

A video editor that AI agents (Claude or any MCP client) operate through an MCP server while you watch and edit
alongside them in the browser. Each agent's cursor is shown live in the editor.

**Licence: MIT, and no paid dependency.** Studio's code is MIT ([LICENSE](LICENSE)). Everything the default install
needs is free for everyone, companies included: Node.js, ffmpeg, and npm packages under MIT, ISC, BSD, Apache-2.0 or
the SIL Open Font License (every one is listed with its licence in [THIRD-PARTY.md](THIRD-PARTY.md)). No sound, LUT,
image or font file of unclear origin is bundled.

**Remotion is an optional extra with its own, non-free licence.** Studio edits, previews and exports with its own
ffmpeg renderer, and draws every title, lower third, kinetic text, shape, counter, card and caption style with its own
built-in graphics renderer (a canvas in Node, no browser). [Remotion](https://www.remotion.dev) is needed only for
Lottie animations and a few exact looks, and it is not installed unless you run `npm run remotion:install`. Remotion
is **not** MIT and not open source: it is free for individuals and companies of up to three people; larger companies
must buy a Remotion Company License (on 30 Nov 2026: $25 per seat per month, or $0.01 per render with a $100 monthly
minimum; see https://www.remotion.dev/docs/license for current terms). See [Optional components](#optional-components).

```
Browser editor  ◄── WebSocket ──►  Studio server (PORT)  ◄── HTTP ──  MCP server  ◄──  Claude + agent team
(player, timeline, library,          project.json, undo,                 (eyes + hands)     cut · zoom · subs · color
 colour, captions, transcript,       ffmpeg analysis, Whisper,                              brand · mix · motion · qa
 swarm activity)                     ffmpeg renderer + built-in graphics
                                     renderer (+ optional Remotion)
```

## Quick start

> Platform status: setup and start have been run on **macOS (Apple Silicon)** only. The Linux, WSL and
> native Windows paths are written but **not yet tested**.

You need **Node.js 22.12+** and **ffmpeg** (with ffprobe). Everything else is optional; see
[Optional components](#optional-components).

```bash
git clone https://github.com/OWNER/REPO.git studio && cd studio
npm start            # first run: checks prerequisites, installs packages, builds the UI, creates ./studio-data
                     # then open http://127.0.0.1:4000
```

`npm run setup` (or `./setup.sh` on macOS/Linux/WSL, `setup.cmd` on Windows) does the same checks and install
without starting the server; `npm run doctor` only checks prerequisites and tells you how to fix what is missing.

Then open Claude Code in this folder (`.mcp.json` registers the `studio` MCP server):
`/edit-lecture <video>`, `/make-reels 3`, `/thumbnail`, `/batch-lectures <folder>`.

## Features

| Area | What you get |
|---|---|
| **Timeline** | Magnetic main track, split (S), trim, ripple cut of I/O range (X), drag-to-reorder, snapping (Alt = off), markers & chapters, 200-step undo, lanes: GFX (auto-stacked rows) · VIDEO · ZOOM · CAPTIONS · MUSIC · SFX |
| **Drag & drop** | Media pool → any lane (clip / B-roll / music / SFX / Lottie), effects & transitions → clips, move text/images and captions directly on the preview |
| **Source monitor** | Watch raw takes, mark IN/OUT, insert at playhead / append / use as B-roll |
| **Transcript editing** | Click a word to jump, select words and cut – the video is cut with them; one-click filler-word removal |
| **Zoom** | Eased zooms onto any point, anchored to the footage (survive cuts); the export zooms from a supersampled frame (sharp on 4K sources) |
| **Captions** | Whisper (optional: mlx / faster / openai / whisper.cpp) with word timing, or SRT import; 19 styles: Classic, Karaoke, Lime Gradient, Stagger Stack, One-word, Word box, Bold outline, Neon, Minimal, Lecture bar, Underline, Gradient, 3D shadow, Reveal, Bounce, Duo, Glass, Tag, Focus; Bengali shaped correctly; SRT in/out |
| **Motion graphics** | Drawn by the built-in renderer: title card, lower third, text (fade/pop/slide/typewriter/word-by-word), **kinetic typography**, self-drawing **arrows / circles / underlines / boxes / highlighter / ✓ / ✗**, counters (Bengali digits), progress bar, subscribe button, stat / comment / post cards, icon badges, network, growth chart, image/video picture-in-picture with frame. **Lottie** (After Effects/Bodymovin, LottieFiles) needs the optional Remotion renderer |
| **Effects** | Blur, B&W, sepia, film grain, glow, RGB split, Ken Burns, camera shake, punch-in, cinema bars, mirror, VHS; constant speed 0.25–4× |
| **Speed ramps** | Smooth eased speed curves inside a clip (0.1–16×), 7 presets (fast-forward board writing, slow-mo hit, ramp up/down, whoosh in/out, fast–slow–fast), draggable curve editor; frame-accurate; survive cuts |
| **QA** | Automatic quality check: cuts inside words, flash cuts, leftover pauses, fast/long captions, overlapping graphics, soft zooms, voice/music levels – with one-click fixes |
| **Transitions** | fade, dip, slide, wipe, zoom, whip (motion blur), flash, light leak (with handles) |
| **Colour** | Lift/Gamma/Gain wheels, exposure, contrast, saturation, temperature, tint, vignette, per-clip grades, **3D LUTs with intensity** (9 built-in incl. **Sony S-Log3 → Rec.709**, import any .cube), live waveform / vectorscope / histogram |
| **Audio** | **Enhance voice** (denoise, de-ess, compressor, presence EQ, −16 LUFS), loudness meters, music beds & 11 sound effects (generated, royalty-free), ducking under speech, export at −14 LUFS |
| **Presets** | Lecture 16:9, Reel 9:16, Feed 1:1, Ad 4:5, Cinematic + **your own presets / series templates** (format, captions, grade, LUT, brand, intro/outro graphics) |
| **Clipper** | I/O range → 🎬 Make reel (new 9:16 project with captions, zooms, graphics) |
| **Output** | MP4 export with the **ffmpeg renderer** and the built-in graphics renderer (default) or the optional Remotion engine, thumbnails with titles, YouTube chapters, SRT, **batch processing** |
| **Big files** | 720p editing proxies for 4K footage (preview smooth, export from original) |
| **AI** | MCP server with 29 tools; agents in `.claude/agents`: cut, zoom, subs, color, brand, mix, motion, qa; commands `/edit-lecture` (clean class edit), `/reel-style` (learn a style from a reference reel), `/make-reels`, `/thumbnail`, `/batch-lectures` |

## Optional components

Studio runs with Node.js and ffmpeg alone (plus the npm packages `npm install` brings, among them the canvas library
the graphics renderer draws with). This table (kept in step with `server/optional.mjs`, which the editor and the MCP
`capabilities` tool also read) says which feature needs which optional component and what happens without it:

| Feature | Needs | Without it |
|---|---|---|
| Import, cut, split, trim, reorder, undo, markers, transcript editing, silence removal, QA | nothing extra (Node.js + ffmpeg) | - |
| MP4 export: several clips, any order, speed and speed ramps, grade, LUTs, zooms, Ken Burns, effects, fades, B-roll, video picture-in-picture, logo, music, ducking, loudness | nothing extra (Node.js + ffmpeg) | - |
| Graphics in exports, drawn by the built-in renderer: title card, lower third, text animations (fade, pop, slide, typewriter, word by word), kinetic typography, shapes (arrow, circle, underline, box, highlighter, tick, cross), counters (with Bengali digits), progress bar, subscribe button, picture-in-picture frames, stat / comment / post cards, icon badges, network, growth chart | nothing extra (Node.js + ffmpeg) | - |
| Captions burned into the picture, in all 19 caption styles (Bengali shaped correctly) | nothing extra (Node.js + ffmpeg) | - |
| Editor preview: cuts, speed, reframe, grade, zooms, transitions, effects, B-roll, and the graphics and captions drawn by the same code as the export (LUTs are not shown) | nothing extra (Node.js + ffmpeg) | - |
| Agent "eyes": rendered frames, contact sheets, scopes, thumbnails | nothing extra (Node.js + ffmpeg) | - |
| Timestamps printed on contact sheets | ffmpeg built with freetype/drawtext (optional) | contact sheets have no labels |
| Lottie animations (After Effects / Bodymovin, LottieFiles) | Remotion (optional, not MIT) | shown as a labelled box in the preview, left out of exports and listed |
| Slide, wipe, zoom, whip and light-leak transitions; camera shake; the exact VHS look | Remotion (optional, not MIT) | the ffmpeg renderer uses a fade from black, grain + RGB split for VHS, and leaves out shake; the export says so |
| The "full (Remotion)" export engine, with the exact looks the ffmpeg renderer simplifies: background blur behind glass cards and glass captions, the highlighter multiplied into the picture, pop / slide / rotation of video picture-in-picture | Remotion (optional, not MIT) | the ffmpeg renderer draws glass panels without blur, the highlighter see-through, and video pictures with a fade; the export lists these |
| Frame-exact Remotion player in the editor | Remotion (optional, not MIT) | the built-in preview |
| Graphics in ffmpeg exports drawn by Remotion instead of the built-in renderer (for people who already use Remotion) | Remotion (optional, not MIT) + STUDIO_GRAPHICS=remotion | the built-in renderer draws them |
| Storyboard workspace (a separate Remotion project you point STORYBOARD_DIR at) | Remotion (optional, not MIT) | off; the Storyboard tab says how to turn it on |
| Automatic captions (speech to text) | Python + a Whisper engine (optional) | import an SRT file (editor: Import SRT button; agents: the import_srt tool) |

In the editor, a feature whose component is missing is greyed out; clicking it shows one line saying why and how to
enable it. Agents get the same line from the API and can call the `capabilities` tool. `npm run doctor` lists what is
installed.

**Remotion** (optional, not MIT - see the licence note at the top):

```bash
npm run remotion:install   # installs the pinned versions from remotion/package.json into remotion/node_modules
npm run remotion:status
npm run remotion:remove    # back to the ffmpeg-only setup
```

Restart Studio afterwards; `npm start` rebuilds the editor so it includes the Remotion preview. With Remotion
installed, ffmpeg exports still draw graphics with the built-in renderer and ask Remotion only for Lottie animations;
set `STUDIO_GRAPHICS=remotion` to have Remotion draw all graphics instead (captions stay with the built-in renderer).
Remotion renders in a headless Chrome that it downloads on first use. If that browser hangs on your system (it did on
the macOS machine this was tested on), point `REMOTION_BROWSER` at an installed Chromium-based browser.
`STUDIO_REMOTION=off` switches an installed Remotion off without removing it.

**Whisper** (optional): install Python 3 and one engine (`pip install faster-whisper`, or `mlx-whisper` on Apple
Silicon, or whisper.cpp with `WHISPER_CLI` / `WHISPER_CPP_MODEL`). Without one, import captions from an SRT file.

## Export engines

* **ffmpeg** (default, needs nothing else): one ffmpeg run renders any edit - several clips in any order, speed changes
  and speed ramps (in short constant-speed steps), per-clip grade and LUT, zooms and Ken Burns from a supersampled
  frame, effects, fades, B-roll, video picture-in-picture, logo, and the audio mix with ducking and loudness
  normalisation. Titles, lower thirds, text, kinetic typography, shapes, counters, progress bar, subscribe button,
  cards, picture frames and captions are drawn frame by frame by the **built-in graphics renderer**
  (`server/overlay`, on a canvas from [@napi-rs/canvas](https://github.com/Brooooooklyn/canvas), MIT; Bengali is
  shaped by HarfBuzz inside it) and piped into ffmpeg as raw frames. It also renders the frames agents look at. Before
  and after an export it lists anything it left out or simplified.
* **full (Remotion)** (optional): frame-exact render of everything in a headless browser, including Lottie.
* **auto** uses ffmpeg, unless Remotion is installed and ffmpeg would leave something out or simplify it.

The editor's built-in preview draws graphics and captions with the same code (`shared/overlay`) on a browser canvas.

## Configuration

Nothing is hard-coded: every path, port and program comes from environment variables, or from a `.env` /
`.env.local` file in the repository folder (copy `.env.example`). Relative paths are relative to the repository.

| Variable | Default | Purpose |
|---|---|---|
| `STUDIO_DATA` | `./studio-data` | projects, proxies, thumbnails, exports, library (created on first run) |
| `PORT` | `4000` | server port |
| `STUDIO_HOST` | `127.0.0.1` | interface the server listens on (`0.0.0.0` = your network; there is no login) |
| `STUDIO_URL` | `http://127.0.0.1:$PORT` | where the MCP server finds the Studio server |
| `WEB_PORT` | `5173` | Vite dev server port (`npm run dev`) |
| `STUDIO_TMP` | `$STUDIO_DATA/tmp` | scratch files while rendering |
| `STUDIO_BUNDLE_DIR` | `./.cache/remotion-bundle` | Remotion bundle cache (optional Remotion only) |
| `STUDIO_REMOTION` | on when installed | `off` = ignore an installed Remotion (behave as if it were not installed) |
| `STUDIO_GRAPHICS` | `builtin` | `remotion` = the optional Remotion renderer draws the graphics of ffmpeg exports (needs Remotion installed; otherwise the built-in renderer is used) |
| `FFMPEG`, `FFPROBE` | `ffmpeg`, `ffprobe` | programs on your PATH, or full paths |
| `PYTHON` | `python3` (`python` on Windows) | Python with a Whisper engine installed |
| `WHISPER_MODEL` | `large-v3` | Whisper model for the Python engines |
| `WHISPER_CLI`, `WHISPER_CPP_MODEL` | `whisper-cli`, `$STUDIO_DATA/models/ggml-large-v3-turbo.bin` | optional whisper.cpp engine |
| `STUDIO_ASR_SCRIPT` | – | optional custom transcription script (see `server/transcribe.py`) |
| `FAST_ENCODER` | `h264_videotoolbox` on macOS, `libx264` elsewhere | video encoder for the ffmpeg renderer and proxies |
| `X264_PRESET` | `fast` | x264 preset when libx264 is used |
| `STUDIO_NO_PROXIES` | – | `1` disables 720p proxies |
| `REMOTION_BROWSER` | auto-download | browser for the optional Remotion renderer |
| `RENDER_GL` | `angle` (macOS/Windows) / `swangle` (Linux) | WebGL backend (needed for LUTs) |
| `RENDER_CONCURRENCY` | auto | Remotion render threads |
| `STORYBOARD_DIR`, `STORYBOARD_PORT` | off, `3123` | optional external Remotion storyboard project |

## Layout

```
shared/    data model (types), timeline maths (speed-aware), ops (every edit), presets, fonts;
           overlay/ = the built-in graphics renderer's drawing code (graphics, 19 caption styles, animation maths),
           plain canvas 2D, used by both the export and the editor preview
remotion/  OPTIONAL Remotion renderer: own package.json, composition, motion graphics, WebGL LUT, exact preview
server/    config.mjs (all settings), prereqs.mjs, optional.mjs (optional components + feature table), REST + WebSocket
           server, ffrender.ts (ffmpeg renderer), overlay/ (built-in graphics renderer: fonts + frames piped to
           ffmpeg), render.ts (optional Remotion), ffmpeg helpers, Whisper bridge, library
mcp/       MCP server = Claude's tools
web/       editor UI (React): timeline, inspector, library, transcript, source monitor, built-in preview
scripts/   setup.mjs (setup/doctor), start.mjs (npm start), remotion.mjs (optional Remotion), typecheck.mjs,
           privacy-scan.mjs, licenses.mjs (THIRD-PARTY.md tables), no-remotion-check.ts and preview-check.ts (end-to-end checks), bangla-shaping-check.ts
           and overlay-gallery.ts (the graphics renderer), gen-icons.mjs (icon outlines from Lucide), dev test scripts
tests/     unit + start-up tests (npm test), including the Bengali shaping proof (shaping.test.ts)
.claude/   agent team + slash commands
```

## Licence

Studio is MIT-licensed ([LICENSE](LICENSE)). [THIRD-PARTY.md](THIRD-PARTY.md) lists every dependency, font and
bundled asset with its licence and why it is needed, and flags anything copyleft or commercial; `npm run licenses`
regenerates its package tables from the lock files. `npm run build` writes the licence texts of everything bundled
into the editor (including the fonts) to `dist/THIRD-PARTY-LICENSES.txt`.

The only commercial component is the **optional** Remotion renderer: it is **not** MIT-licensed, it is free for
individuals and for companies of up to three people, and larger companies need a paid Remotion licence. See
https://www.remotion.dev/docs/license before you install it for use at work. Studio works without it.
