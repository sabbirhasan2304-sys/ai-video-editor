# Studio — AI-agent video editor (v0.2)

নিজস্ব ভিডিও এডিটর: Remotion + ffmpeg এর উপর বানানো। Claude-এর এজেন্টরা MCP দিয়ে
"দেখে দেখে" এডিট করে, এডিটরে প্রত্যেক এজেন্টের রঙিন কার্সর লাইভ দেখা যায়, আর আপনি
নিজেও ড্র্যাগ-এন্ড-ড্রপে এডিট করতে পারেন।

```
Browser editor  ◄── WebSocket ──►  Studio server (PORT)  ◄── HTTP ──  MCP server  ◄──  Claude + agent team
(player, timeline, library,          project.json, undo,                 (eyes + hands)     cut · zoom · subs · color
 colour, captions, transcript,       ffmpeg analysis, Whisper,                              brand · mix · motion · qa
 swarm activity)                     fast ffmpeg export + Remotion
```

## Quick start

> Platform status: setup and start have been run on **macOS (Apple Silicon)** only. The Linux, WSL and
> native Windows paths are written but **not yet tested**.

You need **Node.js 22.12+** and **ffmpeg** (with ffprobe). Python + Whisper is optional (automatic captions).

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
| **Zoom** | Eased zooms onto any point, anchored to the footage (survive cuts); fast export zooms from the full 4K source |
| **Captions** | Whisper (mlx / faster / openai) Bengali with word timing; 9 styles: Classic, Karaoke, Lime Gradient, Stagger Stack, One-word, Word box, Bold outline, Neon, Minimal; SRT in/out |
| **Motion graphics** | Title card, lower third, text (fade/pop/slide/typewriter/word-by-word), **kinetic typography**, self-drawing **arrows / circles / underlines / boxes / highlighter / ✓ / ✗**, counters (Bengali digits), progress bar, subscribe button, **Lottie** (After Effects/Bodymovin, LottieFiles), image/video picture-in-picture with frame |
| **Effects** | Blur, B&W, sepia, film grain, glow, RGB split, Ken Burns, camera shake, punch-in, cinema bars, mirror, VHS; constant speed 0.25–4× |
| **Speed ramps** | Smooth eased speed curves inside a clip (0.1–16×), 7 presets (fast-forward board writing, slow-mo hit, ramp up/down, whoosh in/out, fast–slow–fast), draggable curve editor; frame-accurate; survive cuts |
| **QA** | Automatic quality check: cuts inside words, flash cuts, leftover pauses, fast/long captions, overlapping graphics, soft zooms, voice/music levels – with one-click fixes |
| **Transitions** | fade, dip, slide, wipe, zoom, whip (motion blur), flash, light leak (with handles) |
| **Colour** | Lift/Gamma/Gain wheels, exposure, contrast, saturation, temperature, tint, vignette, per-clip grades, **3D LUTs with intensity** (9 built-in incl. **Sony S-Log3 → Rec.709**, import any .cube), live waveform / vectorscope / histogram |
| **Audio** | **Enhance voice** (denoise, de-ess, compressor, presence EQ, −16 LUFS), loudness meters, music beds & 11 sound effects (generated, royalty-free), ducking under speech, export at −14 LUFS |
| **Presets** | Lecture 16:9, Reel 9:16, Feed 1:1, Ad 4:5, Cinematic + **your own presets / series templates** (format, captions, grade, LUT, brand, intro/outro graphics) |
| **Clipper** | I/O range → 🎬 Make reel (new 9:16 project with captions, zooms, graphics) |
| **Output** | MP4 export with **fast ffmpeg engine** (auto when possible) or full Remotion engine, thumbnails with kinetic titles, YouTube chapters, SRT, **batch processing** |
| **Big files** | 720p editing proxies for 4K footage (preview smooth, export from original) |
| **AI** | MCP server with 29 tools; agents in `.claude/agents`: cut, zoom, subs, color, brand, mix, motion, qa; commands `/edit-lecture` (clean class edit), `/reel-style` (learn a style from a reference reel), `/make-reels`, `/thumbnail`, `/batch-lectures` |

## Export engines

* **fast** – one ffmpeg pass for cuts, reframe, grade (same maths as the preview), LUT, zooms (zoompan from the
  4K source), dips, B&W/sepia/blur/grain/punch/cinema bars, captions (libass with HarfBuzz Bengali shaping),
  logo, progress bar, voice/music/SFX mix with ducking and loudness. Graphics (titles, kinetic text, shapes,
  B-roll, Lottie…) are rendered by Remotion **only for the seconds they are on screen** as transparent ProRes
  4444 and composited. Uses VideoToolbox (hardware) on Mac. Best for long lectures.
* **full (Remotion)** – frame-perfect render of everything (slide/wipe/whip transitions, glow, RGB split,
  speed changes, reordered/multiple clips, per-clip grades).
* **auto** picks fast whenever the edit allows it (the picker next to Export shows why if not).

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
| `STUDIO_BUNDLE_DIR` | `./.cache/remotion-bundle` | Remotion bundle cache |
| `FFMPEG`, `FFPROBE` | `ffmpeg`, `ffprobe` | programs on your PATH, or full paths |
| `PYTHON` | `python3` (`python` on Windows) | Python with a Whisper engine installed |
| `WHISPER_MODEL` | `large-v3` | Whisper model for the Python engines |
| `WHISPER_CLI`, `WHISPER_CPP_MODEL` | `whisper-cli`, `$STUDIO_DATA/models/ggml-large-v3-turbo.bin` | optional whisper.cpp engine |
| `STUDIO_ASR_SCRIPT` | – | optional custom transcription script (see `server/transcribe.py`) |
| `FAST_ENCODER` | `h264_videotoolbox` on macOS, `libx264` elsewhere | video encoder for the fast export and proxies |
| `X264_PRESET` | `fast` | x264 preset when libx264 is used |
| `STUDIO_NO_PROXIES` | – | `1` disables 720p proxies |
| `REMOTION_BROWSER` | auto-download | Chrome headless shell for Remotion |
| `RENDER_GL` | `angle` (macOS/Windows) / `swangle` (Linux) | WebGL backend (needed for LUTs) |
| `RENDER_CONCURRENCY` | auto | Remotion render threads |
| `STORYBOARD_DIR`, `STORYBOARD_PORT` | off, `3123` | optional external Remotion storyboard project |

## Layout

```
shared/    data model (types), timeline maths (speed-aware), ops (every edit), presets
remotion/  composition (preview + export), fonts, WebGL LUT, motion graphics
server/    config.mjs (all settings), prereqs.mjs, REST + WebSocket server, ffmpeg helpers, Whisper bridge, Remotion render,
           fast ffmpeg engine, built-in library (LUTs, SFX, music)
mcp/       MCP server = Claude's tools
web/       editor UI (React): timeline, inspector, library, transcript, source monitor
scripts/   setup.mjs (setup/doctor), start.mjs (npm start), privacy-scan.mjs, dev test scripts
tests/     unit + start-up tests (npm test)
.claude/   agent team + slash commands
```

Remotion is **not** MIT-licensed: it is free for individuals and for companies of up to three people; larger companies
need a paid company licence. See https://www.remotion.dev/docs/license before you use Studio at work.
