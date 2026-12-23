#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd -P)"
PLUGIN_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd -P)"
SERVER_ENTRY="${PLUGIN_ROOT}/dist/server.mjs"

find_node() {
  if command -v node >/dev/null 2>&1; then
    command -v node
    return 0
  fi

  local candidates=(
    "/opt/homebrew/bin/node"
    "/usr/local/bin/node"
    "${HOME}/.volta/bin/node"
    "${HOME}/.fnm/current/bin/node"
  )

  for candidate in "${candidates[@]}"; do
    if [[ -x "${candidate}" ]]; then
      echo "${candidate}"
      return 0
    fi
  done

  if [[ -d "${HOME}/.nvm/versions/node" ]]; then
    local latest_nvm
    latest_nvm="$(ls -1d "${HOME}/.nvm/versions/node"/*/bin/node 2>/dev/null | sort -V | tail -n 1 || true)"
    if [[ -n "${latest_nvm}" && -x "${latest_nvm}" ]]; then
      echo "${latest_nvm}"
      return 0
    fi
  fi

  return 1
}

NODE_BIN="$(find_node || true)"
if [[ -z "${NODE_BIN}" ]]; then
  echo "antigravity-quota: 未找到 Node.js (v20+)，请先安装 Node.js 或将其加入 PATH。" >&2
  exit 1
fi

if [[ "${1:-}" == "--titlebar" ]]; then
  shift
  if [[ -x "${PLUGIN_ROOT}/dist/titlebar-preflight" ]]; then
    "${PLUGIN_ROOT}/dist/titlebar-preflight" "$@" || {
      result="$?"
      if [[ "$result" == 10 ]]; then exit 0; fi
      exit "$result"
    }
  fi
  exec "${NODE_BIN}" "${PLUGIN_ROOT}/dist/titlebar.mjs"
fi

if [[ ! -f "${SERVER_ENTRY}" ]]; then
  echo "antigravity-quota: 未找到构建产物 ${SERVER_ENTRY}，请先在插件目录运行 npm run build。" >&2
  exit 1
fi

exec "${NODE_BIN}" "${SERVER_ENTRY}" --capsule "$@"
