# Progress of the open-source release

Each phase adds a section saying what was done, how it was checked, and what is still open.

## Phase O1: make it anyone's project, not one machine's

Status: **done**, with the open items listed at the end of this section.

### What changed

**One configuration module.** `server/config.mjs` is plain JavaScript with no dependencies, so the setup script can use it before `npm install`.
- Every path, port and program comes from it. The order of precedence is: environment variables, then `.env.local`, then `.env`, then the built-in defaults.
- `STUDIO_DATA` defaults to `./studio-data` beside the repository. Relative paths are resolved against the repository folder, not the current directory.
- It is used by the server, the MCP server, the Vite config, the setup and start scripts, and the developer scripts.
- `.env.example` documents every variable. The README has the same list as a table.

**Settings:**

| Variable | Default | Notes |
|---|---|---|
| `STUDIO_DATA` | `./studio-data` | |
| `PORT` | 4000 | Validated: a bad value gives a clear message instead of `NaN`. |
| `STUDIO_HOST` | `127.0.0.1` | **Behaviour change.** The server used to listen on all interfaces, and it has no login. |
| `STUDIO_URL` | `http://127.0.0.1:$PORT` | Address the MCP server uses. |
| `WEB_PORT` | 5173 | |
| `STUDIO_TMP` | `$STUDIO_DATA/tmp` | Rendering scratch files, which used to go to the OS temp folder. |
| `STUDIO_BUNDLE_DIR` | `./.cache/remotion-bundle` | |
| `FFMPEG`, `FFPROBE` | `ffmpeg`, `ffprobe` | |
| `PYTHON` | `python3` (`python` on Windows) | |
| `WHISPER_MODEL` | `large-v3` | |
| `WHISPER_CLI`, `WHISPER_CPP_MODEL` | `whisper-cli`, `$STUDIO_DATA/models/ggml-large-v3-turbo.bin` | |
| `STUDIO_ASR_SCRIPT` | none | Optional custom transcription hook. |
| `FAST_ENCODER` | `h264_videotoolbox` on macOS, `libx264` elsewhere | Now also used for the editing proxies. |
| `STUDIO_NO_PROXIES` | off | **Renamed** from `NO_PROXY`, which clashes with the standard HTTP-proxy variable. |
| `STORYBOARD_DIR`, `STORYBOARD_PORT` | off, 3123 | |

**Hard-coded values removed:**
- `localhost:4000` in the server, MCP server, Vite config, `.mcp.json`, the Remotion entry and 6 dev scripts.
- `/tmp` in the `package.json` scripts and the dev scripts. Their output now goes to `./.cache/out`.
- The OS temp folder in `media.ts`, `fastrender.ts` and the Remotion bundle.
- `/usr/bin/nice` and the macOS-only `open` in `storyboard.ts`. These now use `nice` from the PATH (skipped on Windows), and `open` / `explorer` / `xdg-open` depending on the platform.
- `/opt/homebrew/bin/whisper-cli` in `transcribe.py`.

**Presets.** The owner's ten brand-specific presets in `shared/presets.ts` were replaced with two neutral examples, `exampleTalkingHead` (9:16) and `exampleTutorial` (16:9). Each is labelled "Example: …" and has a comment explaining how to copy it. The five generic format presets (lecture, reel, square, ad, cinematic) are kept.

**Cross-platform setup and prerequisite checks:**
- `scripts/setup.mjs` uses only Node built-ins. It is reached through `npm run setup`, `./setup.sh` (macOS, Linux, WSL) or `setup.cmd` (native Windows). `npm run doctor` runs only the checks.
- `setup.sh` and `setup.cmd` check that `node` exists and print an install hint if it does not. `scripts/setup-mac.sh` was deleted.
- `server/prereqs.mjs` checks:
  - Node ≥ 22.12. This is the lowest version every dependency accepts: vite 7 needs 20.19+ and concurrently 10 needs 22+. `engines` is set in `package.json`.
  - `ffmpeg` and `ffprobe` (required).
  - The video encoder, and the libass and drawtext filters (warnings only).
  - Python and any installed Whisper engine (optional). If none is found, the message says SRT import still works.
- Every failure prints one line with a platform-specific fix (brew / apt / winget), never a stack trace.
- The server runs the required checks itself when started with `npm run server` or `npm run dev`.
- The server now prints a one-line message instead of crashing when the port is busy, the port is not allowed, or a project file is unreadable.
- A missing Python during transcription now gives a readable error that suggests SRT import.
- In the MCP server, an unreachable Studio server gives a readable error that says to start it with `npm start`.

**First run needs no manual steps.** On a fresh clone, `npm start` (`scripts/start.mjs`) does all of the following:
1. Checks prerequisites.
2. Runs `npm install` if there is no `node_modules`.
3. Creates the data folder and all its sub-folders.
4. Builds the UI when `dist/` is missing or older than the sources.
5. Starts the server.

**Optional storyboard workspace.** This used to point at a private folder on the owner's drive. It is now off unless `STORYBOARD_DIR` is set, and the UI explains how to turn it on.

**Transcription (`server/transcribe.py`).**
- Removed: the owner's pipeline folder and a private language-specific script outside the repo.
- Added: an optional, documented `STUDIO_ASR_SCRIPT` hook.
- Language detection no longer defaults to one language when unsure; it lets the engine decide.

**Contact sheets.** These no longer fail on ffmpeg builds without drawtext; the labels are simply left out. This machine's ffmpeg has no drawtext, so this was a real bug here.

**Tests (`npm test`, which runs `node --test` through tsx):** 20 tests in `tests/`:
- config defaults, overrides, path resolution and port validation
- the `.env` parser
- `ensureDataDirs`
- the prerequisite checks, including a missing ffmpeg, a missing Python and an old Node
- the presets
- the privacy scan
- 3 tests that start the real server:
  - a first run with an empty data folder creates everything and serves the API
  - a missing ffmpeg gives exit code 1 with a message and no stack trace
  - a busy port gives one clear line and exit code 1

**Privacy scan (`scripts/privacy-scan.mjs`).** It scans every file git would publish (tracked files plus untracked files that are not ignored) for:
- absolute macOS, Linux and Windows user or volume paths
- e-mail addresses
- API-key and token shapes
- private-key blocks
- every term in a local, git-ignored list, `.cache/private-terms.txt`

The list holds the owner's name in Latin and Bengali script, the username, the brand names, the drive name, the private folder names and the machine name. It is deliberately not committed, because committing it would publish the names. To use the scan elsewhere, set `PRIVATE_TERMS_FILE`.

### Private things found and removed

None of them are spelled out here, so this file does not leak them again.

| File | What was there | Fix |
|---|---|---|
| `README.md` (quick start) | Path on the owner's external drive | Rewritten with no path |
| `scripts/setup-mac.sh` | Same drive path | File deleted |
| `server/storyboard.ts` | Default path to the owner's private production folder and pipeline sub-folders | Now `STORYBOARD_DIR`, off by default |
| `server/transcribe.py` | Default to the owner's pipeline folder, a private ASR script, a Homebrew path, and a comment naming the drive | Removed |
| `web/MediaPool.tsx` | Placeholder with the drive path | Now `/path/to/video.mp4` |
| `web/StoryboardPane.tsx` | Error text naming the drive and private folders | Generic English message |
| `shared/presets.ts` | Comment naming the owner's two brands; ten presets made for that work, one named after the owner's private style label | Replaced by two neutral examples |
| `mcp/index.ts`, `remotion/Composition.tsx` | The same style label in the description of the "tag" caption preset | Now "sticker tags" |
| `scripts/fast-test.ts` | The owner's full name (Bengali script) as lower-third text | "Alex Example / Instructor" |
| `opencode.json`, `run-oss.sh`, `OSS_BRIEF.md` | The drive path (tooling files for this release work) | Removed from git and git-ignored; see open items |

No keys, tokens or e-mail addresses were found.

### How it was verified (all on this machine: macOS 27, Apple Silicon, Node 24.13, Homebrew ffmpeg 9.0.2, Python 3.9 without Whisper)

**Checks:**
- `npx tsc --noEmit` exits 0. `tsconfig.json` now also checks `scripts/`, `tests/`, `vite.config.ts` and the `.mjs` files.
- `npm test`: 20 of 20 pass.

**Fresh-clone simulation.** I copied exactly the publishable files (`git ls-files --cached --others --exclude-standard`) into `./.cache/fresh` and ran `PORT=4123 npm start` there:
- The run installed packages, built the UI, created `studio-data/` with all its sub-folders, created "My first project" and started the server.
- `GET /api/projects` returned the project and `GET /` returned 200.

**Real edit on that fresh copy.** Through the HTTP API:
- I imported a 20 s clip generated by ffmpeg (`testsrc2` with a sine tone).
- I cut out 4 s, changed the grade and added a zoom.
- I exported with the fast ffmpeg engine. `ffprobe` confirmed h264 1920×1080 with aac audio, 16.0 s long.

**MCP smoke (`scripts/mcp-smoke.ts`) against that server.** `studio_overview`, `view_sheet`, the edits, `announce` and `create_clip` worked. `view_frame` failed; see open items.

**Other runs:**
- `npm run dev` with `PORT=4125` and `WEB_PORT=5199`: Vite answered 200, and `/api/projects` worked through its proxy.
- `./setup.sh`: completed. `./setup.sh` with no `node` on the PATH printed the install hint and exited 1. `FFMPEG=nope node scripts/setup.mjs --check` printed `[FAIL]` lines with fixes and exited 1.

**Grep of the whole folder** (excluding only `node_modules/`, `.git/` and `.cache/`) for every private term (case-insensitive, whole word), plus `/Volumes/`, `/Users/` and e-mail patterns:
- The only matches are in `run-oss.sh`, `OSS_BRIEF.md`, `opencode.json` and `logs/oss-O1.log`. All four are git-ignored local files used to run this release work.
- `node scripts/privacy-scan.mjs` over all 82 publishable files reports "Nothing found".

### Not tested / could not run
- **Linux, WSL and native Windows were not run.** This machine has no Docker, VM or Windows. The scripts are written for them (`setup.sh` is POSIX `sh`, `setup.cmd` is for cmd, and there are win32 branches for `npm.cmd`, `python`, `explorer` and the `remotion.cmd` shell). The README says only macOS has been tested. O5's CI is the first real test on Linux.
- **Remotion rendering does not work on this machine.** `view_frame` and the Remotion export engine time out with "Timed out after 30000ms while setting up the headless browser".
  - I reproduced the **same failure on the untouched original code** (`git archive HEAD`, same `node_modules`), so this phase did not cause it.
  - The headless shell was downloaded (`node_modules/.remotion/chrome-headless-shell`).
  - This is left for O2, which makes Remotion optional anyway.
- Whisper transcription was not exercised, because no engine is installed here. Only the "no engine" and "no Python" paths are tested.
- Old Node versions were only tested by passing a fake version to the check (unit test). Only Node 24 is installed.

### Open items for later phases and for the owner
1. **The git history must not be published.** The first commit ("clean copy of the private project") and the brief commit still contain the drive paths, the brand names and the owner's name. The brief says the public history starts fresh. Publish from a new orphan branch or repository with one squashed commit. I did not rewrite history here, because each phase is meant to add a commit.
2. **Delete the local tooling files before publishing**, after O5: `OSS_BRIEF.md`, `run-oss.sh`, `opencode.json` and `logs/`. They are no longer tracked and are in `.gitignore`. I could not delete them yet, because the running release pipeline reads them.
3. `.cache/private-terms.txt` is local and ignored. Keep it while the phases run so the privacy test checks the names; delete it with `.cache/` at the end.
4. ~~O2: make Remotion optional and investigate the headless-browser timeout above.~~ Done in O2, see below.
5. O3: notes, the review UI and the storyboard code credit ideas from "VideoHub (MIT)". O3 should record this in `THIRD-PARTY.md`, including whether any code was copied.
6. O4: these still need an English rewrite and a check of their claims:
   - The README intro and feature table. They are still the old text, partly Bengali, and claims such as "29 tools" have not been checked.
   - The Storyboard pane UI text.
   - The agent and command prompts in `.claude/`, which assume Bengali lectures (for example, the subs agent defaults to `bn`).
7. This Homebrew ffmpeg has no libass or drawtext. `npm run doctor` reports this, but O4's troubleshooting docs should mention it.

## Phase O2: free for everyone - Remotion becomes optional

Status: **done**. The open items are listed at the end of this section.

### What changed

**Remotion is no longer installed by default.**
- The six Remotion packages were removed from the root `package.json`, and `package-lock.json` was regenerated. `npm install` installed 124 fewer packages, and a fresh install now has no `remotion` or `@remotion/*` anywhere in `node_modules`.
- `@remotion/media-utils` was not used, so it was dropped.
- The packages now live in `remotion/package.json`, pinned to exact versions (4.0.543, `lottie-web` 5.13.0). `remotion/package-lock.json` is committed.
- `npm run remotion:install` installs them into `remotion/node_modules`. It uses `--legacy-peer-deps` so that React still comes from the main install and there is only one copy of React.
- `npm run remotion:status` reports whether Remotion is installed.
- `npm run remotion:remove` deletes `remotion/node_modules` and the headless browser that Remotion downloads into `node_modules/.remotion`.
- Each of these commands prints the licence line: Remotion is not MIT; it is free for individuals and companies of up to three people, and paid above that.
- `STUDIO_REMOTION=off` makes an installed Remotion behave as if it were absent.

**Nothing outside `remotion/` imports Remotion at load time.** A test enforces this.
- `server/render.ts` loads `@remotion/bundler` and `@remotion/renderer` only when a feature asks for them, using `createRequire` anchored at `remotion/package.json`. When Remotion is absent it throws `RemotionUnavailable`, which the API returns as HTTP 409 with one line that says why and how to enable it.
- The editor gets the Remotion player through a Vite virtual module (`virtual:remotion-preview`). It resolves to `remotion/Preview.tsx` only when Remotion was installed at build time; otherwise it is a stub.
- The build writes `dist/build-info.json`. `npm start` rebuilds the editor UI when Remotion has been installed or removed since the last build.
- Font data moved to `shared/fonts.ts` and the `@font-face` imports to `shared/fontfaces.ts`, because the editor used to import them from `remotion/`.
- `npm run typecheck` (`scripts/typecheck.mjs`) checks the core with `tsconfig.json`, which excludes `remotion/`. It checks `remotion/` with `tsconfig.remotion.json` only when Remotion is installed.

**New default renderer: `server/ffrender.ts`.** It replaces `fastrender.ts` and needs only ffmpeg. One ffmpeg run renders any timeline window.

The old fast path refused much of this. The new renderer handles:
- any number of clips, in any order;
- constant speed changes, using `setpts` and chained `atempo`;
- speed ramps, cut into up to 40 short constant-speed steps (sound is muted where the speed is not about 1×, as in the Remotion composition);
- a grade and LUT per clip;
- images on the main track;
- ranged exports and output scaling;
- picture and video picture-in-picture, B-roll, and title-card backgrounds.

Other details:
- Neighbouring pieces of the same clip are still read with one `select`, so a long lecture with hundreds of silence cuts stays a single decode, as before.
- Zooms, punch-in and Ken Burns use `zoompan` on a frame supersampled up to 2×.
- Effects:
  - drawn natively: bw, sepia, blur, grain, RGB split, glow, mirror, letterbox;
  - approximated: VHS (grain plus RGB split);
  - left out: shake.
- Transitions:
  - dip, and fade on the first clip, are drawn as fades from black; flash is a fade from white;
  - slide, wipe, zoom, whip, leak, and fade between clips are approximated as a fade from black, and the plan lists them.
- Captions and text titles (title, lower third, text) are drawn by libass when ffmpeg has it.
  - Without libass, captions go into the MP4 as a `mov_text` subtitle track plus an `.srt` file beside the export.
  - The ASS script uses timeline times. The window is shifted with `setpts` around the `ass` filter, so a fade that started before the window is drawn at the right point.
- Motion graphics (kinetic, shape, counter, lottie, subscribe, stat, comment, post, icons, network, growth):
  - when Remotion is installed, Remotion renders them for the seconds they are on screen, and they are laid over the picture (as before);
  - when it is not, they are left out.
- `planFfmpeg()` lists in advance what will be **left out** and what will be **simplified**:
  - The editor shows this next to Export (for example "2 will be left out").
  - The export job returns the same lists (`omitted`, `approximated`), and the activity log repeats them.
  - `GET /api/export/engine` returns the plan.
- Engines:
  - `ffmpeg` (alias `fast`);
  - `remotion`, which returns a one-line 409 when Remotion is not installed;
  - `auto`, which uses ffmpeg unless Remotion is installed and ffmpeg would leave something out or simplify it.

**The agents' "eyes" work without Remotion.** Rendered frames (`/api/frame` and the MCP `view_frame`), scopes, thumbnails and review-note grabs now use `ffmpegStill` (a one-frame ffmpeg render).
- When Remotion is installed, Studio tries it first. If Remotion fails, Studio logs one line and uses ffmpeg from then on.
- Thumbnail titles are kinetic text with Remotion, and plain libass text without it. With neither, the title is left out and the response says so in `note`.

**Built-in preview: `web/NativePreview.tsx`.** It uses no Remotion. The browser's own video and audio elements are kept in sync with a clock, so it handles:
- cuts and clips in any order;
- speed and speed ramps (through `playbackRate`);
- the enhanced voice track;
- music and sound effects, with fades and ducking;
- B-roll and picture-in-picture video.

It draws with CSS and SVG:
- the grade (the same SVG filter maths as the composition), zooms, every transition and effect;
- captions in simplified styles;
- title, lower third and text overlays;
- pictures, progress bars, vignette and logo.

Known limits, shown in a badge on the monitor:
- LUTs are not shown.
- Motion graphics appear as dashed boxes labelled "needs Remotion".

When Remotion is installed, the frame-exact Remotion player is used instead, and a toggle switches between the two.

**Whisper is optional in the same way.**
- `detectWhisper()` in `prereqs.mjs` finds Python plus mlx-whisper, faster-whisper, openai-whisper, whisper.cpp, or a custom `STUDIO_ASR_SCRIPT`. It is cached for a minute and re-checked before each transcription.
- With no transcription backend:
  - `POST /api/transcribe` returns a one-line 409 that points to SRT import.
  - The "Auto captions" button is greyed out; clicking it shows that line.
  - A new **Import SRT** file button sits next to it.
  - The MCP `import_srt` tool now also accepts a file path.
- The batch pipeline already skipped captions with a message.

**One feature table.** `FEATURES` in `server/optional.mjs` says which feature needs which optional component and what happens without it:
- `README.md` contains the identical table under "Optional components", and a test keeps the two in step.
- `GET /api/capabilities` serves the table with what is available on this machine.
- The new MCP tool `capabilities` returns it in short form.
- `npm run doctor` also lists Remotion.
- The README's top section now says plainly that Studio needs only Node.js and ffmpeg, and what Remotion costs larger companies.

**How unavailable features are shown.**
- In the editor, motion-graphic buttons (Quick GFX, Add at playhead, and Lottie from the media pool or the timeline) are greyed out when Remotion is absent. Clicking one shows one line: why, and `npm run remotion:install`. A note above the list says the same.
- The engine menu shows "Remotion (not installed)".
- The MCP instructions and the `motion` agent prompt tell agents to call `capabilities` and to use title, lower third, text, image and B-roll when Remotion is absent.

**Bug fixed on the way.** Media, previews, clean audio, LUTs and note pictures returned 404 when their path contained a folder starting with a dot, such as `.cache` or a clone inside `~/.something`. Express `sendFile` ignores dot-folders by default; these calls now pass `dotfiles: 'allow'`. This affected the Remotion preview before O2 too.

### How it was verified (same machine as O1: macOS, Apple Silicon, Node 24.13, Homebrew ffmpeg 9.0.2 without libass or drawtext, Python 3.9 without Whisper)

**Basic checks.**
- `npm run typecheck` exits 0 with Remotion absent (core only) and with Remotion installed (core plus `remotion/`).
- `npm test`: 30 of 30 pass, with Remotion absent and with it installed. There are 10 new tests:
  - `tests/optional.test.ts`:
    - Remotion detection: absent, installed, switched off;
    - no Remotion in the root `package.json`, and no Remotion imports outside `remotion/`;
    - the README table matches `FEATURES`;
    - the ffmpeg plan with and without Remotion and libass.
  - `tests/ffrender.test.ts`, on generated media:
    - pieces cover the main track exactly with a reorder, a speed change and a ramp;
    - the filter graph;
    - the ASS output;
    - a full render with ffprobe checks of duration, codec and size;
    - a ranged render;
    - three single frames.
  - `tests/server-no-remotion.test.ts` starts the real server with Remotion off:
    - capabilities;
    - import and edit, including a shape;
    - SRT import;
    - a rendered JPEG frame;
    - the one-line 409 for `engine: remotion` and for `transcribe`;
    - an ffmpeg export of the right length, whose job lists the shape as left out.

**Proof with Remotion absent, on a fresh copy.** I copied exactly the publishable files to `./.cache/fresh-o2`.
- `PORT=4140 npm start` ran `npm install`. 234 packages were installed, none of them Remotion.
- It built the UI (`build-info.json`: `remotionPreview: false`) and started.
- The server printed `renderer: ffmpeg. Remotion is not installed (it is optional); to enable it: npm run remotion:install, then restart Studio`.
- `npm run typecheck` and `npm test` (30 of 30) also pass inside that copy.

Against that server:
- **`scripts/no-remotion-check.ts`: 22 of 22 checks pass.** The edit:
  - imports two generated clips of different sizes and frame rates, a picture and music;
  - cuts, splits and reorders;
  - sets 2× speed on one clip and a speed ramp on another;
  - adds a zoom, a project grade, a per-clip grade and a LUT;
  - adds bw, mirror and glow effects, and dip and slide transitions;
  - adds title, lower-third, text and kinetic overlays;
  - adds a picture, B-roll, a progress bar, ducked music, a logo and SRT captions.

  The checks:
  - Four rendered frames, a contact sheet, a scope and a thumbnail come back.
  - The plan lists the kinetic graphic as left out.
  - The `remotion` engine and `transcribe` are refused with one line each.
  - The full export is h264 1280×720 with aac and a `mov_text` subtitle track plus an `.srt`. It is 15.49 s long, matching the timeline exactly.
  - A ranged export of 2–5 s is 3.00 s.
- I looked at frames from the export. The zoom, picture, logo, progress bar and vignette are right. The mirror, the dip and the glow fall only on their own clips. The 2× and ramped clips show the expected source timecodes.
- **`scripts/preview-check.ts` drove the real editor in headless Brave through the DevTools protocol, without extra packages: all checks pass.**
  - The editor loads and uses the built-in preview.
  - "Auto captions" is shown as unavailable, with its line.
  - Import SRT is offered.
  - The engine menu says "Remotion (not installed)".
  - Space plays: a video element plays and the timecode moves from 00:00.00 to 00:02.50.
  - Space pauses: the timecode stops.
  - There are no page errors.
  - The same checks pass against `npm run dev` (Vite on port 5199, proxying to the server).
  - In the screenshots the video, mirror, zoom, captions, lower third, picture, logo, progress bar and the "needs Remotion" placeholder are all visible.
- **`scripts/mcp-smoke.ts`** (now also calling `capabilities`, `import_srt` and `transcribe`) works through the real MCP server.
  - `view_frame` now returns an image. It failed in O1 because it needed Remotion.
  - `transcribe` returns the one-line error.

**The libass path.** I downloaded an ffmpeg 7.1 build that has libass, from the `imageio-ffmpeg` wheel, into `./.cache`, and pointed `FFMPEG` at it.
- The same 22 checks pass, now with "captions burned in, no subtitle track".
- The title card, lower third, text and captions are visible in the export frames.
- A bug was found and fixed on this path: titles and lower thirds were invisible in single frames and windows that start after the overlay. The ASS script now keeps timeline times and the window is shifted with `setpts`.

**The Remotion path, with `npm run remotion:install`.**
- Install took 37 s and added 168 packages to `remotion/node_modules`.
- The Remotion typecheck passes.
- The editor build includes a separate 797 kB Remotion preview chunk, and the browser check confirms the Remotion player is used.
- Remotion's own downloaded headless shell (Chromium 158) hangs on this machine, even for `--dump-dom about:blank`. With `REMOTION_BROWSER` pointing at the installed Brave browser:
  - a Remotion still rendered;
  - a full `remotion` engine export finished (15.49 s);
  - an ffmpeg export with Remotion-rendered graphics finished, with the kinetic text visible.
- With the shell hanging, frames fell back to ffmpeg after one logged line, as designed.
- Afterwards I ran `npm run remotion:remove`, so this working copy is back to the default (no Remotion). Typecheck and tests pass again in that state.

**Privacy.** `node scripts/privacy-scan.mjs` scanned 102 publishable files and reported "Nothing found". No private term, path, key or e-mail was added in this phase.

### Not verified / could not run
- **Linux, WSL and Windows were not run.** As in O1, `ffrender.ts` escapes Windows paths for filter options, but this has not been run on Windows.
- **The headless shell hang was diagnosed, not fixed.** On this machine Remotion's own headless shell hangs. This looks like a problem with this OS and that browser build, and is outside our code. The README now explains `REMOTION_BROWSER`. Remotion rendering with its default browser was therefore not verified here.
- **Audio playback in the built-in preview** was checked only through the media elements' state (they play and seek). The audio was not listened to, because the headless browser was muted.
- **Real Whisper transcription** was not run, because no engine is installed. Only the "unavailable" paths were tested.
- **Long footage** (an hour-long lecture with hundreds of cuts) was not rendered in this phase. Only clips of up to 20 s were. The single-`select` design is the same as the old fast path, but its speed on long files was not measured.

### Open items
1. **Colour differs between the renderers.** In a side-by-side frame from the same project (teal-orange LUT at 60% plus a grade), the Remotion export looks lighter and more saturated than the ffmpeg export. The ffmpeg maths is the same as the old fast path. Which one matches the intended look was not investigated (the WebGL LUT versus `lut3d`, or the order of grade and LUT).
2. **The built-in preview does not show LUTs** and simplifies caption animations. The monitor badge and the feature table both say so. `remotion/lut.tsx` has a WebGL LUT shader that could be ported to the built-in preview later.
3. **Some UI text is still in Bengali** (for example the comment and note buttons on the monitor, the Storyboard pane, and the default overlay texts). This is left for O4's English pass.
4. **`dist/` built while Remotion was installed contains the Remotion preview chunk.** `npm start` rebuilds automatically when Remotion is installed or removed, but a plain `npm run build` follows whatever is installed at that moment. This is documented in `vite.config.ts`.
5. **Cleanup.** The test media, renders, browser profile, libass ffmpeg and fresh copy made for this phase were deleted from `./.cache` afterwards. `.cache/private-terms.txt` was kept, as O1 requires.
