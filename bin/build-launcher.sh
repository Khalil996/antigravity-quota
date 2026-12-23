#!/usr/bin/env bash
set -euo pipefail
[[ "$(uname -s)" == Darwin ]] || exit 0
cd "$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd -P)"
contents="dist/Antigravity 胶囊.app/Contents"
mkdir -p "$contents/MacOS" "$contents/Resources"
cat > "$contents/Info.plist" <<'PLIST'
<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0">
<dict>
  <key>CFBundleExecutable</key><string>QuotaTitlebar</string>
  <key>CFBundleName</key><string>Antigravity 胶囊</string>
  <key>CFBundleIdentifier</key><string>local.antigravity-quota.titlebar</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleVersion</key><string>1</string>
  <key>CFBundleIconFile</key><string>Quota.icns</string>
  <key>LSUIElement</key><true/>
</dict>
</plist>
PLIST
sips -s format icns assets/logo.svg --out "$contents/Resources/Quota.icns" >/dev/null
cat > "$contents/MacOS/QuotaTitlebar" <<'SCRIPT'
#!/usr/bin/env bash
set -eu
root="$(cd "$(dirname "$0")/../../../.." && pwd -P)"
exec /bin/bash "$root/bin/start-server.sh" --titlebar "$@"
SCRIPT
chmod +x "$contents/MacOS/QuotaTitlebar"

if xcrun --find swiftc >/dev/null 2>&1; then
  xcrun swiftc -target "$(uname -m)-apple-macos12.0" src/macos/TitlebarPreflight.swift -o dist/titlebar-preflight
fi
