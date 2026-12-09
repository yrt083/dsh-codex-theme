# @yrt083/dsh-codex-theme

[![npm version](https://img.shields.io/npm/v/%40yrt083%2Fdsh-codex-theme?logo=npm)](https://www.npmjs.com/package/@yrt083/dsh-codex-theme)

[English](README.en.md) | 中文

Codex 主题外观插件 for DeepSeek Harness（DSH）`0.2.2-rc.5`：把 Codex 主题配置（`codex-theme-v1`，含 Codex 默认配色与 80 款浅/深色预设）做成可在 DSH 中直接切换、可自定义字体的外观插件。

> 本仓库基于 [Lxd-Ashe/dsh-codex-theme](https://github.com/Lxd-Ashe/dsh-codex-theme) 修改（当前版本 `v0.5.1`），新增对 DSH `0.2.2-rc.5`（Config Forms API）的适配、Windows 本机字体检测、UI / 工作区 / 代码中英文字体分别设置，并发布至 npm（`@yrt083/dsh-codex-theme`）以支持 DSH 内置一键更新。

## 功能

- **80+ 款主题预设**：内置 Codex 默认配色（浅色 accent `#339CFF` / 深色 accent `#0169CC`）+ 80 款 Codex 主题预设（浅色 26 款 + 深色 54 款，共 27 款浅色 / 55 款深色）。
- **外观三选一**：面板内可直接切换浅色 / 深色 / 跟随系统（与「设置 → 通用设置」的外观设置同步），不用跳出本插件。
- **单主题下拉框**：一个下拉框跟随当前生效配色显示对应预设列表（每个预设带 6 段色带预览）；浅/深色选中预设分别记忆，切回该配色时自动恢复，切换即时生效。
- **UI / 工作区 / 代码字体与字号自定义**：
  - UI、工作区与代码均可分别选择**英文字体、中文字体和字号**；字号默认分别为 `16px`、`14px`、`13px`，支持 `9–32px`，工作区独立控制侧边栏与工作区列表；
  - 工作区英文字体可选 UI 字体或等宽字体；英文与中文均可独立选择「跟随 UI 字体」，两项都跟随时自然继承 UI 字体（等宽字体保留中文无衬线回退，避免 Windows 回落至宋体）；
  - 字体检测成功且结果非空时，下拉仅列出已安装候选；检测失败或未发现候选时显示全部候选。英文与中文均选择「系统默认」时不覆盖 DSH 原生字体族，任一项自定义时会合成完整字体栈；已保存但不在非空检测结果中的字体会保留并标注「未安装」。
- **持久化与一键重置**：所有设置通过 DSH Config Forms 保存到当前 profile 的 `cordis.patch.yml`，重启后保持；支持一键原子重置全部 11 个配置项为默认值，只读或写入失败时自动回滚至 Host 已接受状态。旧 profile 中 UI／工作区的中文字体选择会在内存中自动迁移至对应中文字段，英文字段恢复为 `system`；已有有效中文选择优先保留。编辑该区域任一字体选项时会原子保存迁移后的两个字段，确保重置中文字体持续生效。
- **内置版本更新**：通过 npm（`@yrt083/dsh-codex-theme`）安装后，可直接在 DSH 侧边栏「插件」管理页检查新版本并一键更新。
- **可随时停用**：在 DSH 侧边栏「插件」管理中禁用或卸载本插件，会自动释放 token 覆盖层与注入样式，立即回到 DSH 原生外观。

## 截图

**深色主题（Codex 默认）**

![深色主题（Codex 默认）](docs/dark-theme.png)

**浅色主题（Codex 默认）**

![浅色主题（Codex 默认）](docs/light-theme.png)

## 运行原理

本插件是一个 DSH 双半插件（host + client）：

- **Host 半侧**（`lib/index.js`）：
  1. 导出基于 Schemastery 的 Host `Config`，11 个 `.volatile()` 字段（`lightPreset`、`darkPreset`、`uiFont`、`uiCjkFont`、`uiFontSize`、`workspaceFont`、`workspaceCjkFont`、`workspaceFontSize`、`codeFont`、`codeCjkFont`、`codeFontSize`）由 DSH 投影到以插件行 id `dsh-codex-theme` 为名的设置空间，并持久化到活动 profile 的 `cordis.patch.yml`；三个 `*CjkFont` 默认均为 `system`，原有 `*Font` 字段表示英文字体。通过 `settings.configure({ auto: false }, ctx.fiber)` 隐藏自动生成的通用设置页，保留自定义面板；
  2. 注册本机字体枚举路由（`/api/dsh-codex-theme/fonts`），供外观面板过滤字体下拉，仅显示本机实际安装的候选字体。
- **Client 半侧**（`lib/client.js`）：
  1. 通过 `ctx.configForms` 读写 Host Config（重置时通过 `mutate` 原子提交全部 11 个字段，只读或传输失败时回滚本地预览），并在 `settings.section` 注入「Codex 主题」设置面板；
  2. 通过 `ctx.theme.overrideTokens` 把所选预设与字体设置合成为 DSH 主题 token 覆盖层：
     - **颜色推导**（`derive.ts`）：`surface` → 背景表面阶梯，`ink` → 文本、边框及交互态 rgba，`accent` → 品牌/按钮/高亮及 business 强调槽位，`contrast` → 次级文本（`--dsw-alias-label-secondary`），`diffAdded` / `diffRemoved` → 成功/错误状态 token，`sidebar` → 侧边栏填充色（留空时由 `ink`/`surface` 自动派生）；`skill` 保留在预设数据中用于 6 段色带预览，不参与 token 推导；
     - **排版覆盖**（`fonts.ts`）：按与原生基准（UI `16px` / 代码 `13px`）的差值整体平移 `--dsw-font-*` 阶梯，并接管 `--dsh-content-font-size` 与 `--dsh-code-font-size`；仅在对应英文或中文字体非「系统默认」时覆盖 `--dsw-font-family`、`--ds-font-family-code`、`--dsw-font-mono`，保留 DSH 自有的 `--dsh-font-family-*` 变量。英文优先于中文，自定义中文优先于 macOS 系统字体；同时为工作区解析独立的字体栈（`resolveWorkspaceFontStack`）；
     - **侧边栏字体与缩放**（`scale.ts`）：按工作区与 UI 的英中字体选择及 `workspaceFontSize - 14` 注入受插件生命周期管理的样式表，控制侧边栏、工作区列表及弹层的字体与硬编码 px 字号缩放，并将聊天正文/输入框字重对齐至 `--dsw-font-base-16-font-weight`（`430`）；插件卸载时自动清理；
  3. 覆盖层按「浅色 / 深色」各自生效，与 DSH 内置主题偏好解耦，不受设置同步/重连回退影响，外观三选一切换即时生效。

主题预设表 `src/client/presets.ts` 由 `scripts/build-presets.mjs` 从 Codex 主题配置（VS Code 风格的 `colors`/`tokenColors` 清单）转换生成（已提交，构建不依赖外部文件；重新生成：`node scripts/build-presets.mjs [path/to/codex-themes.json]`，或通过环境变量 `CODEX_THEMES_JSON` 指定路径）。

## 支持平台与兼容性

本插件的客户端平台为 DSH Web GUI，跟随 DSH 运行，**macOS 与 Windows 均支持**：

- **版本范围**：Node.js `>=20`，DSH `>=0.2.2-rc.5 <0.3.0`；
- **跨平台一致**：主题推导、排版变量与设置持久化与操作系统无关，在 macOS 与 Windows 上行为一致；
- **本机字体检测**：
  - macOS 通过 `system_profiler SPFontsDataType -json` 检测（如 PingFang SC、SF Mono、Menlo、Monaco 等）；
  - Windows 通过 `HKLM` / `HKCU` 的 `Windows NT\CurrentVersion\Fonts` 注册表检测（包含 Segoe UI、Microsoft YaHei / Microsoft YaHei UI、Consolas、Cascadia Mono / Code 等）；
  - 同时支持 Inter、JetBrains Mono、Fira Code、Maple Mono / Maple Mono NF CN、Sarasa Mono SC、0xProto Nerd Font Mono、Google Sans Code 等常见开发与排版字体；
  - 检测成功结果缓存 10 分钟；失败时不缓存以便下次重试，检测失败、结果为空或不支持的平台会回退为显示全部候选字体；
- **渲染与缩放说明**：DSH `ui-layout` 统一呈现 `theme.overrideTokens` 的合并结果，插件不再直接改写 body 主题样式。侧边栏缩放类名按 `0.2.2-rc.5` 核实；其他版本若发生 CSS Modules 哈希变化，仅影响侧边栏字号缩放，不影响主题配色与正文/代码字号。

## 安装

> 要求 Node.js ≥ 20、DSH `0.2.2-rc.5`（兼容声明 `>=0.2.2-rc.5 <0.3.0`，`dsh` 命令可用）。本版本基于新版 Config Forms API，未兼容旧版 `$DSH_HOME/settings.yaml` 设置接口，也不会自动迁移旧版配置。

### 方式一：从 npm 一键安装（推荐，支持 DSH 内置插件管理更新）

在 DSH 侧边栏「插件 → 添加插件」中直接输入包名 `@yrt083/dsh-codex-theme` 安装，或在 DSH Desktop 内置终端 / 安装了 DSH CLI 的终端中执行：

```bash
dsh plugin add @yrt083/dsh-codex-theme
```

> 独立使用 `dsh` CLI 时如未配置默认 profile，需显式指定：`dsh plugin --profile <profile-name> add @yrt083/dsh-codex-theme`。

安装完成后重启 DSH（Desktop 应用或 `dsh web`）生效。通过 npm 安装后，后续新版本可直接在 DSH 内置「插件」管理页检查并一键更新。

> 如果此前通过 `github:yrt083/dsh-codex-theme` 安装过旧版，请先在插件管理中卸载（或执行 `dsh plugin remove dsh-codex-theme`），再按上面的 npm 包名重新安装即可切换为内置版本更新（已有主题与字体设置会保留）。

### 方式二：源码下载编译安装

```bash
git clone https://github.com/yrt083/dsh-codex-theme.git
cd dsh-codex-theme
pnpm install
pnpm run build          # 产出 lib/index.js（host）与 lib/client.js（client bundle）

# 以本地链接方式安装到 profile（Windows 示例：link:D:/path/to/dsh-codex-theme）
dsh plugin add link:/absolute/path/to/dsh-codex-theme
# 独立 dsh CLI 需显式指定 profile：
#   dsh plugin --profile <profile-name> add link:/absolute/path/to/dsh-codex-theme
```

安装完成后重启 DSH（Desktop 应用或 `dsh web`）生效。

### 更新

- **已通过 npm 安装**：打开 DSH 侧边栏「插件」→ 点击 `@yrt083/dsh-codex-theme` → 在底部「版本」区块即可直接检查并一键更新到最新版本。
- **此前通过 GitHub 安装**：先在插件管理中卸载旧版 `dsh-codex-theme`（或执行 `dsh plugin remove dsh-codex-theme`），再按方式一安装 `@yrt083/dsh-codex-theme`；原有主题与字体设置会自动保留。

### 卸载

```bash
dsh plugin remove @yrt083/dsh-codex-theme
```

也可以在 DSH 侧边栏「插件」管理中禁用或卸载本插件。

## 构建与验证

```bash
pnpm install
pnpm run build       # 产出 lib/index.js 与 lib/client.js
pnpm run typecheck   # TypeScript 类型检查
pnpm test            # 构建后运行 scripts/verify.mjs：校验 Host Config 投影、字体路由与缓存重试、原子重置/回滚、字体回退、卸载清理及 0.2.2-rc.5 工作区字体与缩放规则
```

## 目录结构

```
├── .github/workflows/
│   └── publish-npm.yml         # 基于 npm OIDC Trusted Publishing 的 tag 自动发包工作流
├── lib/                        # 构建产物（host + client）
├── docs/                       # 截图（深色 / 浅色主题）
├── scripts/
│   ├── build-presets.mjs       # 从 Codex 主题配置生成预设表
│   └── verify.mjs              # 针对 DSH 0.2.2-rc.5 的构建后回归验证脚本
├── src/
│   ├── index.ts                # host：导出 Config schema、隐藏自动设置页 + 字体枚举路由
│   ├── defaults.ts             # 数据模型、默认值与 UI/工作区/代码字体候选清单
│   ├── fonts-route.ts          # 本机字体枚举（macOS system_profiler / Windows 注册表）
│   ├── settings-schema.ts      # Schemastery volatile Config schema（11 个字段）
│   └── client/
│       ├── index.ts            # client 入口：configForms 同步、overrideTokens 与 slot 注册
│       ├── ThemePanel.tsx      # 「Codex 主题」设置面板组件
│       ├── derive.ts           # Codex 配色参数 → DSH --dsw-* token 推导
│       ├── fonts.ts            # 字体族、工作区字体栈与字号阶梯 token 推导
│       ├── scale.ts            # 侧边栏/工作区字体、硬编码字号缩放与聊天字重对齐
│       ├── presets.ts          # 自动生成的浅/深色主题预设表
│       ├── store.ts            # 面板状态 store（设置快照 + 当前配色偏好）
│       ├── settings-model.ts   # 运行时设置范围/枚举校验
│       └── panel.css           # 面板样式（内联注入）
├── dsh.plugin.json             # DSH 插件清单（id: dsh-external/dsh-codex-theme）
├── cordis.patch.yml            # bundle patch：挂载插件行（@yrt083/dsh-codex-theme）
└── build.mjs                   # esbuild 构建脚本
```

## License

本项目采用 [MIT](LICENSE) 开源协议。
