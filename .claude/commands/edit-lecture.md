---
description: Clean edit of a class/lecture video – remove mistakes, retakes and pauses; clean voice, consistent colour, captions. No flashy graphics.
argument-hint: <absolute path to the lecture video> [book/course name]
---
Edit this lecture: $ARGUMENTS

Class videos are kept simple. The goal is a *perfect* lesson, not a flashy one:
mistakes, retakes, stutters and long pauses removed; clear voice; correct, consistent colour; accurate captions.
Do NOT add motion graphics, sound effects, music, zoom-punches or transitions unless I ask.

1. Studio server must be running (`npm start`; default http://127.0.0.1:4000). Create a project named after the file – use the saved series preset for this book if `library` lists one (it brings the intro/outro and brand), otherwise preset "lecture". `import_media` with addToTimeline=true.
2. If the project has no captions: `transcribe` (language "auto", or the language I named) when `capabilities` says it is available; otherwise `import_srt` if I gave an SRT file, or continue without captions and tell me.
3. Run the `cut` agent and wait for it (mistakes, retakes, pauses).
4. In parallel: `subs` (fix caption spelling), `color` (S-Log3 LUT if needed, neutral exposure/white balance), and audio: `enhance_voice` only (no music).
5. Board zooms only where the text is genuinely hard to read (`zoom` agent, max a few per lecture).
6. `qa` agent: check every cut point for jumps or cut words.
7. Report what was removed (with timestamps) and the markers left for me; export with engine "auto" (the ffmpeg renderer unless Remotion is installed and needed) if I said so.
