/**
 * Client half of dsh-codex-theme：
 *
 * 1. 通过 `ctx.configForms` 访问 Host Config，持久化到活动 profile 的
 *    cordis.patch.yml，重启/换端口不丢；
 * 2. 按所选主题预设（浅色/深色各一，预设表由 codex 主题配置生成）推导
 *    token 覆盖层，经 `ctx.theme.overrideTokens` 叠加（与内置主题偏好无关）；
 * 3. 在 DSH 设置页注册「Codex 主题」外观分区：主题选择 + 字体自定义。
 */
import {
  CJK_FONT_CANDIDATES,
  DEFAULT_DARK_KNOBS,
  DEFAULT_LIGHT_KNOBS,
  DEFAULT_SETTINGS,
  OVERRIDE_SOURCE,
  SETTINGS_NAMESPACE,
  type CodexSettings,
} from "../defaults.js";
import { buildTokenOverrides } from "./derive.js";
import { buildTypographyOverrides } from "./fonts.js";
import { DARK_PRESETS, LIGHT_PRESETS } from "./presets.js";
import { sanitizeSettings } from "./settings-model.js";
import { installScaleStyles, removeScaleStyles } from "./scale.js";
import { createPanelStore, type ColorScheme, type ThemePreference } from "./store.js";
import { installPanelStyles, removePanelStyles, ThemePanel } from "./ThemePanel";

const LOCALE_NS = "settings.codex-theme";

const zh = {
  nav: "Codex 主题",
  title: "Codex 主题外观",
  desc: "选择主题并自定义字体，修改即时生效并保存到 DSH profile 配置",
  "theme.light": "浅色主题",
  "theme.dark": "深色主题",
  "appearance.title": "外观",
  "appearance.light": "浅色",
  "appearance.dark": "深色",
  "appearance.system": "跟随系统",
  "font.uiTitle": "UI 字体",
  "font.uiFamily": "UI 英文字体",
  "font.uiCjkFamily": "UI 中文字体",
  "font.uiSize": "UI 字号",
  "font.workspaceTitle": "工作区字体",
  "font.workspaceFamily": "工作区英文字体",
  "font.workspaceCjkFamily": "工作区中文字体",
  "font.followUi": "跟随 UI 字体",
  "font.workspaceSize": "工作区字号",
  "font.codeTitle": "代码字体",
  "font.codeFamily": "代码英文字体",
  "font.codeCjkFamily": "代码中文字体",
  "font.codeSize": "代码字号",
  "font.system": "系统默认",
  "font.unavailable": "{font}（未安装）",
  "action.reset": "重置为默认",
  "hint.live": "修改即时生效；设置保存在当前 profile 的 cordis.patch.yml，重启后保持。",
} as const;

const en = {
  nav: "Codex Theme",
  title: "Codex Theme Appearance",
  desc: "Pick a theme and customize fonts; changes apply live and persist to your DSH profile",
  "theme.light": "Light theme",
  "theme.dark": "Dark theme",
  "appearance.title": "Appearance",
  "appearance.light": "Light",
  "appearance.dark": "Dark",
  "appearance.system": "Follow system",
  "font.uiTitle": "UI fonts",
  "font.uiFamily": "UI English font",
  "font.uiCjkFamily": "UI Chinese font",
  "font.uiSize": "Interface size",
  "font.workspaceTitle": "Workspace fonts",
  "font.workspaceFamily": "Workspace English font",
  "font.workspaceCjkFamily": "Workspace Chinese font",
  "font.followUi": "Follow UI font",
  "font.workspaceSize": "Workspace size",
  "font.codeTitle": "Code fonts",
  "font.codeFamily": "Code English font",
  "font.codeCjkFamily": "Code Chinese font",
  "font.codeSize": "Code size",
  "font.system": "System default",
  "font.unavailable": "{font} (unavailable)",
  "action.reset": "Reset",
  "hint.live": "Changes apply live; settings are stored in the active profile's cordis.patch.yml and survive restarts.",
} as const;

export interface ThemeServiceLike {
  /** 当前主题快照：preference（light/dark/system）+ active.colorScheme。 */
  getTheme(): { preference?: string; active?: { colorScheme?: string } };
  /** 切换外观偏好（light/dark/system），持久化并发出 theme/change。 */
  setTheme(id: ThemePreference): void;
  overrideTokens(source: string, tokens: Readonly<Record<string, { readonly light: string; readonly dark: string }>>): () => void;
}

export interface ConfigFormLike<T> {
  getSnapshot(): { status: "loading" | "ready" | "unavailable"; value: T | undefined; revision: number | undefined; writable: boolean };
  subscribe(listener: () => void): () => void;
  set(field: string, value: unknown): Promise<boolean>;
  mutate(ops: readonly { op: "set"; path: readonly string[]; value: unknown }[], expectedRevision?: number): Promise<boolean>;
}

export interface ThemeContext {
  theme: ThemeServiceLike;
  configForms: { get<T>(namespace: string): ConfigFormLike<T> };
  slots: {
    inject(name: string, register: () => () => void): void;
    register(config: Record<string, unknown>, component: unknown): () => void;
  };
  locale: {
    register(namespace: string, dictionaries: { zh: unknown; en: unknown }): () => void;
    bind(namespace: string): (key: string) => string;
  };
  effect(callback: () => (() => void) | void, label?: string): void;
  on(event: string, listener: (snapshot: unknown) => void): () => void;
}

export const name = "dsh-codex-theme";

/** Services required before activation (provided by the DSH client runtime). */
export const inject = ["theme", "slots", "locale", "configForms"];

/** 解析当前设置的浅/深两组主题参数。 */
function resolveKnobs(settings: CodexSettings) {
  return {
    light: LIGHT_PRESETS[settings.lightPreset]?.knobs ?? DEFAULT_LIGHT_KNOBS,
    dark: DARK_PRESETS[settings.darkPreset]?.knobs ?? DEFAULT_DARK_KNOBS,
  };
}

/** Compose the full override layer: theme colors + typography. */
function composeOverrides(settings: CodexSettings) {
  const knobs = resolveKnobs(settings);
  return {
    ...buildTokenOverrides(knobs.light, knobs.dark),
    ...buildTypographyOverrides(settings),
  };
}

/** Register the Codex appearance section and apply the settings-derived theme. */
export function apply(ctx: ThemeContext): void {
  const form = ctx.configForms.get<CodexSettings>(SETTINGS_NAMESPACE);

  let settings = sanitizeSettings(form.getSnapshot().value);
  let release = () => {};

  const reapply = () => {
    // Replacing the same source invalidates its old disposer. ui-layout alone
    // projects the merged snapshot to the DOM, including on plugin unload.
    release = ctx.theme.overrideTokens(OVERRIDE_SOURCE, composeOverrides(settings));
    // 侧边栏/工作区列表使用独立字体与字号
    installScaleStyles(
      settings.workspaceFontSize - 14,
      settings.workspaceFont,
      settings.workspaceCjkFont,
      settings.uiFont,
      settings.uiCjkFont,
    );
  };
  const snapshotOf = (value: CodexSettings) => JSON.stringify(value);
  /** 当前生效配色（跟随系统时按系统解析）。 */
  const schemeOf = (): ColorScheme => (ctx.theme.getTheme().active?.colorScheme === "dark" ? "dark" : "light");
  /** 当前外观偏好（浅色/深色/跟随系统）。 */
  const preferenceOf = (): ThemePreference => {
    const preference = ctx.theme.getTheme().preference;
    return preference === "light" || preference === "dark" || preference === "system" ? preference : "system";
  };

  const store = createPanelStore(settings);
  let actions: { syncSettings(s: CodexSettings): void; syncTheme(scheme: ColorScheme, preference: ThemePreference): void } | undefined;
  const syncStore = () => actions?.syncSettings(settings);
  const syncTheme = () => actions?.syncTheme(schemeOf(), preferenceOf());
  let writeGeneration = 0;
  let active = true;
  const persist = (write: () => Promise<boolean>) => {
    const generation = ++writeGeneration;
    const restore = () => {
      if (!active || generation !== writeGeneration) return;
      settings = sanitizeSettings(form.getSnapshot().value);
      reapply();
      syncStore();
    };
    // Keep the preview responsive, but restore the accepted Host value when
    // a read-only/unavailable form or a failed transport refuses the write.
    const snapshot = form.getSnapshot();
    if (snapshot.status !== "ready" || !snapshot.writable) {
      restore();
      return;
    }
    void write().then((accepted) => { if (!accepted) restore(); }, restore);
  };

  ctx.effect(() => ctx.locale.register(LOCALE_NS, { zh, en }), "dsh-codex-theme: dictionaries");

  ctx.effect(() => {
    installPanelStyles();
    return removePanelStyles;
  }, "dsh-codex-theme: panel styles");

  ctx.effect(
    () =>
      ctx.on("theme/change", () => {
        syncTheme();
      }),
    "dsh-codex-theme: appearance sync",
  );

  ctx.effect(() => {
    reapply();
    const unsubscribe = form.subscribe(() => {
      const next = sanitizeSettings(form.getSnapshot().value);
      if (snapshotOf(next) === snapshotOf(settings)) return;
      settings = next;
      reapply();
      syncStore();
    });
    return () => {
      active = false;
      unsubscribe();
      release();
      removeScaleStyles();
    };
  }, "dsh-codex-theme: live theme overrides");

  const setThemePreset = (mode: "light" | "dark", index: number) => {
    const field = mode === "light" ? "lightPreset" : "darkPreset";
    settings = { ...settings, [field]: index };
    syncStore();
    reapply();
    persist(() => form.set(field, index));
  };

  const setFont = (field: "uiFont" | "uiCjkFont" | "uiFontSize" | "workspaceFont" | "workspaceCjkFont" | "workspaceFontSize" | "codeFont" | "codeCjkFont" | "codeFontSize", value: string | number) => {
    settings = { ...settings, [field]: value };
    syncStore();
    reapply();
    persist(() => {
      const raw = form.getSnapshot().value;
      const latin = field === "uiFont" || field === "uiCjkFont" ? "uiFont"
        : field === "workspaceFont" || field === "workspaceCjkFont" ? "workspaceFont" : undefined;
      if (latin !== undefined && (CJK_FONT_CANDIDATES as readonly unknown[]).includes(raw?.[latin])) {
        const cjk = latin === "uiFont" ? "uiCjkFont" : "workspaceCjkFont";
        // Commit the migrated pair together: otherwise a CJK reset resurrects
        // the legacy font, or changing Latin silently discards the CJK choice.
        return form.mutate([
          { op: "set", path: [latin], value: field === latin ? value : "system" },
          { op: "set", path: [cjk], value: field === cjk ? value : sanitizeSettings(raw)[cjk] },
        ]);
      }
      return form.set(field, value);
    });
  };

  const resetTheme = () => {
    settings = sanitizeSettings(DEFAULT_SETTINGS);
    syncStore();
    reapply();
    persist(() => form.mutate(Object.entries(DEFAULT_SETTINGS).map(([field, value]) => ({ op: "set", path: [field], value }))));
  };

  /** 切换外观偏好：复用 DSH 内置 ui-theme 设置（持久化 + 即时生效）。 */
  const setAppearance = (preference: ThemePreference) => {
    ctx.theme.setTheme(preference);
  };

  const injectProps = (bound: typeof actions) => {
    actions = bound;
    syncStore();
    syncTheme();
    return { setThemePreset, setFont, resetTheme, setAppearance };
  };

  ctx.slots.inject("settings.section", () =>
    ctx.slots.register(
      {
        name: "settings.section",
        id: "dsh-codex-theme",
        order: 6,
        label: () => ctx.locale.bind(LOCALE_NS)("nav"),
        store,
        locale: LOCALE_NS,
        inject: injectProps,
      },
      ThemePanel,
    ),
  );
}
