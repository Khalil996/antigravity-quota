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

- 胶囊显示 **5h 和 7day 官方剩余百分比**。多个模型组共存时，每个窗口单独取最低值。点击展开紧凑面板，查看各组的剩余进度条与重置倒计时。低额度颜色沿用仪表盘预警阈值。
- 左上角「全部模型」合并官方分组中的模型与近 7 天日志中的模型。选择模型会筛选面板，组内共享官方额度，不会更改对话所用的模型。右上角可一键切换浅色或深色，「控制中心」可恢复跟随系统。外观偏好保存在插件配置中。
- 「实时监控」显示官方额度和近 5 小时本地用量。「用量统计」对比 5 小时和 7 天本地日志。「调用明细」从近 7 天最近 60 次调用中筛选，展开单条可查看 Token 构成与工具调用数。
- 剩余百分比来自 [Google 官方 CLI](https://antigravity.google/docs/cli/commands/usage/) 的 `agy usage --json`。需要先完成 `agy login`，也可双击 `bin/login-quota.command`。支持系统路径、设置中指定的路径和插件数据目录下的 `bin/agy`。未登录或缺少某个窗口时显示「—」，不会根据 Token 数或预算推算官方余额。
- 在「额度监控 → 预算与预警」中开关胶囊和设置刷新间隔。默认每 30 秒刷新，展开时也会刷新。点击外部或再次点击胶囊可收起。

#### 直接打开原版 Antigravity

安装并启用插件后，直接从原版图标启动。插件在 MCP 初始化后自动显示胶囊，无需手动打开仪表盘或启动器。默认使用 macOS 悬浮窗，切到其他应用或最小化时会隐藏。插件及设置保存在应用包外，客户端更新后只要仍加载该插件，就会再次启动。

如需让胶囊随标题栏一起排版，可在「额度监控 → 预算与预警」勾选「启动原版时自动重开一次，嵌入标题栏」并保存。**重开可能中断任务**，因此此选项默认关闭。它在下次原版冷启动或客户端更新重启时生效，修改配置不会立即重开。自动模式仅在确认本地桌面客户端、启动未超过 45 秒且尚未连接时请求一次正常退出。等待退出最多 12 秒，不强制结束进程，不处理未保存提示。

内嵌组件挂在「⋯」左边。窄窗口会紧凑显示两组用量，空间不足时缩成图标。若客户端更新导致无法挂载，或连接状态过期，自动显示悬浮胶囊。内嵌恢复后会收起悬浮窗。关闭显示开关会隐藏两种胶囊。

#### 可选的手动内嵌入口

希望避免启动时重开一次，可直接双击 `dist/Antigravity 胶囊.app` 或运行 `npm run titlebar`。已连接时返回原窗口，普通模式下会询问是否正常重开。启动器依赖项目中的文件，请保留原位置。

**实现与限制**　内嵌模式在本机 `/Applications/Antigravity.app` 使用 Electron 的 `--remote-debugging-pipe`。它不开放 TCP 调试端口，不改写 `app.asar`。该管道具有操作页面的权限，请仅使用可信的本地构建。配置位于 `~/.gemini/antigravity/plugin_data/antigravity-quota`。启动器仅将额度、模型名、调用时间及用量统计交给组件，不传递对话正文或工具参数，在 `~/Library/Caches/local.antigravity-quota.titlebar` 记录进程标识、连接状态及防重复启动标记。

已在 Antigravity 2.42.0 和 2.43.0 上验证标题栏位置。标题栏不属于 [MCP Apps 公开扩展入口](https://antigravity.google/blog/mcp-apps-in-antigravity/)，客户端改版后可能需要调整 `src/titlebar/widget.ts`。自动启动和悬浮窗需要 macOS 12+ 和 Swift 编译器。其他平台仍可使用原有仪表盘。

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
