/**
 * 侧边栏/工作区列表的独立字体与字号缩放。
 *
 * DSH 左侧侧边栏与工作区列表的字号是硬编码 px（不消费 --dsw-font-* token），
 * 改 UI 字号不会影响它们。这里用稳定的 data-slot 锚点（slot 系统契约）+
 * 已核实的 CSS Modules 类名（按 0.2.2-rc.5 核实），按 wsDelta 动态注入
 * 缩放规则：font-size/line-height = 原值 + delta。
 *
 * 聊天区（消息正文/用户气泡/输入框）在新版 DSH 中由 --dsh-content-font-size
 * 变量驱动，由 fonts.ts 的 token 覆盖接管，这里不再用类名选择器干预。
 *
 * 类名哈希随 DSH 版本可能变化；失效时仅影响缩放，不影响主题本身。
 */

import { resolveWorkspaceFontStack } from "./fonts.js";

interface ScaleRule {
  cls: string;
  size: number;
  lh?: number;
  /** Hover cards and dialogs are portalled outside the sidebar slot. */
  portal?: boolean;
}

/** 已核实的硬编码元素（侧边栏 + 工作区列表 + 悬停卡/搜索）。 */
const RULES: readonly ScaleRule[] = [
  { cls: ".wtg9ga_root", size: 14 },
  { cls: ".wtg9ga_newSession", size: 14, lh: 22 },
  { cls: ".GAkraW_sectionLabel", size: 14, lh: 20 },
  { cls: ".GAkraW_empty", size: 13 },
  { cls: ".GAkraW_emptyState", size: 13, lh: 20 },
  { cls: ".GAkraW_emptyAction", size: 13, lh: 20 },
  { cls: ".GAkraW_searchInput", size: 13, lh: 18 },
  { cls: ".GAkraW_searchStatus", size: 12, lh: 18 },
  { cls: ".GAkraW_renameInput", size: 14, lh: 22, portal: true },
  { cls: ".GAkraW_renameError", size: 12, lh: 18, portal: true },
  { cls: ".GAkraW_deleteStatus", size: 12, lh: 18, portal: true },
  { cls: ".GAkraW_archiveActivity", size: 13, lh: 20, portal: true },
  { cls: ".GAkraW_sessionOverflowButton", size: 12 },
  { cls: ".wnFoaW_title", size: 14, lh: 20 },
  { cls: ".wnFoaW_searchResultTitle", size: 14, lh: 20 },
  { cls: ".wnFoaW_searchResultSnippet", size: 12, lh: 17 },
  { cls: ".wnFoaW_searchResultWorkspace", size: 12, lh: 17 },
  { cls: ".wnFoaW_renameInput", size: 14, lh: 20 },
  { cls: ".wnFoaW_meta", size: 12, lh: 20 },
  { cls: ".wnFoaW_time", size: 10, lh: 16 },
  { cls: ".wnFoaW_hoverTitle", size: 14, lh: 20, portal: true },
  { cls: ".wnFoaW_hoverPath", size: 12, lh: 16, portal: true },
  { cls: ".wnFoaW_hoverTime", size: 12, lh: 16, portal: true },
  { cls: ".wnFoaW_hoverStatus", size: 12, lh: 20, portal: true },
];

const SCALE_CSS_ID = "dsh-codex-theme/scale";
const SIDEBAR = '[data-slot="sidebar"]';

/** 组装缩放样式表（wsDelta = workspaceFontSize - 14）。 */
export function buildScaleCss(
  wsDelta: number,
  workspaceFont = "system",
  workspaceCjkFont = "system",
  uiFont = "system",
  uiCjkFont = "system",
): string {
  const lines: string[] = [];
  const stack = resolveWorkspaceFontStack(workspaceFont, workspaceCjkFont, uiFont, uiCjkFont);
  const family = stack === undefined ? undefined : `font-family:${stack}!important`;
  if (family !== undefined) {
    lines.push(`${SIDEBAR},${SIDEBAR} button,${SIDEBAR} input,${SIDEBAR} select,${SIDEBAR} textarea{${family}}`);
  }
  for (const rule of RULES) {
    const fontSize = Math.max(9, rule.size + wsDelta);
    const declarations = [
      `font-size:${fontSize}px!important`,
      // 字重跟随正文 token（当前 430），与全局字重规格自动对齐
      "font-weight:var(--dsw-font-s-14-font-weight)!important",
    ];
    if (rule.lh !== undefined) {
      const lineHeight = Math.max(12, fontSize + 2, rule.lh + wsDelta);
      declarations.push(`line-height:${lineHeight}px!important`);
    }
    if (family !== undefined) declarations.push(family);
    const selector = rule.portal ? rule.cls : `${SIDEBAR} ${rule.cls}`;
    lines.push(`${selector}{${declarations.join(";")}}`);
  }
  // 聊天区字重：新版聊天容器（用户气泡/助手正文/输入框）不写 font-weight，
  // 走全局默认 400；这里固定回 430（跟随 base-16 token，与旧版观感一致）。
  // 加粗/标题等元素自带 token 字重（600/700），不受继承影响。
  lines.push(
    `[data-slot="conversation.session"] [data-message-bubble],[data-slot="conversation.session"] .xMeOpW_root,[data-slot="conversation.composer"],[data-slot="conversation.composer.bar"],[data-slot="conversation.composer"] .GRgSLq_input,[data-slot="conversation.composer.bar"] .GRgSLq_input{font-weight:var(--dsw-font-base-16-font-weight)!important}`,
  );
  return lines.join("\n");
}

/** 注入/更新缩放样式表（单 style 标签，随 delta 与字体重建）。 */
export function installScaleStyles(
  wsDelta: number,
  workspaceFont = "system",
  workspaceCjkFont = "system",
  uiFont = "system",
  uiCjkFont = "system",
): void {
  if (typeof document === "undefined") return;
  const existing = document.querySelector(`style[data-plugin-css="${SCALE_CSS_ID}"]`);
  const css = buildScaleCss(wsDelta, workspaceFont, workspaceCjkFont, uiFont, uiCjkFont);
  if (existing !== null) {
    existing.textContent = css;
    return;
  }
  const tag = document.createElement("style");
  tag.dataset.plugin = "dsh-codex-theme";
  tag.dataset.pluginCss = SCALE_CSS_ID;
  tag.textContent = css;
  document.head.appendChild(tag);
}

/** 移除缩放样式表（插件卸载时）。 */
export function removeScaleStyles(): void {
  if (typeof document === "undefined") return;
  document.querySelector(`style[data-plugin-css="${SCALE_CSS_ID}"]`)?.remove();
}
