---
description: Cut short vertical reels from a lecture or raw footage in a saved reference style
argument-hint: [how many reels] [style preset name]
---
Make reels from the current Studio project: $ARGUMENTS (default 3 reels; style = the named saved preset, otherwise "reel").

1. `get_transcript` for the whole video. Pick self-contained 20–60s moments with a strong hook in the first 3s (a question, a surprising fact, a clear tip). They must make sense without context.
2. For each: `view_sheet` over the range to check framing, then `create_clip` (preset "reel", focusX where the speaker/board is, name = short hook title). Open it and apply the style preset with `presets` apply.
3. Run `cut` (tighter for reels: minDuration 0.35, padding 0.08, remove all fillers), then `motion` and `mix` in parallel following the style preset's description exactly (pacing, hook, caption preset, transitions, SFX, music), then `qa`.
4. Report each reel: timing, hook, length; export if I asked.
