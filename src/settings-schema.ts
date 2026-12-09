/**
 * Host Config schema. Volatile fields are editable live and persisted by DSH
 * into the active profile's cordis.patch.yml.
 *
 * 主题以预设索引存储（配色在 src/client/presets.ts 预设表里），
 * 设置节只保存：浅色/深色预设索引 + 字体偏好。
 */
import z from "@deepseek-ai/schemastery";
import { DEFAULT_SETTINGS } from "./defaults.js";

export const Config = z.object({
  lightPreset: z.number().default(DEFAULT_SETTINGS.lightPreset).volatile(),
  darkPreset: z.number().default(DEFAULT_SETTINGS.darkPreset).volatile(),
  uiFont: z.string().default(DEFAULT_SETTINGS.uiFont).volatile(),
  uiCjkFont: z.string().default(DEFAULT_SETTINGS.uiCjkFont).volatile(),
  uiFontSize: z.number().default(DEFAULT_SETTINGS.uiFontSize).volatile(),
  workspaceFont: z.string().default(DEFAULT_SETTINGS.workspaceFont).volatile(),
  workspaceCjkFont: z.string().default(DEFAULT_SETTINGS.workspaceCjkFont).volatile(),
  workspaceFontSize: z.number().default(DEFAULT_SETTINGS.workspaceFontSize).volatile(),
  codeFont: z.string().default(DEFAULT_SETTINGS.codeFont).volatile(),
  codeCjkFont: z.string().default(DEFAULT_SETTINGS.codeCjkFont).volatile(),
  codeFontSize: z.number().default(DEFAULT_SETTINGS.codeFontSize).volatile(),
});
