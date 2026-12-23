# 更新日志 (Changelog)

## v1.1.0 (2026-12-23)

### 新增功能
- **免构建跨平台分发与自动发版**：新增 `npm run package`（`bin/package-plugin.sh`）与 `.github/workflows/release.yml`，推送 `v*` Tag 自动打包零依赖插件包（`antigravity-quota.zip`）并发布至 GitHub Releases；`mcp_config.json` 改为直接通过 `node` 启动单文件服务端，兼容 macOS / Windows / Linux。
- **macOS 标题栏用量胶囊**：在 Antigravity 标题栏「⋯」左侧内嵌显示 5h / 7day 官方剩余百分比（多模型组取最低值），支持宽/中/窄三档自适应布局与低额度预警配色。
- **胶囊展开监控面板**：支持按模型筛选（「全部模型」合并官方分组与近 7 天本地日志模型）、一键切换浅色/深色主题并持久化外观偏好，内置「实时监控」「用量统计」「调用明细（近 7 天最多 60 条）」「控制中心」四个视图。
- **标题栏启动器与自动嵌入**：新增 `dist/Antigravity 胶囊.app` 与 `npm run titlebar` 手动启动入口，支持在设置中可选开启冷启动自动重开嵌入；新增 `bin/login-quota.command` 快捷登录脚本。

### 优化与修复
- **通过严格插件校验**：缩短 MCP 服务名为 `quota` 以满足 `agy plugin validate --strict` 工具名前缀长度限制，修复软链接安装模式下服务端入口判断问题，并补充 Windows `agy.exe`/`agy.cmd` 自动探测。
- **移除 macOS 独立悬浮窗**：统一采用标题栏内嵌胶囊，清理悬浮窗相关构建脚本与原生代码，简化构建流程。
- **子路径页面持续挂载**：修复在对话子路径（如 `/conversation/...`、`/chat?...`）下标题栏胶囊未持续挂载的问题。
- **文档全面更新**：完善 `README.md`、`skills/quota-monitor/SKILL.md` 及插件清单说明，补齐配置项、环境变量、启动方式与常见问题。

## v1.0.0 (2026-12-23)

- 初始发布 `antigravity-quota` 插件：支持免 CLI 本地对话日志解析、5h/24h/7d/全部多窗口统计、24h/7d 堆叠趋势图、自定义 Token 预算与预警、紧凑 HUD 视图以及 `agy` CLI 官方配额双源监控。
