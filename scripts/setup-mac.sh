#!/usr/bin/env bash
# One-time setup of Studio on a Mac (Apple Silicon).
#   bash scripts/setup-mac.sh "/Volumes/ADATA/Video Production/studio-data"
# Installs: ffmpeg + node (Homebrew), mlx-whisper (Bengali captions), npm packages,
# registers the MCP server with Claude Code. Safe to run again.
set -euo pipefail
cd "$(dirname "$0")/.."
DATA_DIR="${1:-$HOME/StudioData}"

if ! command -v brew >/dev/null; then
  echo "Homebrew is needed: https://brew.sh" && exit 1
fi
command -v ffmpeg >/dev/null || brew install ffmpeg
command -v node >/dev/null || brew install node

# Whisper for Bengali captions – mlx-whisper is the fastest on Apple Silicon
if ! python3 -c "import mlx_whisper" 2>/dev/null; then
  python3 -m pip install --user mlx-whisper || pip3 install mlx-whisper
fi

npm install

mkdir -p "$DATA_DIR"
cat > .env.local <<EOF
STUDIO_DATA="$DATA_DIR"
EOF

# make the studio tools available to Claude Code from anywhere (project scope works automatically via .mcp.json)
if command -v claude >/dev/null; then
  claude mcp add studio --scope user -- npx tsx "$PWD/mcp/index.ts" 2>/dev/null || true
fi

echo
echo "✅ Studio is ready."
echo "   Start:   STUDIO_DATA=\"$DATA_DIR\" npm start      → http://localhost:4000"
echo "   Claude:  open Claude Code in $(pwd) and try  /edit-lecture <video path>"
echo "   First caption run downloads the Whisper large-v3 model (~3 GB) once."
