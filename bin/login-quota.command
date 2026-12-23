#!/bin/bash
set -eu
cd "$HOME"
agy="$HOME/.gemini/antigravity/plugin_data/antigravity-quota/bin/agy"
if [[ ! -x "$agy" ]]; then
  agy="$(command -v agy || true)"
fi
if [[ ! -x "$agy" ]]; then
  echo '请先安装 Google Antigravity CLI。'
  exit 1
fi
"$agy" login
echo '完成后请回到 Antigravity，点击用量胶囊右上角的刷新按钮。'
