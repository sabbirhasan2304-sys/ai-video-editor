---
description: Process a folder of lecture videos – fast automatic first pass, then agent polish
argument-hint: <folder or list of video paths> [preset name]
---
Batch-edit these lectures: $ARGUMENTS

1. List the video files (mp4/mov) in the folder. Start the `batch` tool with all paths and the preset (default "lecture", or the saved series preset if one exists in `library`). Steps: enhance, silence, transcribe, export=false.
2. Poll `batch_status` every ~30s until done. Report errors.
3. For each created project (open it with `projects` → open): run the `zoom`, `subs` and `motion` agents in parallel (lecture style), then `qa`.
4. Export each with `export_video` and finish with a table: lecture, length before/after, cuts, zooms, export path.
