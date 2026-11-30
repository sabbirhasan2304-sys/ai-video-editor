#!/bin/zsh
# Open-source preparation of Studio, done by OpenCode on the owner's own Claude API key.
# Owner, 30 Nov 2026: "ওইটা সম্পূর্ণ কাজ ওপেন কোডকে দিয়ে বেস্টভাবে করায় নাও, করার পরে তুমি ওইটা নিয়ে গিটহাবে পাবলিশ করো।"
cd "/Volumes/ADATA LEGEN/Video/studio-oss" || exit 1
mkdir -p logs .cache
export PATH="/Volumes/disk 2/opencode/bin:$PATH"

COMMON="Read OSS_BRIEF.md first, then README.md and package.json. OSS_BRIEF.md is the contract for this work: a private video editor becomes a public MIT open-source project that a stranger can clone and use with Claude or another MCP agent.

HARD RULES, never broken:
- Nothing private may survive: no owner name, e-mail, brand, client, project or machine path, no /Volumes/ADATA anywhere, no keys or tokens. If you find one, remove it and say so in PROGRESS.md.
- Our code is MIT. Remotion is NOT MIT (free for individuals and teams up to three, paid for larger companies) - never imply otherwise. Every bundled asset must have a recorded, redistributable licence or be deleted.
- Never claim a feature works, a benchmark exists or a platform is supported unless you actually ran it. Write what you ran and what you could not run.
- Do not invent a GitHub username, URL, website, Discord or e-mail. Use the placeholder OWNER/REPO.
- Work only inside this folder. Temporary files under ./.cache, never /tmp. Commit at the end of the phase. Never commit a secret.
- At the end of each phase: typecheck and tests must pass, and PROGRESS.md must say what is done, how it was verified, and what is left. If a rule above would have to be broken to finish, STOP and write why in PROGRESS.md instead of doing it."

run_phase () {
  local n="$1"; local model="$2"; local task="$3"
  echo "=== $n start $(date)" >> logs/oss.log
  opencode run -m "$model" "$COMMON

PHASE $n: $task" > "logs/oss-$n.log" 2>&1
  echo "=== $n end rc=$? $(date)" >> logs/oss.log
}

run_phase O1 anthropic/claude-opus-5-5 "OSS_BRIEF.md section O1. Remove every machine-specific and owner-specific thing: all paths, ports and folders come from configuration with sensible defaults (STUDIO_DATA defaults to ./studio-data beside the repo); replace the owner's brand presets in shared/presets.ts with two neutral example presets; replace setup-mac.sh with setup that works on macOS, Linux and Windows (native or WSL - state which you actually tested); check prerequisites (node, ffmpeg, optional Python/Whisper) with a clear message instead of a stack trace; first run creates what it needs and starts with no manual steps. Grep the whole tree for ADATA, the owner's name, brands and e-mail and prove in PROGRESS.md that none is left."

run_phase O2 anthropic/claude-opus-5-5 "OSS_BRIEF.md section O2 - the most important change. Make Remotion OPTIONAL so the project is genuinely free for every user: a default ffmpeg render path that needs only ffmpeg, and an optional Remotion path for motion-graphics compositions. With Remotion not installed the app must start, edit, preview and export; features that truly need it are shown unavailable with one plain line saying why and how to enable it, and nothing crashes. Do the same for Whisper: captions fall back to SRT import when no transcription backend exists. Produce one table of which feature needs which optional component. Prove it by actually running the server with Remotion absent."

run_phase O3 anthropic/claude-opus-5-5 "OSS_BRIEF.md section O3. Write LICENSE (MIT, leave the copyright holder as a clearly marked placeholder for the owner to fill - do not guess a name). Write THIRD-PARTY.md listing every runtime dependency with its licence and why it is needed, flagging anything copyleft or commercial. Audit every bundled asset (sounds, LUTs, Lottie, fonts, any sample media): keep only what is provably redistributable with its source recorded, delete the rest, and generate replacements where you can. Put a plain statement near the top of README.md about what Remotion costs larger teams."

run_phase O4 anthropic/claude-opus-5-5 "OSS_BRIEF.md section O4. Rewrite the documentation in English for a stranger: README.md (one sentence on what it is, demo, install, first edit in five minutes, connecting it to Claude Code and to other MCP clients, feature table, optional-components table, licence notes, contributing); docs/ with architecture, the versioned project-file format, the MCP tool reference, writing your own preset or effect, and troubleshooting; CONTRIBUTING.md, CODE_OF_CONDUCT.md, SECURITY.md and issue/PR templates. Add an examples/ project with a provably CC0 or ffmpeg-generated clip so that one command produces a real edited video, and make the README's demo GIFs and screenshots from that example only."

run_phase O5 anthropic/claude-opus-5-5 "OSS_BRIEF.md section O5. Tests for the server, the MCP tools and the project-file format; typecheck clean; a smoke test that renders a few seconds of video end to end and checks the output file. GitHub Actions workflows running typecheck, tests and the smoke test on Linux and macOS with ffmpeg installed. Then a final self-review against the brief: re-grep for anything private, re-check every licence claim, try the install from scratch in a temporary folder, and write release-checklist.md saying honestly what you ran, what you could not run, and what is still weak."

echo "=== OSS DONE $(date)" >> logs/oss.log
