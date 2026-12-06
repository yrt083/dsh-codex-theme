# @yrt083/dsh-codex-theme

[![npm version](https://img.shields.io/npm/v/%40yrt083%2Fdsh-codex-theme?logo=npm)](https://www.npmjs.com/package/@yrt083/dsh-codex-theme)

[English](README.en.md) | 中文

Codex 主题外观插件 for DeepSeek Harness（DSH）`0.2.2-rc.5`：把 Codex 主题配置（`codex-theme-v1`，80 款浅/深色主题）做成可在 DSH 中直接切换、可自定义的外观插件。

## 功能

- **80 款主题预设**：浅色 26 款 + 深色 54 款，默认即 Codex 配色（浅色 accent `#339CFF` / 深色 accent `#0169CC`）。
- **外观三选一**：面板内可直接切换浅色 / 深色 / 跟随系统（与「设置 → 通用设置」的外观设置同步），不用跳出本插件。
- **单主题下拉框**：一个下拉框跟随当前配色显示预设列表——深色时列出深色 54 款、浅色时列出浅色 26 款（每个预设带 6 段色带预览）；选中的主题按配色分别记忆，切回该配色时自动恢复，切换即时生效。
- **字体与字号自定义**：可分别设置 UI、工作区和代码的字体/字号。工作区可选 UI 或等宽字体，也可以「跟随 UI 字体」。字体下拉只列出本机实际安装的字体，「系统默认」即不覆盖 DSH 原生外观。
- **持久化**：所有设置由 DSH Config Forms 保存到活动 profile 的 `cordis.patch.yml`，重启 DSH 后保持不变。
- **内置版本更新**：通过 npm（`@yrt083/dsh-codex-theme`）安装后，可直接在 DSH 侧边栏「插件」管理页检查新版本并一键更新。
- **可随时停用**：在 DSH 侧边栏「插件」管理中禁用/卸载本插件，即回到 DSH 原生外观。

## 截图

**深色主题（Codex 默认）**

![深色主题（Codex 默认）](docs/dark-theme.png)

**浅色主题（Codex 默认）**

![浅色主题（Codex 默认）](docs/light-theme.png)

## 运行原理

本插件是一个 DSH 双半插件（host + client）：

- **Host 半侧**（`lib/index.js`）：
  1. 导出 Host `Config`，8 个 `.volatile()` 字段由 DSH 投影到以插件行 id `dsh-codex-theme` 为名的设置空间，并写入活动 profile 的 `cordis.patch.yml`；隐藏自动生成的设置页，保留自定义面板；
  2. 注册本机字体枚举路由（`/api/dsh-codex-theme/fonts`），供外观面板过滤字体下拉，只显示实际安装的字体。
- **Client 半侧**（`lib/client.js`）：在设置页注入「Codex 主题」面板，通过 `theme.overrideTokens` 把所选预设映射为 DSH 的 `--dsw-*` 主题 token 覆盖层：
  - `surface` → 背景表面 token，`ink` → 文本 token，`accent` → 品牌/按钮/高亮 token，`contrast` → 次级文本与边框的分档推导，diff 与技能色 → 对应的语义状态 token；
  - 覆盖层按「浅色 / 深色」外观各自生效，与 DSH 内置主题偏好无关，不受设置同步/重连回退影响，外观三选一切换即时生效。

主题预设表 `src/client/presets.ts` 由 `scripts/build-presets.mjs` 从 Codex 主题配置（VS Code 风格的 `colors`/`tokenColors` 清单）转换生成（已提交，构建不依赖外部文件；重新生成：`node scripts/build-presets.mjs [path/to/codex-themes.json]`）。

## 支持平台

本插件的客户端平台为 DSH Web GUI，跟随 DSH 运行，**macOS 与 Windows 均支持**：

- 主题、字体、设置持久化等全部功能与操作系统无关，在两个平台上行为一致；
- macOS 通过 `system_profiler`、Windows 通过 HKLM/HKCU Fonts 注册表检测候选字体，结果缓存 10 分钟；检测失败、结果为空或不支持的平台会显示全部候选字体。Windows 候选包括 Segoe UI、微软雅黑、Consolas、Cascadia Mono/Code 等。
- DSH `ui-layout` 统一呈现 `theme.overrideTokens` 的合并结果，包括内容/代码字号与字体变量；插件不再直接改写 body 主题样式。侧边栏缩放类名按 `0.2.2-rc.5` 核实，其他版本的哈希变化可能需要适配。

## 安装

> 要求 Node.js ≥ 20、DSH `0.2.2-rc.5`（`dsh` 命令可用）。本版本未兼容旧版 settings API，也不会自动迁移旧版配置。

### 方式一：从 npm 一键安装（推荐，支持 DSH 内置插件管理更新）

在 DSH 侧边栏「插件 → 添加插件」中直接输入包名 `@yrt083/dsh-codex-theme` 安装，或在 DSH Desktop 内置终端 / 安装了 DSH CLI 的终端中执行：

```bash
dsh plugin add @yrt083/dsh-codex-theme
```

> 独立使用 dsh CLI 时如未配置默认 profile，需显式指定：`dsh plugin --profile <profile-name> add @yrt083/dsh-codex-theme`。

安装完成后重启 DSH（Desktop 应用或 `dsh web`）生效。通过 npm 安装后，后续新版本可直接在 DSH 内置「插件」管理页检查并一键更新。

> 如果此前通过 `github:yrt083/dsh-codex-theme` 安装过旧版，请先在插件管理中卸载（或执行 `dsh plugin remove dsh-codex-theme`），再按上面的 npm 包名重新安装即可切换为内置版本更新（已有主题与字体设置会保留）。

### 方式二：源码下载编译安装

```bash
git clone https://github.com/yrt083/dsh-codex-theme.git
cd dsh-codex-theme
pnpm install
pnpm run build          # 产出 lib/index.js（host）与 lib/client.js（client bundle）

# 以本地链接方式安装到 profile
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

也可以在 DSH 插件管理中禁用或卸载本插件。

## 构建

```bash
pnpm install
pnpm run build       # 产出 lib/index.js 与 lib/client.js
pnpm run typecheck   # 类型检查
pnpm test            # 构建后检查 Config、原子重置、字体回退和缩放规则
```

## 目录结构

```
├── lib/                      # 构建产物（host + client）
├── docs/                     # 截图（深色 / 浅色主题）
├── scripts/build-presets.mjs # 从 Codex 主题配置生成预设表
├── src/
│   ├── index.ts              # host：Config schema + 字体枚举路由
│   ├── fonts-route.ts        # 本机字体枚举（macOS system_profiler / Windows 注册表）
│   ├── settings-schema.ts    # 设置 schema
│   └── client/               # client：主题面板与 token 推导
├── dsh.plugin.json           # DSH 插件清单
├── cordis.patch.yml          # bundle patch：挂载插件行
└── build.mjs                 # esbuild 构建脚本
```

## License

本项目采用 [MIT](LICENSE) 开源协议。
