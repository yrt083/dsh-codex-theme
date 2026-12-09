/**
 * dsh-codex-theme 数据模型：主题以预设表（src/client/presets.ts，由
 * scripts/build-presets.mjs 从 codex 主题配置生成）选择，设置只存
 * 浅色/深色各一个预设索引 + 字体偏好；不再保存自定义颜色。
 *
 * 默认 = 预设表 index 0（Codex 默认，即 codex-theme-v1 导出值）：
 * - light: accent #339cff / surface #ffffff / ink #1a1c1f / contrast45
 * - dark:  accent #0169cc / surface #111111 / ink #fcfcfc / contrast60
 *
 * 字体：候选清单由 host 字体枚举路由按本机安装情况过滤后显示；
 * 选中值直接存字体族名（`system` = 不覆盖 DSH 默认）。
 * 字号默认 16/13 = DSH 原生基准（delta 为 0，不改变任何字号）。
 */

export interface ModeKnobs {
  /** 强调色（brand / 按钮 / 高亮） */
  accent: string;
  /** 背景 surface */
  surface: string;
  /** 前景文字 ink */
  ink: string;
  /** 对比度 0–100：次级文字 = ink 按该比例混 surface */
  contrast: number;
  /** diff 新增行 / 成功态 */
  diffAdded: string;
  /** diff 删除行 / 错误态 */
  diffRemoved: string;
  /** 技能徽章强调色 */
  skill: string;
  /** 侧边栏填充色（空 = 由 ink/surface 派生） */
  sidebar: string;
}

export interface CodexSettings {
  /** 浅色主题预设索引（LIGHT_PRESETS） */
  lightPreset: number;
  /** 深色主题预设索引（DARK_PRESETS） */
  darkPreset: number;
  /** UI 英文字体族名（system = 不覆盖） */
  uiFont: string;
  /** UI 中文字体族名（system = 不覆盖） */
  uiCjkFont: string;
  /** UI 基准字号（DSH 原生基准 16） */
  uiFontSize: number;
  /** 工作区/侧边栏英文字体族名（system = 跟随 UI 字体） */
  workspaceFont: string;
  /** 工作区/侧边栏中文字体族名（system = 跟随 UI 中文字体） */
  workspaceCjkFont: string;
  /** 工作区/侧边栏基准字号（DSH 原生基准 14，独立于 UI 字号） */
  workspaceFontSize: number;
  /** 代码英文字体族名（system = 不覆盖） */
  codeFont: string;
  /** 代码中文字体族名（system = 不覆盖） */
  codeCjkFont: string;
  /** 代码基准字号（DSH 原生基准 13） */
  codeFontSize: number;
}

export const DEFAULT_LIGHT_KNOBS: Readonly<ModeKnobs> = Object.freeze({
  accent: "#339CFF",
  surface: "#FFFFFF",
  ink: "#1A1C1F",
  contrast: 45,
  diffAdded: "#00A240",
  diffRemoved: "#BA2623",
  skill: "#924FF7",
  sidebar: "",
});

export const DEFAULT_DARK_KNOBS: Readonly<ModeKnobs> = Object.freeze({
  accent: "#0169CC",
  surface: "#111111",
  ink: "#FCFCFC",
  contrast: 60,
  diffAdded: "#00A240",
  diffRemoved: "#E02E2A",
  skill: "#B06DFF",
  sidebar: "",
});

export const DEFAULT_SETTINGS: Readonly<CodexSettings> = Object.freeze({
  lightPreset: 0,
  darkPreset: 0,
  uiFont: "system",
  uiCjkFont: "system",
  uiFontSize: 16,
  workspaceFont: "system",
  workspaceCjkFont: "system",
  workspaceFontSize: 14,
  codeFont: "system",
  codeCjkFont: "system",
  codeFontSize: 13,
});

/** UI 英文字体候选（按本机安装情况动态过滤显示）。 */
export const UI_LATIN_FONT_CANDIDATES = [
  "Segoe UI",
  "Inter",
  "Helvetica Neue",
  "Avenir Next",
  "Gill Sans",
  "Futura",
  "Optima",
  "Baskerville",
  "Times New Roman",
] as const;

/** 代码英文字体候选（按本机安装情况动态过滤显示）。 */
export const CODE_LATIN_FONT_CANDIDATES = [
  "Consolas",
  "Cascadia Mono",
  "SF Mono",
  "Menlo",
  "Monaco",
  "Maple Mono",
  "Maple Mono NF CN",
  "0xProto Nerd Font Mono",
  "Google Sans Code",
  "JetBrains Mono",
  "Fira Code",
  "Cascadia Code",
  "Courier New",
  "PT Mono",
  "Andale Mono",
] as const;

/** 工作区英文字体候选（UI 与代码英文字体的并集）。 */
export const WORKSPACE_LATIN_FONT_CANDIDATES = [...new Set([...UI_LATIN_FONT_CANDIDATES, ...CODE_LATIN_FONT_CANDIDATES])];

/** 三个区域共用的中文字体候选。 */
export const CJK_FONT_CANDIDATES = [
  "Microsoft YaHei",
  "Microsoft YaHei UI",
  "PingFang SC",
  "Hiragino Sans GB",
  "Songti SC",
  "STHeiti",
  "Noto Sans SC",
  "Source Han Sans SC",
  "Noto Serif SC",
  "Source Han Serif SC",
  "LXGW WenKai",
  "HarmonyOS Sans SC",
  "MiSans",
  "Sarasa Mono SC",
  "SimSun",
  "SimHei",
  "KaiTi",
  "FangSong",
] as const;

export const ALL_FONT_CANDIDATES = [...new Set([...WORKSPACE_LATIN_FONT_CANDIDATES, ...CJK_FONT_CANDIDATES])];

/** 分区域/语言校验，system 保持默认或跟随 UI。 */
export const UI_LATIN_FONT_IDS = ["system", ...UI_LATIN_FONT_CANDIDATES] as const;
export const WORKSPACE_LATIN_FONT_IDS = ["system", ...WORKSPACE_LATIN_FONT_CANDIDATES] as const;
export const CODE_LATIN_FONT_IDS = ["system", ...CODE_LATIN_FONT_CANDIDATES] as const;
export const CJK_FONT_IDS = ["system", ...CJK_FONT_CANDIDATES] as const;

/** 保留原候选清单导出名；新的校验与面板使用分语言清单。 */
export const UI_FONT_CANDIDATES = [...UI_LATIN_FONT_CANDIDATES, ...CJK_FONT_CANDIDATES];
export const CODE_FONT_CANDIDATES = CODE_LATIN_FONT_CANDIDATES;
export const WORKSPACE_FONT_CANDIDATES = ALL_FONT_CANDIDATES;
export const FONT_IDS = ["system", ...ALL_FONT_CANDIDATES] as const;

export const SETTINGS_NAMESPACE = "dsh-codex-theme";
export const OVERRIDE_SOURCE = "dsh-codex-theme";
