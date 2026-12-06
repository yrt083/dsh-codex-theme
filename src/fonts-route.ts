/**
 * Host-side installed-font enumeration for the appearance panel.
 *
 * `document.fonts.check()` cannot distinguish missing families (they fall
 * through to a fallback face and report "available"), and the Local Font
 * Access API needs a permission Electron does not grant. So the host runs
 * `system_profiler` (macOS) or the Windows Fonts registry once, serving
 * matched candidates on a loopback route with a short cache. The panel uses this list
 * to show only fonts actually installed on the machine.
 */
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import type { ServerResponse } from "node:http";
import { CODE_FONT_CANDIDATES, UI_FONT_CANDIDATES } from "./defaults.js";

const execFileAsync = promisify(execFile);

/** 候选 CSS 族名 → macOS typeface 名 / Windows registry 名与字体文件名。 */
const MATCHERS: Readonly<Record<string, RegExp>> = {
  "Segoe UI": /^SegoeUI|segoeui[^\\/]*\.ttf$/i,
  // Windows' msyh TTC files contain both the text and UI family; localized
  // registry display names may not include the English CSS family name.
  "Microsoft YaHei": /^MicrosoftYaHei|msyh(?:bd|l)?\.ttc$/i,
  "Microsoft YaHei UI": /^MicrosoftYaHei|msyh(?:bd|l)?\.ttc$/i,
  "PingFang SC": /^PingFangSC/,
  "Hiragino Sans GB": /^HiraginoSansGB/,
  "Helvetica Neue": /^HelveticaNeue/,
  "Avenir Next": /^AvenirNext/,
  "Gill Sans": /^GillSans/,
  Futura: /^Futura/,
  Optima: /^Optima/,
  Baskerville: /^Baskerville/,
  "Songti SC": /^STSongti-SC/,
  STHeiti: /^STHeiti/,
  "Times New Roman": /^TimesNewRoman/,
  "SF Mono": /^SFMono/,
  Menlo: /^Menlo/,
  Monaco: /^Monaco/,
  "Maple Mono": /^MapleMono/,
  "0xProto Nerd Font Mono": /^0xProtoNFM/,
  "JetBrains Mono": /^JetBrainsMono/,
  "Fira Code": /^FiraCode/,
  "Cascadia Code": /^CascadiaCode/,
  "Courier New": /^CourierNew/,
  "PT Mono": /^PTMono/,
  "Andale Mono": /^AndaleMono/,
  "Google Sans Code": /^GoogleSansCode/,
  Consolas: /^Consolas|consola[biz]?\.ttf$/i,
  "Cascadia Mono": /^CascadiaMono/i,
};

const CACHE_TTL_MS = 10 * 60 * 1000;

let cached: string[] | null = null;
let cachedAt = 0;

/** 枚举本机安装的候选字体（结果缓存 10 分钟；失败返回空数组）。 */
export async function enumerateInstalledFonts(): Promise<string[]> {
  if (cached !== null && Date.now() - cachedAt < CACHE_TTL_MS) return cached;
  const available: string[] = [];
  let succeeded = false;
  try {
    if (process.platform === "win32") {
      const keys = [
        "HKLM\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Fonts",
        "HKCU\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Fonts",
      ];
      const entries: string[] = [];
      for (const key of keys) {
        try {
          const { stdout } = await execFileAsync("reg", ["query", key], { timeout: 10_000, maxBuffer: 4 * 1024 * 1024, windowsHide: true });
          succeeded = true;
          for (const line of stdout.split(/\r?\n/)) {
            const match = line.match(/^\s*(.*?)\s+REG_\w+\s+(.*?)\s*$/i);
            if (match) entries.push(`${match[1]} ${match[2]}`);
          }
        } catch { /* One registry hive may be unavailable; use the other. */ }
      }
      const normalized = entries.map((entry) => entry.replace(/[\s_-]+/g, "").toLowerCase());
      for (const candidate of [...UI_FONT_CANDIDATES, ...CODE_FONT_CANDIDATES]) {
        const matcher = MATCHERS[candidate];
        const familyKey = candidate.replace(/[\s_-]+/g, "").toLowerCase();
        if (normalized.some((entry) => entry.includes(familyKey)) || matcher !== undefined && normalized.some((entry) => matcher.test(entry))) {
          available.push(candidate);
        }
      }
    } else if (process.platform === "darwin") {
      const { stdout } = await execFileAsync("system_profiler", ["SPFontsDataType", "-json"], {
        timeout: 30_000,
        maxBuffer: 64 * 1024 * 1024,
      });
      const data = JSON.parse(stdout) as { SPFontsDataType?: { enabled?: string; typefaces?: { _name?: string }[] }[] };
      succeeded = true;
      const faces = new Set<string>();
      for (const item of data.SPFontsDataType ?? []) {
        if (item.enabled !== "yes") continue;
        for (const typeface of item.typefaces ?? []) {
          if (typeof typeface._name === "string") faces.add(typeface._name);
        }
      }
      for (const candidate of [...UI_FONT_CANDIDATES, ...CODE_FONT_CANDIDATES]) {
        const matcher = MATCHERS[candidate];
        if (matcher !== undefined && [...faces].some((name) => matcher.test(name))) available.push(candidate);
      }
    }
  } catch {
    // 枚举失败：返回空，客户端回退为显示全部候选。
  }
  if (succeeded) {
    cached = available;
    cachedAt = Date.now();
    return cached;
  }
  return available;
}

function sendJson(res: ServerResponse, status: number, value: unknown): void {
  const body = JSON.stringify(value);
  res.statusCode = status;
  res.setHeader("content-type", "application/json; charset=utf-8");
  res.setHeader("cache-control", "no-store");
  res.setHeader("x-content-type-options", "nosniff");
  res.end(body);
}

export const FONTS_ROUTE = "/api/dsh-codex-theme/fonts";

/** 字体枚举路由的 handler。 */
export async function handleFontsRoute(_req: unknown, res: ServerResponse): Promise<void> {
  sendJson(res, 200, { families: await enumerateInstalledFonts() });
}
