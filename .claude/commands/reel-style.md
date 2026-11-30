---
description: Learn an editing style from a reference reel and save it as a reusable preset
argument-hint: <path to reference video> <style name>
---
Study this reference reel and turn its editing style into a Studio preset: $ARGUMENTS

1. Create a scratch project "ref – <style name>" (preset "reel") and `import_media` the reference with addToTimeline=true.
2. Look at it the way an editor would:
   - `view_sheet` over the whole video (3–4 sheets of 12 frames) and `view_frame` on key moments
   - `find_scenes` (threshold 0.25) → cut pacing: average shot length, where cuts land
   - `transcribe` (if available, see `capabilities`) → how much text is on screen vs. spoken, hook in the first 2–3s
   - `measure_loudness` → music level / energy
3. Write a style spec (keep it concrete): format; pacing (avg seconds per cut, speed ramps); hook (kinetic text? words, size, font look, position); captions (closest preset: karaoke/lime/stagger/kinetic/box/outline/neon, size, position, colours, uppercase); colour look (closest LUT + intensity, contrast, grain); transitions (which, how often); zoom/punch-in frequency; graphics (shapes, counters, emojis, B-roll style, PiP frame); SFX (whoosh on cuts? pops on text? risers?); music energy; ending (CTA, subscribe).
4. Build that look on the scratch project (caption style, LUT/grade, brand colours/font, intro hook + CTA graphics) and `presets` save it as "<style name>" with the spec as description.
5. Show me 3 `view_frame` renders next to the matching reference frames and list anything the editor can't reproduce yet.
