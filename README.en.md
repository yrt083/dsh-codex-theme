# @yrt083/dsh-codex-theme

[![npm version](https://img.shields.io/npm/v/%40yrt083%2Fdsh-codex-theme?logo=npm)](https://www.npmjs.com/package/@yrt083/dsh-codex-theme)

English | [中文](README.md)

A Codex theme appearance plugin for DeepSeek Harness (DSH) `0.2.2-rc.5`: turns the Codex theme configuration (`codex-theme-v1`, including the default Codex palette plus 80 light/dark presets) into a switchable, font-customizable appearance plugin for DSH.

> This fork (`v0.5.1`) is based on [Lxd-Ashe/dsh-codex-theme](https://github.com/Lxd-Ashe/dsh-codex-theme) and adds compatibility with DSH `0.2.2-rc.5` (Config Forms API), Windows installed-font detection, separate English/Chinese font customization for UI, Workspace, and Code, and npm publishing (`@yrt083/dsh-codex-theme`) for built-in updates in DSH.

## Features

- **80+ theme presets**: built-in Codex default palette (light accent `#339CFF` / dark accent `#0169CC`) plus 80 Codex theme presets (26 light + 54 dark, 27 light / 55 dark options in total).
- **Three-way appearance switch**: switch Light / Dark / Follow system right inside the panel (synced with Settings → General) — no need to leave the plugin.
- **Single theme dropdown**: one dropdown that follows the active color scheme (each preset displays a 6-swatch preview strip); the chosen light and dark presets are remembered separately, restored automatically when switching back, and applied live.
- **UI / Workspace / Code font & size customization**:
  - Each area has separate **English (Latin) font, Chinese (CJK) font, and size** settings. Default sizes are `16px` for UI, `14px` for Workspace (sidebar and workspace list), and `13px` for Code, with a range of `9` to `32px`;
  - Workspace English supports both UI and monospace fonts. English and Chinese can each **Follow UI font**; following both naturally inherits the UI stack (monospace choices retain CJK sans-serif fallbacks so Windows does not fall back to SimSun);
  - When font detection succeeds with a non-empty result, dropdowns list installed candidates; if detection fails or returns no candidates, all candidates remain available. Choosing "System default" for both Latin and CJK leaves DSH's native font families untouched; a custom choice in either slot builds a combined stack. Saved fonts missing from a non-empty detection result remain selectable and are labeled "(unavailable)".
- **Persistence & one-click reset**: DSH Config Forms persist all settings to the active profile's `cordis.patch.yml`, surviving restarts; "Reset" atomically resets all 11 fields to defaults, and read-only or failed writes automatically roll back to the accepted Host state. Legacy UI/workspace Chinese font choices migrate in memory to the corresponding CJK fields, resetting the Latin fields to `system`; an existing valid custom CJK choice takes precedence. Editing either font slot persists the migrated pair atomically so resetting CJK remains effective.
- **Built-in updates**: when installed from npm (`@yrt083/dsh-codex-theme`), new versions can be checked and installed directly inside DSH's **Plugins** sidebar.
- **Opt out anytime**: disable or uninstall the plugin under DSH's **Plugins** sidebar to release all token overrides and injected styles and return immediately to the native DSH look.

## Screenshots

**Dark theme (Codex default)**

![Dark theme (Codex default)](docs/dark-theme.png)

**Light theme (Codex default)**

![Light theme (Codex default)](docs/light-theme.png)

## How It Works

This is a DSH two-half plugin (host + client):

- **Host half** (`lib/index.js`):
  1. Exports a Schemastery Host `Config` with 11 `.volatile()` fields (`lightPreset`, `darkPreset`, `uiFont`, `uiCjkFont`, `uiFontSize`, `workspaceFont`, `workspaceCjkFont`, `workspaceFontSize`, `codeFont`, `codeCjkFont`, `codeFontSize`); the three `*CjkFont` fields default to `system`, and the existing `*Font` fields select Latin fonts. DSH exposes the entry id `dsh-codex-theme` as the settings namespace and persists edits in the active profile's `cordis.patch.yml`. Calls `settings.configure({ auto: false }, ctx.fiber)` to hide the auto-generated generic settings page in favor of the custom panel;
  2. Registers an installed-font enumeration route (`/api/dsh-codex-theme/fonts`) used by the appearance panel to filter font dropdowns to actually installed candidates.
- **Client half** (`lib/client.js`):
  1. Reads and writes Host Config via `ctx.configForms` (using atomic `mutate` on reset for all 11 fields, rolling back optimistic previews when read-only or rejected), and injects the "Codex Theme" panel into `settings.section`;
  2. Composes color and typography overrides via `ctx.theme.overrideTokens`:
     - **Color derivation** (`derive.ts`): `surface` → background surface ladder, `ink` → text, borders, and interactive rgba states, `accent` → brand/button/highlight and business accent slots, `contrast` → secondary text (`--dsw-alias-label-secondary`), `diffAdded` / `diffRemoved` → success/error semantic tokens, `sidebar` → sidebar fill (derived from `ink`/`surface` when empty); `skill` is retained in preset data for the 6-swatch preview strip and does not participate in token derivation;
     - **Typography overrides** (`fonts.ts`): shifts the `--dsw-font-*` size ladder relative to DSH defaults (`16px` UI / `13px` code) and sets `--dsh-content-font-size` and `--dsh-code-font-size`; overrides `--dsw-font-family`, `--ds-font-family-code`, and `--dsw-font-mono` only when the area's Latin or CJK choice is non-`system`, leaving DSH-owned `--dsh-font-family-*` variables untouched. Latin precedes CJK, and custom CJK precedes macOS system fonts; also resolves the workspace font stack (`resolveWorkspaceFontStack`);
     - **Sidebar font & scaling** (`scale.ts`): injects a plugin-managed `<style>` sheet driven by Workspace/UI Latin and CJK choices and `workspaceFontSize - 14` for sidebar, workspace list, and portal font family and hardcoded px scaling, and aligns chat body/composer font-weight to `--dsw-font-base-16-font-weight` (`430`); cleaned up automatically on unload;
  3. The override layer applies per light/dark appearance, is decoupled from DSH's built-in theme preference, is unaffected by settings sync/reconnect fallbacks, and reacts immediately to the three-way appearance switch.

The preset table `src/client/presets.ts` is generated by `scripts/build-presets.mjs` from the Codex theme configuration (a VS Code-style `colors`/`tokenColors` manifest). It is committed so builds do not depend on external files; regenerate with `node scripts/build-presets.mjs [path/to/codex-themes.json]` (or set `CODEX_THEMES_JSON`).

## Supported Platforms & Compatibility

The plugin targets the DSH Web GUI and runs wherever DSH runs — **both macOS and Windows are supported**:

- **Compatibility**: Node.js `>=20`, DSH `>=0.2.2-rc.5 <0.3.0`;
- **Cross-platform consistency**: theme derivation, typography tokens, and settings persistence are OS-independent and behave identically on macOS and Windows;
- **Installed-font detection**:
  - macOS uses `system_profiler SPFontsDataType -json` (e.g. PingFang SC, SF Mono, Menlo, Monaco);
  - Windows queries the `HKLM` / `HKCU` `Windows NT\CurrentVersion\Fonts` registry (including Segoe UI, Microsoft YaHei / Microsoft YaHei UI, Consolas, Cascadia Mono / Code);
  - Also includes cross-platform UI/coding fonts such as Inter, JetBrains Mono, Fira Code, Maple Mono / Maple Mono NF CN, Sarasa Mono SC, 0xProto Nerd Font Mono, and Google Sans Code;
  - Successful detections are cached for 10 minutes; transient failures are not cached so subsequent requests retry. Failed or empty detection and unsupported platforms fall back to showing all candidates;
- **Rendering & scaling**: DSH's `ui-layout` presents the merged `theme.overrideTokens` snapshot; the plugin no longer writes body theme styles directly. Sidebar scaling selectors are verified against `0.2.2-rc.5`; if CSS Module hashes change in other DSH versions, only sidebar font scaling is affected, not theme colors or content/code typography.

## Installation

> Requires Node.js ≥ 20 and DSH `0.2.2-rc.5` (declared range `>=0.2.2-rc.5 <0.3.0`, with the `dsh` command available). This release targets the new Config Forms API and neither supports nor migrates legacy `$DSH_HOME/settings.yaml` settings.

### Option 1: Install from npm (recommended, supports DSH built-in updates)

In DSH's sidebar under **Plugins → Add plugin**, enter `@yrt083/dsh-codex-theme`, or run this in the DSH Desktop built-in terminal (or any terminal with the DSH CLI):

```bash
dsh plugin add @yrt083/dsh-codex-theme
```

> When using the standalone `dsh` CLI without a default profile configured, specify it explicitly: `dsh plugin --profile <profile-name> add @yrt083/dsh-codex-theme`.

Restart DSH (the Desktop app or `dsh web`) for the plugin to take effect. Installing from npm enables built-in version checks and one-click updates in DSH's Plugin Manager.

> If you previously installed from `github:yrt083/dsh-codex-theme`, uninstall the old Git install first (`dsh plugin remove dsh-codex-theme` or via Plugin Manager) and reinstall `@yrt083/dsh-codex-theme` from npm. Your existing theme and font settings are preserved.

### Option 2: Build from source

```bash
git clone https://github.com/yrt083/dsh-codex-theme.git
cd dsh-codex-theme
pnpm install
pnpm run build          # produces lib/index.js (host) and lib/client.js (client bundle)

# install into your profile as a local link (Windows example: link:D:/path/to/dsh-codex-theme)
dsh plugin add link:/absolute/path/to/dsh-codex-theme
# with the standalone dsh CLI, specify the profile explicitly:
#   dsh plugin --profile <profile-name> add link:/absolute/path/to/dsh-codex-theme
```

Restart DSH (the Desktop app or `dsh web`) for the plugin to take effect.

### Update

- **Installed from npm**: open the **Plugins** sidebar in DSH → select `@yrt083/dsh-codex-theme` → use the **Versions** section at the bottom to check and update with one click.
- **Previously installed from GitHub**: uninstall the old `dsh-codex-theme` first (`dsh plugin remove dsh-codex-theme` or via Plugin Manager), then install `@yrt083/dsh-codex-theme` using Option 1; your existing theme and font settings are preserved.

### Uninstall

```bash
dsh plugin remove @yrt083/dsh-codex-theme
```

You can also disable or uninstall the plugin under DSH's **Plugins** sidebar.

## Build & Verification

```bash
pnpm install
pnpm run build       # produces lib/index.js and lib/client.js
pnpm run typecheck   # TypeScript type check
pnpm test            # runs scripts/verify.mjs after build: checks Host Config projection, font route & retry caching, atomic reset/rollback, font fallback, style disposal, and 0.2.2-rc.5 workspace font & scaling rules
```

## Project Layout

```
├── .github/workflows/
│   └── publish-npm.yml         # npm OIDC Trusted Publishing workflow triggered by v* tags
├── lib/                        # build output (host + client)
├── docs/                       # screenshots (dark / light theme)
├── scripts/
│   ├── build-presets.mjs       # generates the preset table from the Codex theme config
│   └── verify.mjs              # post-build regression checks for DSH 0.2.2-rc.5
├── src/
│   ├── index.ts                # host: exports Config schema, hides auto settings page + font route
│   ├── defaults.ts             # data model, defaults, and UI/workspace/code font candidate lists
│   ├── fonts-route.ts          # installed-font enumeration (macOS system_profiler / Windows registry)
│   ├── settings-schema.ts      # Schemastery volatile Config schema (11 fields)
│   └── client/
│       ├── index.ts            # client entry: configForms sync, overrideTokens, slot registration
│       ├── ThemePanel.tsx      # "Codex Theme" settings panel component
│       ├── derive.ts           # Codex knobs → DSH --dsw-* token derivation
│       ├── fonts.ts            # font families, workspace font stack, and size ladder tokens
│       ├── scale.ts            # sidebar/workspace font, hardcoded font scaling & chat weight alignment
│       ├── presets.ts          # generated light/dark theme preset table
│       ├── store.ts            # panel state store (settings snapshot + active color scheme)
│       ├── settings-model.ts   # runtime range/enum validation for settings
│       └── panel.css           # panel stylesheet (injected inline)
├── dsh.plugin.json             # DSH plugin manifest (id: dsh-external/dsh-codex-theme)
├── cordis.patch.yml            # bundle patch: mounts the plugin row (@yrt083/dsh-codex-theme)
└── build.mjs                   # esbuild build script
```

## License

This project is licensed under the [MIT](LICENSE) open source license.
