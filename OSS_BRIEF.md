# Open-source release brief — Studio

The owner (30 November 2026):

> "আমাদের যে ভিডিও এডিট করার যে সিস্টেমটা আমরা বানাইছি ওইটার আরও অ্যাডভান্স করে ওপেন সোর্স করে গিটহাবের ভিতরে
> আপলোড করতে পারো পাবলিক ইউজের জন্য, ওপেন সোর্স করার জন্য MIT, তো ইউজাররা যেন ওটা ইউজ করে তারা ক্লড অথবা
> অন্যান্য এর সাথে ব্যবহার করে ভিডিও এডিট করতে পারে।"

This folder is a **clean copy** of a working private project. It becomes a public MIT repository that a
stranger can clone and use to edit video with Claude or any other MCP-capable AI agent.

Judge every decision by one question: **a developer who has never seen this clones it on a fresh
machine — can they produce an edited video within fifteen minutes, without asking anyone?**

## The hard rules

1. **Nothing private may survive.** No owner name, e-mail, brand, client, project or machine path. No
   `/Volumes/ADATA …` anywhere. No keys, tokens or credentials — not even placeholders that look real.
   The git history here starts fresh; never import the old history.
2. **MIT for our code, and tell the truth about everything else.** Remotion is **not** MIT: it is free
   for individuals and teams of up to three people, and costs money for larger companies
   (remotion.dev/docs/license). Every bundled sound, LUT, Lottie, font and image must be checked and
   either kept with its licence recorded or removed. If a licence cannot be established, remove the file.
3. **Never claim something works that you have not run.** No invented benchmarks, no "trusted by",
   no screenshots of features that do not exist.
4. Work only inside this folder. Temporary files in `./.cache` (git-ignored), never `/tmp`.
5. Commit at the end of each phase. Never commit a secret.

## What to build

### O1 — Make it anyone's project, not one machine's
- Every path, port and folder comes from configuration with a sensible default; `STUDIO_DATA` defaults to
  `./studio-data` beside the repo. Nothing hard-coded.
- Replace the owner's brand presets in `shared/presets.ts` with two neutral example presets that show the
  format without naming anyone.
- Setup that works on **macOS, Linux and Windows** (native or WSL — state which, and test what you can).
  Replace the single `setup-mac.sh` with a cross-platform path, and check prerequisites with a clear
  message instead of a stack trace (`node`, `ffmpeg`, optional Python for Whisper).
- First run must create what it needs and start; no manual folder-making.

### O2 — Free for everyone: Remotion becomes optional
This is the most important change. Today the editor needs Remotion, which many users must pay for.
- Split rendering into two paths: a **default ffmpeg path** that needs nothing but ffmpeg, and an
  **optional Remotion path** for the motion-graphics compositions.
- With Remotion absent, the app starts, edits, previews and exports; features that genuinely need it are
  shown as unavailable with one plain line saying why and how to enable it. Nothing crashes.
- The same for Whisper: captions degrade to "import an SRT" when no transcription backend is installed.
- Document exactly which features need which optional component, in one table.

### O3 — Licence audit
- `LICENSE` (MIT, copyright holder left for the owner to fill — ask, do not guess a name).
- `THIRD-PARTY.md`: every runtime dependency, its licence, and why it is needed. Flag anything
  copyleft or commercial.
- Audit every bundled asset (sounds, LUTs, Lottie files, fonts, sample media). Keep only what is
  provably redistributable (CC0 / public domain / an explicit permissive licence) and record the source
  of each. Delete the rest and generate replacements where you can.
- `README` says plainly, near the top, what Remotion costs for larger teams.

### O4 — Documentation a stranger can follow (English)
- `README.md`: one sentence on what it is, an animated demo, install, "your first edit in 5 minutes",
  how to connect it to Claude Code and to other MCP clients, a feature table, the optional-components
  table, licence notes, and how to contribute.
- `docs/`: architecture (server, MCP, web, renderers), the project-file format with a version number,
  the MCP tool reference, writing your own preset/effect, and troubleshooting.
- `CONTRIBUTING.md`, `CODE_OF_CONDUCT.md`, `SECURITY.md`, issue and pull-request templates.
- An `examples/` project with a short clip that is provably CC0, so `npm run example` produces a real
  edited video. If you cannot find a clip you may generate one with ffmpeg.
- Demo GIFs/screenshots made from that example, not from the owner's footage.

### O5 — Proof it works
- Tests for the server, the MCP tools and the project-file format; typecheck clean.
- A smoke test that renders a few seconds of video end to end and checks the output file.
- GitHub Actions: typecheck, tests and the smoke test on Linux and macOS. ffmpeg installed in CI.
- A `release-checklist.md` you fill in honestly: what you ran, what you could not run, what is still weak.

## Name and links
The product is called **Studio**. The GitHub repository name and URL are **not decided yet** — use the
placeholder `OWNER/REPO` wherever a link is needed, in one place that is easy to replace. Do not invent a
GitHub username, website, Discord or e-mail address.

## Done means
A stranger on a clean machine can clone, install, start, run the example, and edit a video with an AI
agent; every licence is recorded; tests and CI pass; nothing private remains; and `release-checklist.md`
says truthfully what was verified.
