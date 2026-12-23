# Antigravity 额度监控插件 (`antigravity-quota`)

一个用于实时查看 **Google Antigravity** 消耗与额度的原生 Antigravity MCP App 插件，支持 **免 CLI 直接监控 Antigravity App**，并可在 **对话内联视图**、**右侧辅助面板（`aux_pane`）** 与 **左侧边栏全局页（`global`）** 中打开交互式仪表盘。

## 核心功能

### 1. 免 CLI 模式（默认启用 · 直读 Antigravity App 本地日志）
- **多窗口实时消耗统计**：无需安装 `agy` CLI，直接只读解析 Antigravity App 标准本地对话日志（`~/.gemini/antigravity/brain/*/.system_generated/logs/transcript.jsonl`），统计最近 **5 小时 / 24 小时 / 7 天 / 全部** 的精确输入 Token、缓存读取 Token（及命中率）、输出 Token、模型调用与工具调用次数。
- **各模型消耗分布**：自动按模型聚合消耗占比与明细。
- **24 小时 / 7 天消耗趋势图**：交互式 SVG 堆叠柱状图，支持切换「总 Token（含缓存）」与「新增输入 + 输出」，悬停查看每小时/每日明细。
- **自定义 Token 预算与低额度预警**：可设置 5 小时 / 24 小时 Token 预算上限，结合警告/紧急阈值实时高亮提醒。
- **最近活跃会话明细**：查看近期每个会话使用的模型与 Token 消耗。

### 2. 官方剩余配额模式（可选增强 · 配合 `agy` CLI）
- 若本机已安装并登录 Antigravity CLI（`agy` v1.5.22+），插件自动启用 **双源模式**，通过官方 `agy usage --json` 同步展示各模型分组的官方剩余百分比、5 小时 / 7 天重置倒计时与历史快照折线图。

### 3. macOS 右上角用量胶囊

- 默认在 Antigravity 前台窗口的右上角显示近 **5 小时**和 **24 小时**的本地 Token 总量（含缓存）。点击胶囊展开输入、缓存、输出、命中率、模型调用次数和已配置的预算使用率。点击外部或再次点击胶囊可收起。
- 在「额度监控 → 预算与预警」里勾选或取消「在 Antigravity 右上角显示用量胶囊」，点击「保存配置」即生效。默认每 30 秒刷新，沿用仪表盘刷新间隔，展开时也会刷新。胶囊本身不调用 `agy`，官方剩余配额仍在仪表盘查看。
#### 内嵌模式（推荐）

1. 完全退出 Antigravity（⌘Q）。双击项目内的 `dist/Antigravity 胶囊.app`，也可以从项目目录执行 `npm run titlebar`。启动器依赖项目中的文件，请保留原位置，可以将它拖入 Dock 作为快捷入口。
2. 胶囊会嵌入「⋯」左边的标题栏布局。窄窗口会缩为 5 小时用量或图标，点击仍可查看两组数据。按 Esc、点击外部或再次点击胶囊收起。
3. 退出本次应用后调试管道关闭。下次从原版 Antigravity 图标启动即可恢复普通模式。如需完全隐藏胶囊，在插件设置中关闭开关。

**实现与限制**　启动器仅启动本机 `/Applications/Antigravity.app`。它通过 Electron 的 `--remote-debugging-pipe` 在本次进程中挂载控件，无需开放 TCP 调试端口或写入 `app.asar`。调试管道具有操作客户端页面的权限，请仅使用可信的本地构建。启动器从 `~/.gemini/antigravity/plugin_data/antigravity-quota` 读取配置，独立统计本地日志，仅把汇总数字交给组件。关闭显示开关会停止统计并移除控件。启动器不依赖打开仪表盘。

已在 Antigravity 2.42.0 上验证。标题栏不属于 [MCP Apps 公开扩展入口](https://antigravity.google/blog/mcp-apps-in-antigravity/)，客户端更新后可能需要调整 `src/titlebar/widget.ts` 中的定位条件。找不到目标按钮时跳过挂载。

#### 普通模式

从原版图标启动时，插件保留 macOS 悬浮窗模式。切换应用、最小化或窗口小于 540 × 300 点时自动隐藏。仅悬浮窗需要 macOS 12+ 和 Swift 编译器，可用 `npm run build:capsule` 重建。其他平台仍可使用原有仪表盘。

## 构建与安装

```bash
npm install
npm run build
npm run install:plugin
```

已安装的插件更新后，在 Antigravity 的「Plugins → Installed → Antigravity 额度监控 → MCP」中重启 `quota-monitor`，并重新打开仪表盘。

运行测试与类型检查：

```bash
npm run typecheck
npm test
```
