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
4. O2: make Remotion optional and investigate the headless-browser timeout above.
5. O3: notes, the review UI and the storyboard code credit ideas from "VideoHub (MIT)". O3 should record this in `THIRD-PARTY.md`, including whether any code was copied.
6. O4: these still need an English rewrite and a check of their claims:
   - The README intro and feature table. They are still the old text, partly Bengali, and claims such as "29 tools" have not been checked.
   - The Storyboard pane UI text.
   - The agent and command prompts in `.claude/`, which assume Bengali lectures (for example, the subs agent defaults to `bn`).
7. This Homebrew ffmpeg has no libass or drawtext. `npm run doctor` reports this, but O4's troubleshooting docs should mention it.
