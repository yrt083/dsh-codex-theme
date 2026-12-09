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
import { ALL_FONT_CANDIDATES } from "./defaults.js";

const execFileAsync = promisify(execFile);

const normalize = (name: string): string => name.replace(/[\s_-]+/g, "").toLowerCase();

/** Match a family plus known face styles, never arbitrary related families. */
function faces(...names: string[]): RegExp {
  return new RegExp(`^(?:${names.map(normalize).join("|")})(?:(?:extra|ultra|semi|demi)?(?:light|bold|black|condensed|expanded)|regular|normal|roman|medium|thin|heavy|italic|oblique|book|psmt|mt|w[1-9])*$`, "i");
}

/** 候选 CSS 族名 → macOS PostScript / Windows registry family aliases。 */
const MATCHERS: Readonly<Record<string, RegExp>> = {
  "Segoe UI": faces("Segoe UI"),
  Inter: faces("Inter"),
  // Windows' msyh TTC files contain both the text and UI family; localized
  // registry display names may not include the English CSS family name.
  "Microsoft YaHei": faces("Microsoft YaHei", "Microsoft YaHei UI", "微软雅黑", "微软雅黑 UI"),
  "Microsoft YaHei UI": faces("Microsoft YaHei", "Microsoft YaHei UI", "微软雅黑", "微软雅黑 UI"),
  "PingFang SC": faces("PingFang SC", "苹方简体"),
  "Hiragino Sans GB": faces("Hiragino Sans GB", "冬青黑体简体中文"),
  "Helvetica Neue": faces("Helvetica Neue"),
  "Avenir Next": faces("Avenir Next"),
  "Gill Sans": faces("Gill Sans"),
  Futura: faces("Futura"),
  Optima: faces("Optima"),
  Baskerville: faces("Baskerville"),
  "Songti SC": faces("STSongti SC", "Songti SC", "宋体简体"),
  STHeiti: faces("STHeiti", "STHeiti SC", "STHeiti TC", "华文黑体"),
  "Noto Sans SC": faces("Noto Sans SC"),
  "Source Han Sans SC": faces("Source Han Sans SC", "思源黑体"),
  "Noto Serif SC": faces("Noto Serif SC"),
  "Source Han Serif SC": faces("Source Han Serif SC", "思源宋体"),
  "LXGW WenKai": faces("LXGW WenKai", "霞鹜文楷"),
  "HarmonyOS Sans SC": faces("HarmonyOS Sans SC"),
  MiSans: faces("MiSans"),
  "Sarasa Mono SC": faces("Sarasa Mono SC", "更纱黑体 Mono SC"),
  SimSun: faces("SimSun", "宋体"),
  SimHei: faces("SimHei", "黑体"),
  KaiTi: faces("KaiTi", "楷体"),
  FangSong: faces("FangSong", "仿宋"),
  "Times New Roman": faces("Times New Roman"),
  "SF Mono": faces("SF Mono"),
  Menlo: faces("Menlo"),
  Monaco: faces("Monaco"),
  "Maple Mono": faces("Maple Mono"),
  "Maple Mono NF CN": faces("Maple Mono NF CN"),
  "0xProto Nerd Font Mono": faces("0xProto Nerd Font Mono", "0xProtoNFM"),
  "JetBrains Mono": faces("JetBrains Mono"),
  "Fira Code": faces("Fira Code"),
  "Cascadia Code": faces("Cascadia Code"),
  "Courier New": faces("Courier New", "CourierNewPS"),
  "PT Mono": faces("PT Mono"),
  "Andale Mono": faces("Andale Mono"),
  "Google Sans Code": faces("Google Sans Code"),
  Consolas: faces("Consolas"),
  "Cascadia Mono": faces("Cascadia Mono"),
};

/** Exact Windows TTC/file aliases also cover localized registry display names. */
const FILE_MATCHERS: Readonly<Record<string, RegExp>> = {
  "Segoe UI": /^segoeui(?:b|i|z|l|sl|sb)?\.ttf$/i,
  "Microsoft YaHei": /^msyh(?:bd|l)?\.ttc$/i,
  "Microsoft YaHei UI": /^msyh(?:bd|l)?\.ttc$/i,
  SimSun: /^simsun\.ttc$/i,
  SimHei: /^simhei\.ttf$/i,
  KaiTi: /^simkai\.ttf$/i,
  FangSong: /^simfang\.ttf$/i,
  Consolas: /^consola[biz]?\.ttf$/i,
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
      const names: string[] = [];
      const files: string[] = [];
      for (const key of keys) {
        try {
          const { stdout } = await execFileAsync("reg", ["query", key], { timeout: 10_000, maxBuffer: 4 * 1024 * 1024, windowsHide: true });
          succeeded = true;
          for (const line of stdout.split(/\r?\n/)) {
            const match = line.match(/^\s*(.*?)\s+REG_\w+\s+(.*?)\s*$/i);
            if (match) {
              names.push(...match[1].replace(/\s*\([^)]*\)\s*$/, "").split("&").map(normalize));
              files.push(match[2].split(/[\\/]/).pop() ?? "");
            }
          }
        } catch { /* One registry hive may be unavailable; use the other. */ }
      }
      for (const candidate of ALL_FONT_CANDIDATES) {
        const matcher = MATCHERS[candidate];
        const fileMatcher = FILE_MATCHERS[candidate];
        if (names.some((name) => matcher?.test(name)) || files.some((file) => fileMatcher?.test(file))) {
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
          if (typeof typeface._name === "string") faces.add(normalize(typeface._name));
        }
      }
      for (const candidate of ALL_FONT_CANDIDATES) {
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
