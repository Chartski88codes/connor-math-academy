#!/bin/bash
set -e
SRC_DIR="$(cd "$(dirname "$0")" && pwd)"
DEST_DIR="$HOME/Antigravity/connor-math-academy"

mkdir -p "$HOME/Antigravity"
rsync -a "$SRC_DIR/" "$DEST_DIR/" --exclude "install-to-macbook.command"

echo "✅ Installed Connor's Football Math Academy to: $DEST_DIR"
echo "Next: Open Antigravity -> File -> Open Folder (Cmd+O) -> select ~/Antigravity/connor-math-academy"
open "$HOME/Antigravity"
