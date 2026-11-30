#!/usr/bin/env python3
"""Transcribe a media file with word timestamps. Prints JSON to stdout.

Tries, in order: mlx-whisper (fastest on Apple Silicon), faster-whisper, openai-whisper.
Usage: transcribe.py <file> [language] [model]
"""
import json
import sys


import os
import re
import shutil
import subprocess
import tempfile

PIPE = os.environ.get("PIPELINE_DIR", "/Volumes/ADATA LEGEN/Video Production/04-pipeline")
GGML = os.environ.get("WHISPER_CPP_MODEL", os.path.join(PIPE, "models", "ggml-large-v3-turbo.bin"))


def group_words(words, gap=0.6, max_words=12):
    """words [{start,end,word}] -> segments [{start,end,text,words}] split at pauses / punctuation."""
    segs, cur = [], []
    for w in words:
        if cur and (w["start"] - cur[-1]["end"] > gap or len(cur) >= max_words):
            segs.append(cur)
            cur = []
        cur.append(w)
        if w["word"].endswith((".", "?", "!", "।")):
            segs.append(cur)
            cur = []
    if cur:
        segs.append(cur)
    return [{"start": g[0]["start"], "end": g[-1]["end"], "text": " ".join(x["word"] for x in g), "words": g} for g in segs]


def detect_language(path, tmp):
    """Pick the caption language from the audio (user rule 2026-11-14: English video -> English subtitles,
    Bangla video -> Bangla subtitles). Whisper often mislabels Bangla as 'en' or 'hi' but with LOW confidence,
    so 'en' is accepted only when it is confident; South-Asian guesses and unsure results mean Bangla."""
    cli = shutil.which("whisper-cli") or "/opt/homebrew/bin/whisper-cli"
    if not (os.path.exists(GGML) and os.path.exists(cli)):
        return "bn"
    wav = os.path.join(tmp, "detect.wav")
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-ss", "0", "-t", "30", "-i", path, "-vn", "-ac", "1", "-ar", "16000", wav], check=True)
    r = subprocess.run([cli, "-m", GGML, "-l", "auto", "-dl", "-f", wav], capture_output=True, text=True, encoding="utf-8", errors="replace")
    m = re.search(r"auto-detected language: (\w+) \(p = ([\d.]+)\)", r.stderr + r.stdout)
    if not m:
        return "bn"
    code, prob = m.group(1), float(m.group(2))
    sys.stderr.write(f"detected language {code} p={prob:.2f}\n")
    if code == "en":
        return "en" if prob >= 0.6 else "bn"
    if code in ("bn", "hi", "as", "ur", "ne", "mr", "sa", "or", "pa"):
        return "bn"
    return code if prob >= 0.8 else "bn"


def local_transcribe(path, lang):
    tmp = tempfile.mkdtemp(prefix="studio-asr-")
    try:
        if not lang:
            lang = detect_language(path, tmp)
        bn_script = os.path.join(PIPE, "scripts", "bn_asr.py")
        if lang == "bn" and os.path.exists(bn_script):
            pre = os.path.join(tmp, "bn")
            r = subprocess.run([sys.executable, "-I", bn_script, path, pre], capture_output=True, text=True)
            if r.returncode == 0 and os.path.exists(pre + ".json"):
                chunks = json.load(open(pre + ".json", encoding="utf-8"))
                words = json.load(open(pre + ".words.json", encoding="utf-8"))
                out = []
                for c in chunks:
                    ws = [{"start": w["s"], "end": w["e"], "word": w["w"]} for w in words if c["s"] - 0.01 <= w["s"] < c["e"] + 0.01]
                    out += group_words(ws, gap=0.35, max_words=8) if ws else [{"start": c["s"], "end": c["e"], "text": c["text"].strip(), "words": []}]
                return {"engine": "bn_asr (BengaliAI whisper-medium, local)", "language": "bn", "segments": out}
        cli = shutil.which("whisper-cli") or "/opt/homebrew/bin/whisper-cli"
        if os.path.exists(GGML) and os.path.exists(cli):
            wav = os.path.join(tmp, "a.wav")
            subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", path, "-vn", "-ac", "1", "-ar", "16000", wav], check=True)
            pre = os.path.join(tmp, "w")
            subprocess.run([cli, "-m", GGML, "-l", lang or "auto", "-ml", "1", "-sow", "-oj", "-np", "-of", pre, "-f", wav],
                           capture_output=True, text=True, encoding="utf-8", errors="replace")
            if os.path.exists(pre + ".json"):
                j = json.loads(open(pre + ".json", encoding="utf-8", errors="replace").read())
                words = [{"start": t["offsets"]["from"] / 1000, "end": t["offsets"]["to"] / 1000, "word": t["text"].strip()}
                         for t in j.get("transcription", []) if t["text"].strip()]
                return {"engine": "whisper.cpp large-v3-turbo (local)", "language": lang, "segments": group_words(words)}
    except Exception as e:  # fall back to the Python Whisper engines below
        sys.stderr.write(f"local engine failed: {e}\n")
    finally:
        shutil.rmtree(tmp, ignore_errors=True)
    return None


def main():
    path = sys.argv[1]
    lang = sys.argv[2] if len(sys.argv) > 2 and sys.argv[2] != "auto" else None
    model = sys.argv[3] if len(sys.argv) > 3 else "large-v3"
    errors = []

    # Local engines first: they use models already downloaded on this Mac (ADATA drive), so nothing new is fetched.
    #  * Bangla -> bn_asr.py (BengaliAI fine-tuned Whisper-medium; far better than large-v3 on conversational Bangla)
    #  * other languages -> whisper.cpp (whisper-cli) with the local ggml large-v3-turbo model
    local = local_transcribe(path, lang)
    if local is not None:
        print(json.dumps(local, ensure_ascii=False))
        return

    try:
        import mlx_whisper  # type: ignore

        repo = model if "/" in model else f"mlx-community/whisper-{model}-mlx"
        r = mlx_whisper.transcribe(path, path_or_hf_repo=repo, language=lang, word_timestamps=True)
        out = [
            {
                "start": s["start"],
                "end": s["end"],
                "text": s["text"].strip(),
                "words": [{"start": w["start"], "end": w["end"], "word": w["word"].strip()} for w in s.get("words", [])],
            }
            for s in r["segments"]
        ]
        print(json.dumps({"engine": "mlx-whisper", "segments": out}, ensure_ascii=False))
        return
    except ImportError as e:
        errors.append(f"mlx-whisper: {e}")

    try:
        from faster_whisper import WhisperModel  # type: ignore

        m = WhisperModel(model, device="auto", compute_type="auto")
        segs, _info = m.transcribe(path, language=lang, word_timestamps=True, vad_filter=True)
        out = [
            {
                "start": s.start,
                "end": s.end,
                "text": s.text.strip(),
                "words": [{"start": w.start, "end": w.end, "word": w.word.strip()} for w in (s.words or [])],
            }
            for s in segs
        ]
        print(json.dumps({"engine": "faster-whisper", "segments": out}, ensure_ascii=False))
        return
    except ImportError as e:
        errors.append(f"faster-whisper: {e}")

    try:
        import whisper  # type: ignore

        m = whisper.load_model(model)
        r = m.transcribe(path, language=lang, word_timestamps=True)
        out = [
            {
                "start": s["start"],
                "end": s["end"],
                "text": s["text"].strip(),
                "words": [{"start": w["start"], "end": w["end"], "word": w["word"].strip()} for w in s.get("words", [])],
            }
            for s in r["segments"]
        ]
        print(json.dumps({"engine": "openai-whisper", "segments": out}, ensure_ascii=False))
        return
    except ImportError as e:
        errors.append(f"openai-whisper: {e}")

    print(json.dumps({"error": "No Whisper engine installed. On a Mac run: pip install mlx-whisper", "details": errors}))
    sys.exit(2)


if __name__ == "__main__":
    main()
