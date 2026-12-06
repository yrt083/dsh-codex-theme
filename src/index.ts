/**
 * Host half of dsh-codex-theme:
 * 1. 导出 Config schema，由 DSH 写入活动 profile 的 cordis.patch.yml；
 * 2. 提供本机字体枚举路由（Windows Registry / macOS system_profiler，供外观面板过滤
 *    字体下拉，只显示实际安装的字体）。
 * 主题逻辑本身全部在 client half。
 */
import type { ServerResponse } from "node:http";
import { Config } from "./settings-schema.js";
import { FONTS_ROUTE, handleFontsRoute } from "./fonts-route.js";

export const name = "dsh-codex-theme";
export const inject: readonly string[] = [];
export { Config };

export interface SettingsContext {
  fiber: unknown;
  inject<Injected>(deps: string[], callback: (ctx: Injected) => void): void;
}

interface SettingsServiceContext {
  settings: { configure(options: { auto: boolean }, fiber: unknown): () => void };
  effect(callback: () => () => void): void;
}

export interface WebServerContext {
  effect(callback: () => (() => void) | void, label?: string): void;
  webServer: {
    register(config: {
      kind: "exact";
      path: string;
      handler: (req: unknown, res: ServerResponse) => void | Promise<void>;
    }): () => void;
  };
}

/** Register the settings section and the font enumeration route. */
export function apply(ctx: SettingsContext): void {
  ctx.inject<SettingsServiceContext>(["settings"], (settingsCtx) => {
    settingsCtx.effect(() => settingsCtx.settings.configure({ auto: false }, ctx.fiber));
  });
  ctx.inject<WebServerContext>(["webServer"], (httpCtx) => {
    httpCtx.effect(
      () =>
        httpCtx.webServer.register({
          kind: "exact",
          path: FONTS_ROUTE,
          handler: handleFontsRoute,
        }),
      "dsh-codex-theme: font enumeration route",
    );
  });
}
