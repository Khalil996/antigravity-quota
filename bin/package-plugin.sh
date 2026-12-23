#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd -P)"
PLUGIN_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd -P)"
cd "${PLUGIN_ROOT}"

if [[ "${1:-}" != "--skip-build" ]]; then
  npm run build:ui
  npm run build:server
  npm run build:titlebar-js
fi

VERSION="$(node -e "const fs=require('fs'); console.log(JSON.parse(fs.readFileSync('plugin.json','utf8')).version)")"
NAME="$(node -e "const fs=require('fs'); console.log(JSON.parse(fs.readFileSync('plugin.json','utf8')).name)")"

STAGE_ROOT="$(mktemp -d)"
trap 'rm -rf "${STAGE_ROOT}"' EXIT

BUNDLE_DIR="${STAGE_ROOT}/${NAME}"
mkdir -p \
  "${BUNDLE_DIR}/assets" \
  "${BUNDLE_DIR}/bin" \
  "${BUNDLE_DIR}/dist" \
  "${BUNDLE_DIR}/skills/quota-monitor" \
  "${BUNDLE_DIR}/src/macos"

cp plugin.json mcp_config.json README.md CHANGELOG.md LICENSE "${BUNDLE_DIR}/"
cp assets/logo.svg "${BUNDLE_DIR}/assets/"
cp skills/quota-monitor/SKILL.md "${BUNDLE_DIR}/skills/quota-monitor/"
cp dist/server.mjs dist/dashboard.html dist/titlebar.mjs dist/titlebar-widget.js "${BUNDLE_DIR}/dist/"
cp bin/start-server.sh bin/build-launcher.sh bin/login-quota.command "${BUNDLE_DIR}/bin/"
cp src/macos/TitlebarPreflight.swift "${BUNDLE_DIR}/src/macos/"

chmod +x \
  "${BUNDLE_DIR}/bin/start-server.sh" \
  "${BUNDLE_DIR}/bin/build-launcher.sh" \
  "${BUNDLE_DIR}/bin/login-quota.command"

mkdir -p "${PLUGIN_ROOT}/release"
VERSIONED_ZIP="${PLUGIN_ROOT}/release/${NAME}-v${VERSION}.zip"
LATEST_ZIP="${PLUGIN_ROOT}/release/${NAME}.zip"
rm -f "${VERSIONED_ZIP}" "${LATEST_ZIP}"

(
  cd "${STAGE_ROOT}"
  zip -rq "${VERSIONED_ZIP}" "${NAME}"
)
cp "${VERSIONED_ZIP}" "${LATEST_ZIP}"

echo "已生成插件发布包："
echo "  - ${VERSIONED_ZIP}"
echo "  - ${LATEST_ZIP}"
