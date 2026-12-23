#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"
cd "${REPO_ROOT}"

REMOTE_URL="${1:-}"
COMMIT_MSG="${2:-feat: initial release of antigravity-quota plugin}"

if [[ ! -d ".git" ]]; then
  echo "初始化 Git 仓库 (main 分支)..."
  git init -b main
fi

# Ensure git user.name and user.email are configured
if [[ -z "$(git config user.name || true)" || -z "$(git config user.email || true)" ]]; then
  echo "错误：尚未配置 Git 提交身份，请先运行：" >&2
  echo '  git config --global user.name "你的名字"' >&2
  echo '  git config --global user.email "你的邮箱"' >&2
  exit 1
fi

git add -A

if ! git diff --cached --quiet; then
  echo "即将提交以下变更："
  git status -s
  git commit -m "${COMMIT_MSG}"
else
  echo "工作区无新变更需要提交。"
fi

if [[ -n "${REMOTE_URL}" ]]; then
  if git remote get-url origin >/dev/null 2>&1; then
    git remote set-url origin "${REMOTE_URL}"
  else
    git remote add origin "${REMOTE_URL}"
  fi
  echo "正在推送到 ${REMOTE_URL} (main)..."
  git push -u origin main
  echo "推送完成！"
  exit 0
fi

if git remote get-url origin >/dev/null 2>&1; then
  echo "正在推送到已配置的 origin..."
  git push -u origin main
  echo "推送完成！"
  exit 0
fi

if command -v gh >/dev/null 2>&1 && gh auth status >/dev/null 2>&1; then
  echo "检测到已登录的 GitHub CLI (gh)，你可以直接运行以下命令创建并推送仓库："
  echo "  gh repo create antigravity-quota --public --source=. --remote=origin --push"
  echo "或私有仓库："
  echo "  gh repo create antigravity-quota --private --source=. --remote=origin --push"
  exit 0
fi

echo "请传入 GitHub 仓库地址作为参数，例如："
echo "  bash bin/publish-github.sh https://github.com/<你的用户名>/<仓库名>.git"
echo "  或 SSH: bash bin/publish-github.sh git@github.com:<你的用户名>/<仓库名>.git"
exit 1
