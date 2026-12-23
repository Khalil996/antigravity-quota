---
name: quota-monitor
description: 免 CLI 查看 Antigravity App 各模型的实时 Token 消耗、缓存命中率、5小时/24小时/7天趋势图表与自定义预算预警；安装 agy CLI 时同步查看官方剩余配额与重置倒计时。当用户询问额度消耗、Token 用量、缓存命中率、使用趋势或想要打开额度监控面板时使用。
---

# Antigravity 额度与用量监控 Skill

本 Skill 配合 `antigravity-quota` 插件的 MCP App 使用，默认以 **免 CLI 模式** 直接读取 Antigravity App 本地对话日志（`transcript.jsonl`）展示实时消耗，并在检测到 `agy` CLI 时同步展示官方剩余配额。

## 使用流程

1. **打开完整可视化仪表盘（推荐）**：
   - 当用户想查看消耗面板、24 小时/7 天趋势图、各模型 Token 分布、配置预算/预警阈值或在右侧辅助面板持续监控时，调用 MCP 工具 `open_quota_dashboard`。
2. **在对话中快速查询**：
   - 当用户仅想在当前对话中快速了解最近 5 小时/24 小时的消耗汇总时，调用 `get_quota_status`。
3. **口径说明**：
   - **免 CLI 模式（默认启用）**：实时统计 Antigravity App 产生的精确输入 Token、缓存读取 Token（及命中率）、输出 Token、模型调用与工具调用次数，支持自定义 5 小时/24 小时 Token 预算预警。
   - **官方剩余百分比与服务端重置倒计时**：属于可选增强视图，需要本机安装并登录 `agy` CLI（`agy usage --json`），或直接前往 Antigravity App 的 **Settings > Models & Usage** 查看。
