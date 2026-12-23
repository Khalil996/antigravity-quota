#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PLUGIN_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"
TARGET_DIR="${HOME}/.gemini/config/plugins"
TARGET_LINK="${TARGET_DIR}/antigravity-quota"

if [[ ! -f "${PLUGIN_ROOT}/dist/server.mjs" || ! -f "${PLUGIN_ROOT}/dist/dashboard.html" ]]; then
  echo "未找到构建产物，正在执行 npm run build ..."
  (cd "${PLUGIN_ROOT}" && npm run build)
elif [[ "$(uname -s)" == Darwin && ! -f "${PLUGIN_ROOT}/dist/titlebar.mjs" ]]; then
  (cd "${PLUGIN_ROOT}" && npm run build:titlebar)
fi

mkdir -p "${TARGET_DIR}"

if [[ -L "${TARGET_LINK}" ]]; then
  rm "${TARGET_LINK}"
elif [[ -e "${TARGET_LINK}" ]]; then
  echo "目标路径已存在且不是符号链接：${TARGET_LINK}" >&2
  echo "请手动备份或移除后再重新运行安装脚本。" >&2
  exit 1
fi

ln -s "${PLUGIN_ROOT}" "${TARGET_LINK}"
echo "已安装插件软链接：${TARGET_LINK} -> ${PLUGIN_ROOT}"
echo "提示：MCP Server 和 UI 入口将在 Antigravity 加载插件后生效；如侧边栏未立即出现，可刷新或重启 Antigravity App。"
