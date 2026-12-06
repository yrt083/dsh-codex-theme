/** Regression checks for the DSH 0.2.2-rc.5 migration; run after build. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { build } from 'esbuild';
import z from '@deepseek-ai/schemastery';
import * as host from '../lib/index.js';

const pkg = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
const pluginManifest = JSON.parse(fs.readFileSync(new URL('../dsh.plugin.json', import.meta.url), 'utf8'));
const cordisPatch = fs.readFileSync(new URL('../cordis.patch.yml', import.meta.url), 'utf8');
assert.equal(pluginManifest.version, pkg.version, 'dsh.plugin.json version matches package.json');
assert.match(cordisPatch, new RegExp(`name:\\s*['"]?${pkg.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}['"]?`),
  'cordis.patch.yml mounts the npm package name');
assert.equal(pkg.dsh?.bundle?.patch, './cordis.patch.yml', 'package.json declares dsh.bundle.patch');

const fields = ['lightPreset', 'darkPreset', 'uiFont', 'uiFontSize', 'workspaceFont', 'workspaceFontSize', 'codeFont', 'codeFontSize'];
assert.equal(host.Config.type, 'object');
assert.deepEqual(Object.keys(host.Config.dict), fields);
// Exercise the Host's structural projection with the separately bundled schema.
const projected = new z(host.Config.toJSON());
for (const field of fields) assert.equal(projected.dict[field].meta.volatile, true);
const validated = host.Config['~standard'].validate({});
assert.equal(validated.issues, undefined);
assert.equal(validated.value.uiFont.get(), 'system');
assert.equal(validated.value.workspaceFont.get(), 'system');
assert.equal(validated.value.codeFontSize.get(), 13);

let route;
let presentationOwner;
const fiber = {};
const hostDisposers = [];
host.apply({
  fiber,
  inject(deps, callback) {
    callback({
      effect(effect) { hostDisposers.push(effect()); },
      settings: { configure(options, owner) {
        assert.deepEqual(options, { auto: false });
        presentationOwner = owner;
        return () => {};
      } },
      webServer: { register(config) { route = config; return () => {}; } },
    });
  },
});
assert.equal(presentationOwner, fiber);
assert.equal(route.path, '/api/dsh-codex-theme/fonts');
let response;
await route.handler({}, {
  setHeader() {},
  end(body) { response = JSON.parse(body); },
});
assert.ok(Array.isArray(response.families));
assert.equal(new Set(response.families).size, response.families.length);
if (process.platform === 'win32') {
  assert.ok(response.families.includes('Segoe UI'), 'Windows system UI font detected');
  assert.ok(response.families.includes('Consolas'), 'Windows system code font detected');
}
console.log(`Host Config projection and ${process.platform} font route: PASS (${response.families.join(', ')})`);

const defaults = Object.fromEntries(fields.map(field => [field, projected.dict[field].meta.default]));
let client;
let state;
let section;
let component;
let subscriber;
let tokens;
let layer = 0;
const writes = [];
const disposers = [];
const previousProfile = { ...defaults };
delete previousProfile.workspaceFont;
let snapshot = { status: 'ready', writable: true, revision: 1, value: previousProfile };
let accept = true;
let reject = false;
let hookCursor = 0;
const hookState = [];
const hookEffects = new Set();
let installedFamilies = [];
const flush = () => new Promise(resolve => setImmediate(resolve));
const settle = () => reject ? Promise.reject(new Error('offline')) : Promise.resolve(accept);
const jsx = (type, props) => ({ type, props });
const originalFamilies = { text: 'DSH UI', code: 'DSH Code', terminal: 'DSH Terminal' };
const bodyStyle = new Map();
let appliedTokens = [];
function present(fontTokens, fontFamilies = originalFamilies) {
  for (const [role, value] of Object.entries(fontFamilies)) {
    const variable = `--dsh-font-family-${role}`;
    if (value === '') bodyStyle.delete(variable);
    else bodyStyle.set(variable, value);
  }
  // ThemePresenter.apply publishes Host fonts, removes its previous tokens,
  // and only then writes the active snapshot's tokens.
  for (const name of appliedTokens) bodyStyle.delete(name);
  appliedTokens = [];
  for (const [name, modes] of Object.entries(fontTokens)) {
    bodyStyle.set(name, modes.dark);
    appliedTokens.push(name);
  }
}
function assertDshFamilies(reason) {
  for (const [role, value] of Object.entries(originalFamilies)) {
    assert.equal(bodyStyle.get(`--dsh-font-family-${role}`), value, `${reason}: preserves DSH ${role} font`);
  }
}
const styles = [];
const detachStyle = style => {
  const index = styles.indexOf(style);
  if (index >= 0) styles.splice(index, 1);
};
const document = {
  head: { appendChild(style) { styles.push(style); } },
  createElement(tagName) {
    return { tagName, dataset: {}, textContent: '', remove() { detachStyle(this); } };
  },
  querySelector(selector) {
    const pluginCss = selector.match(/data-plugin-css="([^"]+)"/)?.[1];
    return styles.find(style => style.dataset.pluginCss === pluginCss) ?? null;
  },
  querySelectorAll(selector) {
    return selector === 'style[data-plugin="dsh-codex-theme"]'
      ? styles.filter(style => style.dataset.plugin === 'dsh-codex-theme')
      : [];
  },
};
const context = {
  console,
  document,
  fetch: async () => ({ ok: true, json: async () => ({ families: installedFamilies }) }),
  window: { __ModuleLoader__: { load(module) {
    assert.equal(module.id, pkg.name, 'client ModuleLoader id matches package.json name');
    client = module.factory(id => {
      if (id === '@deepseek-ai/dsh-client-store') return { defineStore(spec) { state = spec.init(); return spec; } };
      if (id === 'react/jsx-runtime') return { jsx, jsxs: jsx };
      if (id === 'react') return {
        useMemo: fn => fn(),
        useState(initial) {
          const index = hookCursor++;
          if (!(index in hookState)) hookState[index] = initial;
          return [hookState[index], value => { hookState[index] = value; }];
        },
        useEffect(effect) {
          const index = hookCursor++;
          if (!hookEffects.has(index)) { hookEffects.add(index); effect(); }
        },
      };
      throw new Error(`Unexpected dependency: ${id}`);
    });
  } } },
};
vm.runInNewContext(fs.readFileSync(new URL('../lib/client.js', import.meta.url), 'utf8'), context);
assert.deepEqual(Array.from(client.inject), ['theme', 'slots', 'locale', 'configForms']);
client.apply({
  configForms: { get(namespace) {
    assert.equal(namespace, 'dsh-codex-theme');
    return {
      getSnapshot: () => snapshot,
      subscribe(listener) { subscriber = listener; return () => { subscriber = undefined; }; },
      set(field, value) { writes.push({ field, value }); return settle(); },
      mutate(ops) { writes.push({ ops }); return settle(); },
    };
  } },
  theme: {
    getTheme: () => ({ preference: 'system', active: { colorScheme: 'dark' } }),
    setTheme() {},
    overrideTokens(source, value) {
      assert.equal(source, 'dsh-codex-theme');
      const current = ++layer;
      tokens = value;
      present(value);
      return () => { if (current === layer) { tokens = undefined; present({}); } };
    },
  },
  slots: {
    inject(_name, register) { disposers.push(register()); },
    register(options, view) { section = options; component = view; return () => {}; },
  },
  locale: { register: () => () => {}, bind: () => key => key },
  effect(effect) { disposers.push(effect()); },
  on: () => () => {},
});
assert.equal(styles.filter(style => style.dataset.plugin === 'dsh-codex-theme').length, 2,
  'apply installs panel and scale styles under plugin lifecycle');
const actions = section.inject({
  syncSettings(value) { state.settings = value; },
  syncTheme(scheme, preference) { Object.assign(state, { scheme, preference }); },
});
const scaleStyle = document.querySelector('style[data-plugin-css="dsh-codex-theme/scale"]');
assert.equal(state.settings.workspaceFont, 'system', 'older profiles follow the UI font');
assert.doesNotMatch(scaleStyle.textContent, /font-family:/);
actions.setFont('uiFont', 'Segoe UI');
actions.setFont('codeFont', 'Consolas');
actions.setFont('codeFontSize', 17);
assert.equal(tokens['--dsh-code-font-size'].dark, '17px');
assert.match(tokens['--dsw-font-family'].dark, /Segoe UI/);
assert.match(tokens['--ds-font-family-code'].dark, /Consolas/);
assertDshFamilies('custom fonts');
const beforeWorkspaceFont = tokens;
const defaultScaleCss = scaleStyle.textContent;
actions.setFont('workspaceFont', 'SF Mono');
assert.equal(state.settings.workspaceFont, 'SF Mono');
assert.deepEqual(writes.at(-1), { field: 'workspaceFont', value: 'SF Mono' });
assert.match(scaleStyle.textContent, /font-family:"SF Mono",[^}]*"Microsoft YaHei", monospace!important/);
assert.deepEqual(tokens, beforeWorkspaceFont, 'workspace font preserves typography tokens');
assertDshFamilies('custom workspace font');
actions.setFont('workspaceFont', 'system');
assert.deepEqual(writes.at(-1), { field: 'workspaceFont', value: 'system' });
assert.equal(scaleStyle.textContent, defaultScaleCss, 'follow UI removes the workspace font-family override');
assert.deepEqual(tokens, beforeWorkspaceFont);
assertDshFamilies('workspace font follows UI');
actions.setFont('uiFont', 'system');
actions.setFont('codeFont', 'system');
assertDshFamilies('custom -> system');
assert.equal(bodyStyle.has('--dsw-font-family'), false);
assert.equal(bodyStyle.has('--ds-font-family-code'), false);
actions.setFont('uiFont', 'Segoe UI');
actions.setFont('codeFont', 'Consolas');
actions.setFont('workspaceFont', 'SF Mono');
actions.setFont('uiFontSize', 20);
actions.setFont('workspaceFontSize', 18);
actions.setThemePreset('light', 1);
actions.setThemePreset('dark', 1);
for (const field of fields) assert.notEqual(state.settings[field], defaults[field], `${field} is customized before reset`);
const beforeReset = writes.length;
actions.resetTheme();
assert.equal(writes.length, beforeReset + 1, 'reset sends exactly one write');
assert.equal(writes.at(-1).ops.length, 8);
assert.deepEqual(Array.from(writes.at(-1).ops, op => op.path[0]), fields);
for (const op of writes.at(-1).ops) {
  assert.equal(op.op, 'set');
  assert.equal(op.path.length, 1);
  assert.equal(op.value, defaults[op.path[0]]);
}
assert.deepEqual({ ...state.settings }, defaults, 'reset restores all eight settings');
assert.equal(scaleStyle.textContent, defaultScaleCss);
assert.equal(tokens['--ds-font-family-code'], undefined, 'system font releases plugin code family');
assertDshFamilies('custom -> resetTheme');
await flush();
accept = false;
actions.setFont('uiFontSize', 25);
await flush();
assert.equal(state.settings.uiFontSize, 16, 'refused writes restore accepted Host state');
reject = true;
actions.setFont('uiFontSize', 24);
await flush();
assert.equal(state.settings.uiFontSize, 16, 'transport failures restore accepted Host state');
snapshot = { ...snapshot, writable: false };
const beforeReadonly = writes.length;
actions.setFont('uiFontSize', 22);
assert.equal(writes.length, beforeReadonly, 'read-only form sends no write');
snapshot = { ...snapshot, writable: true, value: { ...defaults, uiFontSize: 19, workspaceFont: 'JetBrains Mono' } };
subscriber();
assert.equal(tokens['--dsh-content-font-size'].dark, '19px');
assert.match(scaleStyle.textContent, /font-family:"JetBrains Mono"/);
snapshot = { ...snapshot, value: { ...snapshot.value, workspaceFont: 'Unknown font' } };
subscriber();
assert.equal(state.settings.workspaceFont, 'system');
assert.doesNotMatch(scaleStyle.textContent, /font-family:/);

// Render the panel with a tiny hooks adapter, then accept an empty font response.
const renderPanel = () => {
  hookCursor = 0;
  return component({ t: key => key === 'font.unavailable' ? '{font} (unavailable)' : key,
    useStore: selector => selector(state), ...actions });
};
renderPanel();
await flush();
const tree = renderPanel();
const rows = [];
const fontRowIds = ['codex-ui-font', 'codex-workspace-font', 'codex-code-font'];
function walk(node) {
  if (!node || typeof node !== 'object') return;
  if (fontRowIds.includes(node.props?.id)) rows.push(node);
  const children = node.props?.children;
  for (const child of Array.isArray(children) ? children.flat() : [children]) walk(child);
}
walk(tree);
assert.deepEqual(rows.map(row => row.props.id), fontRowIds);
for (const row of rows) assert.ok(row.props.options.length > 2, 'empty font response shows all candidates');
const workspaceRow = rows[1];
assert.equal(workspaceRow.props.label, 'font.workspaceFamily');
assert.equal(workspaceRow.props.options[0].id, 'system');
assert.equal(workspaceRow.props.options[0].label, 'font.followUi');
const workspaceOptionIds = Array.from(workspaceRow.props.options, option => option.id);
assert.deepEqual(workspaceOptionIds.slice(1), [...rows[0].props.options.slice(1), ...rows[2].props.options.slice(1)].map(option => option.id));
assert.equal(new Set(workspaceOptionIds).size, workspaceOptionIds.length);

// Remount with a non-empty installed-font response and a synced font missing locally.
installedFamilies = ['Segoe UI', 'Cascadia Mono'];
snapshot = { ...snapshot, value: { ...snapshot.value, workspaceFont: 'SF Mono' } };
subscriber();
hookState.length = 0;
hookEffects.clear();
renderPanel();
await flush();
rows.length = 0;
walk(renderPanel());
assert.deepEqual(rows.map(row => row.props.id), fontRowIds);
assert.equal(rows[1].props.value, 'SF Mono');
assert.deepEqual(Array.from(rows[1].props.options, option => option.id), ['system', 'Segoe UI', 'Cascadia Mono', 'SF Mono']);
assert.equal(rows[1].props.options.at(-1).label, 'SF Mono (unavailable)');
assert.deepEqual(Array.from(rows[0].props.options, option => option.id), ['system', 'Segoe UI']);
assert.deepEqual(Array.from(rows[2].props.options, option => option.id), ['system', 'Cascadia Mono']);
accept = true;
reject = false;
rows[1].props.onChange('Cascadia Mono');
assert.deepEqual(writes.at(-1), { field: 'workspaceFont', value: 'Cascadia Mono' });
actions.setFont('uiFont', 'Segoe UI');
actions.setFont('codeFont', 'Consolas');
for (const dispose of disposers.reverse()) dispose?.();
assert.equal(tokens, undefined, 'unload releases the current override layer');
assert.equal(subscriber, undefined);
assertDshFamilies('dispose custom font overrides');
assert.equal(document.querySelectorAll('style[data-plugin="dsh-codex-theme"]').length, 0,
  'effect disposal removes every plugin-owned style element');
console.log('Client configForms, atomic reset, rollback, font fallback and zero-style disposal: PASS');
console.log('ThemePresenter write-then-remove: custom -> system / reset / dispose preserves DSH fonts: PASS');

const pure = await build({
  stdin: { contents: `export { buildScaleCss } from "./src/client/scale.ts";
    export { sanitizeSettings } from "./src/client/settings-model.ts";
    export { WORKSPACE_FONT_CANDIDATES } from "./src/defaults.ts";`, resolveDir: process.cwd() },
  bundle: true, write: false, format: 'esm', platform: 'node',
});
const { buildScaleCss, sanitizeSettings, WORKSPACE_FONT_CANDIDATES } = await import(`data:text/javascript;base64,${Buffer.from(pure.outputFiles[0].text).toString('base64')}`);
for (const workspaceFont of [undefined, null, 42, false, {}, ['SF Mono'], '', 'Unknown font', 'Foo; color: red']) {
  assert.equal(sanitizeSettings({ workspaceFont }).workspaceFont, 'system');
}
for (const workspaceFont of ['system', ...WORKSPACE_FONT_CANDIDATES]) {
  assert.equal(sanitizeSettings({ workspaceFont }).workspaceFont, workspaceFont);
}
console.log('Workspace font sanitizer and candidate allowlist: PASS');
const systemScaleCss = buildScaleCss(0, 'system');
assert.doesNotMatch(systemScaleCss, /font-family:/);
const monoScaleCss = buildScaleCss(0, 'SF Mono');
const monoFamily = 'font-family:"SF Mono", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", monospace!important';
const [sidebarRule, ...scaleRules] = monoScaleCss.split('\n');
assert.equal(sidebarRule, `[data-slot="sidebar"],[data-slot="sidebar"] button,[data-slot="sidebar"] input,[data-slot="sidebar"] select,[data-slot="sidebar"] textarea{${monoFamily}}`);
for (const selector of ['[data-slot="sidebar"] .wnFoaW_title', '.wnFoaW_hoverTitle', '.GAkraW_renameInput', '.GAkraW_deleteStatus']) {
  const rule = scaleRules.find(line => line.startsWith(`${selector}{`));
  assert.ok(rule?.endsWith(`;${monoFamily}}`), `${selector} uses the workspace font with CJK fallback`);
}
for (const rule of scaleRules.slice(0, -1)) assert.ok(rule.endsWith(`;${monoFamily}}`));
assert.equal(scaleRules.map(line => line.replace(`;${monoFamily}`, '')).join('\n'), systemScaleCss,
  'workspace font preserves scale and weight declarations');
for (const delta of [-5, 2, 18]) {
  const monoRules = buildScaleCss(delta, 'SF Mono').split('\n').slice(1);
  assert.equal(monoRules.map(line => line.replace(`;${monoFamily}`, '')).join('\n'), buildScaleCss(delta, 'system'),
    `workspace font preserves scale and weight at delta ${delta}`);
}
assert.match(buildScaleCss(1, 'Segoe UI'), /font-family:"Segoe UI"/);
const css = buildScaleCss(2);
assert.match(css, /\.wnFoaW_time\{font-size:12px!important;[^}]*line-height:18px!important/);
assert.match(css, /data-message-bubble/);
assert.doesNotMatch(css, /x-Wl6W|SJMXQW|ozLDBG|VnbZpq|IS3SeW|Q7WfXG/);
const minimumScaleCss = buildScaleCss(-5);
assert.match(minimumScaleCss, /\.wnFoaW_time\{font-size:9px!important;[^}]*line-height:12px!important/);
for (const match of minimumScaleCss.matchAll(/font-size:(\d+)px!important(?:;font-weight:[^;}]*)?(?:;line-height:(\d+)px!important)?/g)) {
  const fontSize = Number(match[1]);
  const lineHeight = match[2] === undefined ? undefined : Number(match[2]);
  assert.ok(fontSize >= 9, `font-size floor: ${fontSize}px`);
  if (lineHeight !== undefined) assert.ok(lineHeight >= Math.max(12, fontSize + 2), `line-height floor: ${lineHeight}px at ${fontSize}px`);
}
console.log('DSH 0.2.2-rc.5 scale selector regression checks: PASS');

const fontRouteBundle = await build({
  entryPoints: ['src/fonts-route.ts'],
  bundle: true, write: false, format: 'cjs', platform: 'node',
});
const nodeRequire = createRequire(import.meta.url);
for (const platform of ['win32', 'darwin']) {
  let failing = true;
  let invocations = 0;
  const routeModule = { exports: {} };
  vm.runInNewContext(fontRouteBundle.outputFiles[0].text, {
    module: routeModule,
    exports: routeModule.exports,
    process: { platform },
    require(id) {
      if (id === 'node:util') return { ...nodeRequire(id), promisify(execFile) {
        // Node's real execFile has a custom promisifier returning both streams.
        return (...args) => new Promise((resolve, reject) => execFile(...args, (error, stdout, stderr) => {
          if (error) reject(error);
          else resolve({ stdout, stderr });
        }));
      } };
      assert.equal(id, 'node:child_process');
      return { execFile(_command, _args, _options, callback) {
        invocations++;
        const stdout = platform === 'win32'
          ? '    Segoe UI (TrueType)    REG_SZ    segoeui.ttf\n'
          : JSON.stringify({ SPFontsDataType: [{ enabled: 'yes', typefaces: [{ _name: 'Menlo-Regular' }] }] });
        queueMicrotask(() => callback(failing ? new Error('transient enumeration failure') : null, stdout, ''));
      } };
    },
  });
  const enumerate = routeModule.exports.enumerateInstalledFonts;
  assert.equal((await enumerate()).length, 0, `${platform}: failure falls back to empty`);
  const afterFailure = invocations;
  failing = false;
  const recovered = await enumerate();
  assert.ok(invocations > afterFailure, `${platform}: failure does not cache for ten minutes`);
  assert.ok(recovered.includes(platform === 'win32' ? 'Segoe UI' : 'Menlo'));
  const afterSuccess = invocations;
  await enumerate();
  assert.equal(invocations, afterSuccess, `${platform}: successful enumeration is cached`);
}
console.log('Font enumeration retries after failure and caches success on Windows/macOS: PASS');
