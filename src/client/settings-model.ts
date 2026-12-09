/**
 * 设置节的运行时校验：host 透传的 profile 配置内容可能是任意 JSON，
 * 逐字段做范围/枚举校验，非法字段回落默认值。
 */
import {
  CJK_FONT_IDS,
  CODE_LATIN_FONT_IDS,
  DEFAULT_SETTINGS,
  UI_LATIN_FONT_IDS,
  WORKSPACE_LATIN_FONT_IDS,
  type CodexSettings,
} from "../defaults.js";
import { DARK_PRESETS, LIGHT_PRESETS } from "./presets.js";

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  return typeof value === "number" && Number.isInteger(value) && value >= min && value <= max
    ? value
    : fallback;
}

function sanitizeFontId(value: unknown, ids: readonly string[], fallback: string): string {
  return typeof value === "string" && ids.includes(value)
    ? value
    : fallback;
}

/** 旧 profile 把中文字体存于英文槽；Host 也可能已为新槽补上 system。 */
function sanitizeCjkFont(value: unknown, legacyFont: unknown, fallback: string): string {
  const font = sanitizeFontId(value, CJK_FONT_IDS, fallback);
  return font === "system" ? sanitizeFontId(legacyFont, CJK_FONT_IDS, font) : font;
}

/** 把设置节（或 undefined）规范化为完整 CodexSettings。 */
export function sanitizeSettings(section: unknown): CodexSettings {
  const record = section !== null && typeof section === "object" ? (section as Record<string, unknown>) : {};
  return {
    lightPreset: clampInt(record.lightPreset, 0, LIGHT_PRESETS.length - 1, DEFAULT_SETTINGS.lightPreset),
    darkPreset: clampInt(record.darkPreset, 0, DARK_PRESETS.length - 1, DEFAULT_SETTINGS.darkPreset),
    uiFont: sanitizeFontId(record.uiFont, UI_LATIN_FONT_IDS, DEFAULT_SETTINGS.uiFont),
    uiCjkFont: sanitizeCjkFont(record.uiCjkFont, record.uiFont, DEFAULT_SETTINGS.uiCjkFont),
    uiFontSize: clampInt(record.uiFontSize, 9, 32, DEFAULT_SETTINGS.uiFontSize),
    workspaceFont: sanitizeFontId(record.workspaceFont, WORKSPACE_LATIN_FONT_IDS, DEFAULT_SETTINGS.workspaceFont),
    workspaceCjkFont: sanitizeCjkFont(record.workspaceCjkFont, record.workspaceFont, DEFAULT_SETTINGS.workspaceCjkFont),
    workspaceFontSize: clampInt(record.workspaceFontSize, 9, 32, DEFAULT_SETTINGS.workspaceFontSize),
    codeFont: sanitizeFontId(record.codeFont, CODE_LATIN_FONT_IDS, DEFAULT_SETTINGS.codeFont),
    codeCjkFont: sanitizeFontId(record.codeCjkFont, CJK_FONT_IDS, DEFAULT_SETTINGS.codeCjkFont),
    codeFontSize: clampInt(record.codeFontSize, 9, 32, DEFAULT_SETTINGS.codeFontSize),
  };
}
