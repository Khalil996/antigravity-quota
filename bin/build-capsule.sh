#!/usr/bin/env bash
set -euo pipefail

[[ "$(uname -s)" == Darwin ]] || exit 0
if ! xcrun --find swiftc >/dev/null 2>&1; then
  echo '未找到 Swift 编译器，跳过 macOS 胶囊。可安装 Xcode 命令行工具后重新构建。' >&2
  exit 0
fi
mkdir -p dist
# Replace atomically so rebuilding does not overwrite a running executable.
tmp="$(mktemp -d dist/.capsule.XXXXXX)"
trap 'rm -rf "$tmp"' EXIT
xcrun swiftc -O -target "$(uname -m)-apple-macos12.0" src/macos/QuotaCapsule.swift -o "$tmp/quota-capsule"
mv "$tmp/quota-capsule" dist/quota-capsule
