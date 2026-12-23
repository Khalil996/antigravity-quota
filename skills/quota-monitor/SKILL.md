---
name: quota-monitor
description: 免 CLI 查看 Antigravity App 各模型的实时 Token 消耗、缓存命中率、5小时/24小时/7天趋势图表与自定义预算预警；安装 agy CLI 时同步查看官方剩余配额、重置倒计时与 macOS 标题栏用量胶囊。当用户询问额度消耗、Token 用量、缓存命中率、使用趋势、标题栏胶囊设置或想要打开额度监控面板时使用。
---

# Antigravity 额度与用量监控 Skill

本 Skill 配合 `antigravity-quota` 插件的 MCP App 使用，默认以 **免 CLI 模式** 直接读取 Antigravity App 本地对话日志（`transcript.jsonl`）展示实时消耗，并在检测到 `agy` CLI 时自动切换为 **双源模式**，同步展示官方剩余配额与重置倒计时。

## 使用流程

1. **打开完整可视化仪表盘（推荐）**：
   - 当用户想查看消耗面板、24 小时/7 天趋势图、各模型 Token 分布、最近活跃会话明细、配置预算/预警阈值、调整标题栏胶囊开关或在右侧辅助面板（`aux_pane` 紧凑 HUD）/左侧全局页（`global`）持续监控时，调用 MCP 工具 `open_quota_dashboard`。
2. **在对话中快速查询**：
   - 当用户仅想在当前对话中快速了解最近 5 小时 / 24 小时 / 7 天的消耗汇总与官方配额概览时，调用 `get_quota_status`。
3. **数据口径说明**：
   - **免 CLI 模式（默认启用）**：只读解析本地 `transcript.jsonl`，统计精确的新增输入 Token、缓存读取 Token（及命中率）、输出 Token、模型调用与工具调用次数，并支持自定义 5 小时 / 24 小时 Token 预算与预警阈值。
   - **官方剩余百分比与重置倒计时（可选增强）**：依赖本机安装并登录的 `agy` CLI（`agy usage --json`，需 v1.5.22+）；未登录时可提示用户在终端运行 `agy login` 或双击插件目录中的 `bin/login-quota.command`，也可前往 Antigravity App 的 **Settings > Models & Usage** 查看。BYOK（个人 API Key）模式不支持 `agy usage`。
4. **macOS 标题栏用量胶囊引导**：
   - 若用户在 macOS 上询问标题栏 5h/7day 剩余额度胶囊、模型筛选、浅色/深色外观或启动方式，可引导其打开 `open_quota_dashboard` 进入「预算与预警」开关胶囊或配置冷启动自动嵌入；推荐通过双击 `dist/Antigravity 胶囊.app` 或运行 `npm run titlebar` 启动内嵌模式。
