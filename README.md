# Antigravity 额度监控插件 (`antigravity-quota`)

一个面向 **Google Antigravity** 的原生 MCP App 插件，支持 **免 CLI 实时监控 Antigravity App 本地消耗**、**官方 `agy` CLI 剩余配额同步** 以及 **macOS 标题栏用量胶囊**。仪表盘支持在 **对话内联视图**、**右侧辅助面板（`aux_pane`）** 与 **左侧边栏全局页（`global`）** 中打开，并会在窄视图下自动切换紧凑 HUD 模式。

---

## 核心功能

### 1. 免 CLI 本地监控（默认启用 · 直读 Antigravity App 日志）

- **多窗口精确统计**：无需安装 `agy` CLI，直接只读解析 Antigravity App 标准本地对话日志（`~/.gemini/antigravity/brain/*/.system_generated/logs/transcript.jsonl`），内置基于文件修改时间与大小的缓存机制，统计最近 **5 小时 / 24 小时 / 7 天 / 全部累计** 的：
  - 总 Token（含缓存）与非缓存 Token（新增输入 + 输出）
  - 新增输入（Fresh Input）、缓存读取（Cache Read）及 Prompt 缓存命中率
  - 模型输出（Output）、模型调用次数、工具调用次数与活跃会话数
- **各模型消耗分布**：按模型自动聚合消耗占比、调用次数、缓存命中率、Token 构成与最近活跃时间。
- **24 小时 / 7 天消耗趋势图**：交互式 SVG 堆叠柱状图，支持切换「近 24 小时（按小时）/ 近 7 天（按天）」以及「总 Token（含缓存）/ 新增输入 + 输出」，悬停可查看各时段明细。
- **自定义 Token 预算与低额度预警**：支持分别配置 5 小时与 24 小时 Token 预算上限（百万/M 单位，内置常用快捷预设），结合警告阈值（默认 `<= 25%`）与紧急阈值（默认 `<= 10%`）实时高亮提醒。
- **最近活跃会话明细**：展示最近 15 个活跃会话的使用模型、调用次数与 Token 构成。

### 2. 官方剩余配额模式（可选增强 · 配合 `agy` CLI）

- **双源自动融合**：当本机安装并登录 Antigravity CLI（`agy` v1.5.22+）时，插件自动切换为 **双源模式（App + agy）**，通过官方 `agy usage --json` 同步展示各模型分组的剩余百分比、5 小时 / 7 天重置倒计时、方案信息与 AI Credits（如有）。
- **历史快照趋势图与变更表**：本地自动持久化配额快照（数据变化或每 5 分钟去重记录，默认最多保留 500 条），提供 `6h / 24h / 7d / 全部` 折线图，支持切换「已消耗 % / 剩余 %」、点击图例筛选序列，并可一键清空历史快照。
- **自动路径探测与便捷登录**：自动按顺序查找设置中的自定义路径、环境变量 `AGY_BIN`、系统 `PATH`、插件数据目录下的 `bin/agy` 以及常见安装路径（`~/.local/bin`、`~/.gemini/antigravity/bin`、`~/.antigravity/bin`、Homebrew 等）。未登录时可在终端运行 `agy login`，或直接双击 `bin/login-quota.command`。
- **说明**：`agy usage` 仅支持 Antigravity 订阅或 Workspace 计划；个人 Gemini API Key（BYOK）的用量请前往 Google AI Studio 查看。

### 3. 多入口交互式仪表盘

- **多视图入口**：支持在对话中内联渲染、固定在右侧辅助面板（`aux_pane`）持续监控，或通过左侧边栏全局页（`global`）全屏查看。
- **紧凑 HUD 与完整视图**：当面板宽度 `<= 540px` 时自动切换为紧凑 HUD 模式（展示核心 Token 构成条、迷你趋势图、官方配额条与 Top 模型列表），也可点击顶部按钮手动切换「紧凑 / 完整」。
- **一键发送摘要**：在支持消息回传的宿主环境中，可一键将当前时间窗口的用量摘要发送至对话。

### 4. macOS 标题栏用量胶囊

- **标题栏原生内嵌**：胶囊挂载在 Antigravity 标题栏右上角「⋯」按钮左侧（并在对话子路径页面持续保持挂载），实时显示 **5h 与 7day 官方剩余百分比**；多个模型组共存时，各窗口分别取最低值，低额度配色沿用仪表盘预警阈值。
- **三档自适应宽度**：宽窗口（`>= 710px`）完整展示指标与箭头；中等窗口（`490px–709px`）紧凑展示两组百分比；窄窗口（`< 490px`）自动收起为图标。
- **点击展开紧凑监控面板**：支持点击外部、再次点击胶囊或按 `Esc` 收起，展开时自动刷新，包含四个标签页与顶部工具栏：
  - **模型筛选（左上角「全部模型」）**：合并官方分组模型与近 7 天本地日志模型；选择模型仅筛选当前面板内容（组内共享官方额度），不会改变对话所选模型。
  - **一键切换主题与手动刷新（右上角）**：快速切换浅色 / 深色模式（或在「控制中心」恢复跟随系统），外观偏好自动保存至插件配置。
  - **实时监控**：展示各模型组的 5h / 7day 剩余进度条与重置倒计时，以及近 5 小时本地调用数、Token 总量与缓存命中率。
  - **用量统计**：对比近 5 小时与近 7 天本地日志消耗（总量、新增输入、缓存读取、输出、模型调用、工具调用、缓存命中率）及近 7 天模型分布。
  - **调用明细**：展示近 7 天最近 60 条本地调用记录（支持按模型筛选），点击单条可展开查看缓存读取、新增输入、模型输出与工具调用数。
  - **控制中心**：切换面板外观（跟随系统 / 浅色 / 深色）、独立开关「显示重置倒计时」与「显示近 5 小时本地用量」，并展示当前预警阈值。
- **数据口径**：剩余百分比直接来自 [Google 官方 CLI](https://antigravity.google/docs/cli/commands/usage/) 的 `agy usage --json`。未登录或缺少某个窗口时显示 `—`，不会根据本地 Token 数或预算推算官方余额。
- **开关与刷新**：在仪表盘「预算与预警」中开关「在 Antigravity 右上角显示用量胶囊」并设置自动刷新间隔（默认每 30 秒，支持关闭或设为 15s / 30s / 60s / 300s）。

#### 标题栏胶囊启动方式

- **手动启动（推荐）**：直接双击 `dist/Antigravity 胶囊.app` 或在项目目录运行 `npm run titlebar`。若当前窗口已连接则直接激活原窗口；若以普通模式运行则会弹窗询问是否正常重开 Antigravity。启动器依赖项目目录内的构建文件，请保留项目原位置。
- **打开原版时自动嵌入（可选）**：在「额度监控 → 预算与预警」中勾选「启动原版时自动重开一次，嵌入标题栏」并保存（默认关闭，因**重开可能中断进行中的任务**）。该选项在下次冷启动原版或客户端更新重启时生效，修改配置不会立即重开当前窗口。自动模式仅在确认本机 `/Applications/Antigravity.app` 启动未超过 45 秒且尚未连接时发起一次正常退出请求（最多等待 12 秒，不强制结束进程，不处理未保存提示）。

#### 实现原理、隐私与限制

- **管道与安全**：内嵌模式以 Electron 的 `--remote-debugging-pipe` 启动本机 `/Applications/Antigravity.app`，不开放 TCP 调试端口，也不修改 `app.asar`。该调试管道具有页面操作权限，请仅运行可信的本地构建。
- **最小化数据传递**：启动器仅将汇总后的额度百分比、重置时间、模型名、调用时间及 Token 统计交给标题栏组件，不传递对话正文、文件路径或工具参数。
- **本地存储路径**：
  - 插件配置与历史快照：`~/.gemini/antigravity/plugin_data/antigravity-quota`（通过 `--data-dir=${PLUGIN_DATA}` 传入；独立启动时默认 `~/.gemini/antigravity-quota-data`）
  - 标题栏运行状态与防重复启动标记：`~/Library/Caches/local.antigravity-quota.titlebar`
- **平台与版本说明**：已在 macOS 上的 Antigravity 2.42.0 与 2.43.0 验证标题栏挂载点。标题栏不属于 [MCP Apps 公开扩展入口](https://antigravity.google/blog/mcp-apps-in-antigravity/)，客户端界面改版后可能需要调整 `src/titlebar/widget.ts`。标题栏启动器需要 **macOS 12+** 与 **Swift 编译器**（Xcode Command Line Tools）；Windows / Linux 及未启用胶囊的环境可完整使用 MCP 仪表盘功能。

---

## 环境要求

- **Node.js**：v20+
- **Antigravity App**：用于加载插件与提供本地 `transcript.jsonl` 日志
- **可选 · `agy` CLI（v1.5.22+）**：如需同步官方剩余百分比与重置倒计时
- **可选 · macOS 12+ & Swift 编译器（`xcrun swiftc`）**：如需构建并使用 macOS 标题栏用量胶囊启动器

---

## 快速安装（推荐 · 免构建）

无需克隆源码或安装依赖，直接从 [GitHub Releases](https://github.com/Khalil996/antigravity-quota/releases/latest) 下载自包含插件包 `antigravity-quota.zip`（内置单文件服务端与仪表盘，支持 **macOS / Windows / Linux**，仅需本机安装 Node.js v20+）：

- **macOS / Linux**：
  ```bash
  mkdir -p ~/.gemini/config/plugins
  curl -fsSL https://github.com/Khalil996/antigravity-quota/releases/latest/download/antigravity-quota.zip -o /tmp/antigravity-quota.zip
  unzip -o /tmp/antigravity-quota.zip -d ~/.gemini/config/plugins
  ```
- **Windows (PowerShell)**：
  ```powershell
  $dest = Join-Path $env:USERPROFILE ".gemini\config\plugins"
  New-Item -ItemType Directory -Force -Path $dest | Out-Null
  $zip = Join-Path $env:TEMP "antigravity-quota.zip"
  Invoke-WebRequest "https://github.com/Khalil996/antigravity-quota/releases/latest/download/antigravity-quota.zip" -OutFile $zip
  Expand-Archive -Path $zip -DestinationPath $dest -Force
  ```
- **团队仓库共享**：也可直接将解压后的 `antigravity-quota/` 目录放入项目根目录的 `.agents/plugins/` 下，团队成员拉取仓库即可自动加载。
- **macOS 可选标题栏胶囊**：解压安装后，直接运行 `bash ~/.gemini/config/plugins/antigravity-quota/bin/start-server.sh --titlebar` 即可启用标题栏内嵌胶囊；如需桌面启动器 `Antigravity 胶囊.app` 或冷启动自动嵌入，执行一次 `bash ~/.gemini/config/plugins/antigravity-quota/bin/build-launcher.sh`（需 Xcode Command Line Tools）。

### 从源码构建与开发安装

```bash
npm install
npm run build
npm run install:plugin
```

`npm run install:plugin` 会自动检测构建产物并在 `~/.gemini/config/plugins/antigravity-quota` 创建指向当前仓库的软链接。

### 升级插件后如何生效

插件更新或重新构建后，在 Antigravity 中进入 **Plugins → Installed → Antigravity 额度监控 → MCP** 重启 `quota`，然后重新打开仪表盘即可；如使用标题栏胶囊，重新通过 `dist/Antigravity 胶囊.app` 或 `npm run titlebar` 启动。

---

## MCP 工具与内置 Skill

插件注册了 `quota` MCP 服务（在 Antigravity 中自动带命名空间 `antigravity-quota_quota`）以及 `quota-monitor` Skill（[skills/quota-monitor/SKILL.md](skills/quota-monitor/SKILL.md)）：

| MCP 工具 | 用途 | 入口支持 |
| --- | --- | --- |
| `open_quota_dashboard` | 打开完整可视化额度与用量监控仪表盘 | 对话内联 / 右侧辅助面板（`aux_pane`） / 左侧边栏全局页（`global`） |
| `get_quota_status` | 在对话内快速查询最近 5h / 24h / 7d 消耗与官方配额并内联渲染面板 | 对话内联 |

此外提供仅供仪表盘 UI 内部调用的辅助工具：`app_refresh_quota`、`app_update_settings`、`app_clear_history`。

在对话中可直接提问，例如：
- 「打开 Antigravity 额度监控面板，查看最近 5 小时和 24 小时的消耗情况」
- 「统计我今天在 Antigravity App 中各模型的 Token 消耗与缓存命中率」
- 「查看最近的额度消耗趋势与预算预警状态」

---

## 配置项与环境变量

大部分配置可在仪表盘右上角「预算与预警」抽屉中直接修改并即时持久化到 `config.json`：

| 配置项 | 默认值 | 说明 |
| --- | --- | --- |
| `warningThresholdPercent` | `25` | 低额度警告阈值（剩余 `<=` 该百分比触发橙色预警，范围 5–95） |
| `criticalThresholdPercent` | `10` | 紧急预警阈值（剩余 `<=` 该百分比触发红色预警，范围 1–90 且小于警告阈值） |
| `fiveHourTokenBudget` | `0` | 5 小时 Token 预算上限（`0` 表示不限制） |
| `dailyTokenBudget` | `0` | 24 小时 Token 预算上限（`0` 表示不限制） |
| `autoRefreshSeconds` | `30` | 自动刷新间隔（秒，`0` 表示仅手动刷新） |
| `brainDir` | 空 | 自定义 Antigravity 对话日志目录（留空默认 `~/.gemini/antigravity/brain`） |
| `agyBinPath` | 空 | 自定义 `agy` CLI 可执行文件路径（留空自动探测） |
| `showCapsule` | `true` | 是否在 macOS Antigravity 标题栏显示用量胶囊 |
| `autoEmbedOnLaunch` | `false` | 是否在原版 Antigravity 冷启动时自动重开并嵌入标题栏 |
| `capsuleTheme` | `system` | 标题栏面板外观偏好（`system` / `light` / `dark`） |
| `maxHistoryEntries` | `500` | 本地保留的最大官方配额历史快照条数（范围 50–2000） |

支持的环境变量：
- `ANTIGRAVITY_QUOTA_DATA_DIR`：覆盖插件配置与历史数据目录（也可通过 `--data-dir` 参数指定）
- `ANTIGRAVITY_APP_DATA_DIR`：覆盖 Antigravity App 数据根目录（默认读取其下的 `brain/`）
- `AGY_BIN`：指定 `agy` CLI 可执行文件路径

---

## 开发、测试与常用脚本

```bash
npm run dev:ui          # 启动 Vite 前端开发服务器
npm run build           # 构建 UI、MCP 服务端与 macOS 标题栏启动器
npm run build:ui        # 仅构建单文件仪表盘 UI (dist/dashboard.html)
npm run build:server    # 仅构建 MCP 服务端 (dist/server.mjs)
npm run build:titlebar  # 仅构建标题栏启动器、页面脚本与 Antigravity 胶囊.app
npm run package         # 打包免构建分发插件包 (release/antigravity-quota*.zip)
npm run typecheck       # TypeScript 类型检查
npm test                # 运行单元测试 (tests/*.test.ts)
npm run titlebar        # 在 macOS 上手动以标题栏内嵌模式启动 Antigravity
npm run publish:github  # 提交并推送代码到已配置的 GitHub 远程仓库
```

### 校验与发布新版本

1. 同步更新 `package.json`、`plugin.json` 的 `version` 字段与 `CHANGELOG.md`。
2. 本地打包并严格校验插件清单与发布包：
   ```bash
   npm run typecheck && npm test && npm run package
   agy plugin validate --strict .
   agy plugin validate --strict release/antigravity-quota.zip
   ```
3. 推送版本 Tag（如 `git tag v1.1.0 && git push origin v1.1.0`），GitHub Actions（`.github/workflows/release.yml`）会自动校验版本号、测试打包并发布 GitHub Release 附件（`antigravity-quota-v1.1.0.zip` 与 `antigravity-quota.zip`）。

### 目录结构

```text
antigravity-quota/
├── plugin.json                   # Antigravity 插件清单
├── mcp_config.json               # 跨平台 MCP Server 启动配置
├── CHANGELOG.md                  # 更新日志
├── skills/quota-monitor/SKILL.md # 插件配套 Skill 指南
├── .github/workflows/            # CI 验证与 Tag 自动打包 Release 工作流
├── bin/
│   ├── start-server.sh           # macOS 标题栏启动入口与脚本包装
│   ├── install-plugin.sh         # 构建并软链接安装到 Antigravity 插件目录
│   ├── build-launcher.sh         # 打包 macOS Antigravity 胶囊.app 与 preflight
│   ├── package-plugin.sh         # 打包零依赖分发插件 zip (release/)
│   ├── login-quota.command       # macOS 双击登录 agy CLI 快捷脚本
│   └── publish-github.sh         # GitHub 提交与推送脚本
├── src/
│   ├── shared/types.ts           # 公共数据结构与默认配置
│   ├── server/                   # MCP 服务、本地日志解析、agy 客户端、配置存储与胶囊聚合
│   ├── titlebar/                 # Electron 调试管道、标题栏胶囊挂载与弹出监控面板
│   ├── macos/TitlebarPreflight.swift # macOS 重开确认与冷启动防重逻辑
│   └── ui/                       # React 仪表盘、紧凑 HUD、趋势图与设置抽屉
└── tests/                        # 单元测试
```

---

## 常见问题

- **仪表盘显示「未检测到 `agy`」还能用吗？**
  可以。免 CLI 模式默认启用，会直接统计本地 `transcript.jsonl` 的精确 Token 消耗与趋势；只有在需要官方剩余百分比与重置倒计时时才需要安装并登录 `agy`。
- **标题栏胶囊显示「—」或「待登录」？**
  请先在终端运行 `agy login`（或双击 `bin/login-quota.command`）完成登录，然后点击胶囊面板右上角刷新按钮；若 `agy` 不在默认 `PATH` 中，请在仪表盘「预算与预警」中填写 `agy` 路径。
- **macOS 上看不到标题栏胶囊？**
  请确认已在仪表盘「预算与预警」中开启「在 Antigravity 右上角显示用量胶囊」，并通过 `dist/Antigravity 胶囊.app`、`npm run titlebar` 或勾选冷启动自动嵌入来启动 Antigravity。若客户端刚升级，请重新运行 `npm run build` 后重启。

## License

[MIT](LICENSE)
