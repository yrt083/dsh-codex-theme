/** Regression checks for DSH 0.2.2-rc.5 and split Latin/CJK typography; run after build. */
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

// Keep this contract independent of DEFAULT_SETTINGS: deriving expectations from
// production defaults would miss an accidentally omitted/reordered field.
const defaults = {
  lightPreset: 0, darkPreset: 0,
  uiFont: 'system', uiCjkFont: 'system', uiFontSize: 16,
  workspaceFont: 'system', workspaceCjkFont: 'system', workspaceFontSize: 14,
  codeFont: 'system', codeCjkFont: 'system', codeFontSize: 13,
};
const fields = Object.keys(defaults);
assert.equal(host.Config.type, 'object');
assert.deepEqual(Object.keys(host.Config.dict), fields);
// Exercise the Host's structural projection with the separately bundled schema.
const projected = new z(host.Config.toJSON());
assert.deepEqual(Object.keys(projected.dict), fields);
const validated = host.Config['~standard'].validate({});
assert.equal(validated.issues, undefined);
for (const field of fields) {
  assert.equal(projected.dict[field].meta.volatile, true, `${field} is live-editable`);
  assert.equal(projected.dict[field].meta.default, defaults[field], `${field} projected default`);
  assert.equal(validated.value[field].get(), defaults[field], `${field} validated default`);
}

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
assert.equal(route.kind, 'exact');
assert.equal(route.path, '/api/dsh-codex-theme/fonts');
let response;
const responseHeaders = {};
const liveResponse = {
  setHeader(name, value) { responseHeaders[name] = value; },
  end(body) { response = JSON.parse(body); },
};
await route.handler({}, liveResponse);
assert.equal(liveResponse.statusCode, 200);
assert.deepEqual(responseHeaders, {
  'content-type': 'application/json; charset=utf-8',
  'cache-control': 'no-store',
  'x-content-type-options': 'nosniff',
});
assert.ok(Array.isArray(response.families));
assert.equal(new Set(response.families).size, response.families.length);
if (process.platform === 'win32') {
  assert.ok(response.families.includes('Segoe UI'), 'Windows system UI font detected');
  assert.ok(response.families.includes('Consolas'), 'Windows system code font detected');
}
console.log(`Host Config projection (11 volatile fields/defaults) and live ${process.platform} font route: PASS (${response.families.join(', ')})`);

const pure = await build({
  stdin: { contents: `export { buildScaleCss } from "./src/client/scale.ts";
    export { buildTypographyOverrides, resolveWorkspaceFontStack } from "./src/client/fonts.ts";
    export { sanitizeSettings } from "./src/client/settings-model.ts";
    export * from "./src/defaults.ts";
    export { LIGHT_PRESETS, DARK_PRESETS } from "./src/client/presets.ts";`, resolveDir: process.cwd() },
  bundle: true, write: false, format: 'esm', platform: 'node',
});
const {
  buildScaleCss, buildTypographyOverrides, resolveWorkspaceFontStack, sanitizeSettings,
  DEFAULT_SETTINGS, UI_LATIN_FONT_CANDIDATES, WORKSPACE_LATIN_FONT_CANDIDATES,
  CODE_LATIN_FONT_CANDIDATES, CJK_FONT_CANDIDATES, ALL_FONT_CANDIDATES, LIGHT_PRESETS, DARK_PRESETS,
} = await import(`data:text/javascript;base64,${Buffer.from(pure.outputFiles[0].text).toString('base64')}`);
assert.deepEqual(DEFAULT_SETTINGS, defaults);
for (const family of response.families) assert.ok(ALL_FONT_CANDIDATES.includes(family), `live route candidate: ${family}`);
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
delete previousProfile.uiCjkFont;
delete previousProfile.workspaceCjkFont;
delete previousProfile.codeCjkFont;
let snapshot = { status: 'ready', writable: true, revision: 1, value: previousProfile };
let accept = true;
let reject = false;
let hookCursor = 0;
const hookState = [];
const hookEffects = new Set();
const hookCleanups = [];
let installedFamilies = [];
let fetchMode = 'ok';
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
  fetch: async (url) => {
    assert.equal(url, '/api/dsh-codex-theme/fonts');
    if (fetchMode === 'reject') throw new Error('font route offline');
    return { ok: fetchMode !== 'http-error', status: 503,
      json: async () => fetchMode === 'malformed' ? { families: [null, 42, {}] } : { families: installedFamilies } };
  },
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
          if (!hookEffects.has(index)) { hookEffects.add(index); hookCleanups.push(effect()); }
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
      assert.ok(Object.keys(value).every(name => !name.startsWith('--dsh-font-family-')), 'never claims Host font preference variables');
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
for (const field of ['uiCjkFont', 'workspaceCjkFont', 'codeCjkFont']) {
  assert.equal(state.settings[field], 'system', `older profiles default ${field}`);
}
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
actions.setFont('uiCjkFont', 'PingFang SC');
actions.setFont('codeFont', 'Consolas');
actions.setFont('codeCjkFont', 'LXGW WenKai');
actions.setFont('workspaceFont', 'SF Mono');
actions.setFont('workspaceCjkFont', 'Songti SC');
actions.setFont('uiFontSize', 20);
actions.setFont('workspaceFontSize', 18);
actions.setThemePreset('light', 1);
actions.setThemePreset('dark', 1);
for (const field of fields) assert.notEqual(state.settings[field], defaults[field], `${field} is customized before reset`);
const beforeReset = writes.length;
actions.resetTheme();
assert.equal(writes.length, beforeReset + 1, 'reset sends exactly one write');
assert.equal(writes.at(-1).ops.length, 11);
assert.deepEqual(Array.from(writes.at(-1).ops, op => op.path[0]), fields);
for (const op of writes.at(-1).ops) {
  assert.equal(op.op, 'set');
  assert.equal(op.path.length, 1);
  assert.equal(op.value, defaults[op.path[0]]);
}
assert.deepEqual({ ...state.settings }, defaults, 'reset restores all eleven settings');
assert.equal(scaleStyle.textContent, defaultScaleCss);
assert.equal(tokens['--ds-font-family-code'], undefined, 'system font releases plugin code family');
assert.equal(tokens['--dsw-font-mono'], undefined, 'system font releases plugin mono family');
assert.equal(tokens['--dsw-font-family'], undefined, 'system font releases plugin UI family');
assertDshFamilies('custom -> resetTheme');
await flush();
accept = false;
for (const transportFailure of [false, true]) {
  reject = transportFailure;
  for (const [field, value] of Object.entries({ uiFontSize: 25, uiCjkFont: 'Songti SC', workspaceCjkFont: 'SimSun', codeCjkFont: 'LXGW WenKai' })) {
    actions.setFont(field, value);
    assert.equal(state.settings[field], value, `${field} previews optimistically`);
    await flush();
    assert.deepEqual({ ...state.settings }, defaults, `${field}: ${transportFailure ? 'failed' : 'refused'} write restores accepted Host state`);
    assert.doesNotMatch(scaleStyle.textContent, /font-family:/);
    for (const token of ['--dsw-font-family', '--ds-font-family-code', '--dsw-font-mono']) assert.equal(tokens[token], undefined);
    assertDshFamilies('write rollback');
  }
  snapshot = { ...snapshot, value: { ...defaults, uiCjkFont: 'PingFang SC', workspaceCjkFont: 'Songti SC', codeCjkFont: 'LXGW WenKai' } };
  subscriber();
  actions.resetTheme();
  assert.deepEqual({ ...state.settings }, defaults, 'reset previews all defaults');
  await flush();
  assert.deepEqual({ ...state.settings }, snapshot.value, 'refused/failed atomic reset restores all Host fields');
  assert.match(tokens['--dsw-font-family'].dark, /"PingFang SC"/);
  assert.match(tokens['--ds-font-family-code'].dark, /"LXGW WenKai"/);
  assert.match(scaleStyle.textContent, /"Songti SC"/);
  snapshot = { ...snapshot, value: { ...defaults } };
  subscriber();
}
snapshot = { ...snapshot, writable: false };
const beforeReadonly = writes.length;
actions.setFont('uiFontSize', 22);
actions.setFont('uiCjkFont', 'Songti SC');
actions.setFont('workspaceCjkFont', 'SimSun');
actions.setFont('codeCjkFont', 'LXGW WenKai');
actions.resetTheme();
actions.setThemePreset('dark', 1);
assert.equal(writes.length, beforeReadonly, 'read-only form sends no write');
assert.deepEqual({ ...state.settings }, defaults, 'read-only preview rolls back synchronously');
snapshot = { ...snapshot, status: 'loading', writable: true };
actions.setFont('uiCjkFont', 'Songti SC');
assert.equal(writes.length, beforeReadonly, 'unready form sends no write');
assert.deepEqual({ ...state.settings }, defaults);
snapshot = { ...snapshot, status: 'ready', writable: true, value: { ...defaults, uiFontSize: 19, workspaceFont: 'JetBrains Mono' } };
subscriber();
assert.equal(tokens['--dsh-content-font-size'].dark, '19px');
assert.match(scaleStyle.textContent, /font-family:"JetBrains Mono"/);
snapshot = { ...snapshot, value: { ...snapshot.value, workspaceFont: 'Unknown font' } };
subscriber();
assert.equal(state.settings.workspaceFont, 'system');
assert.doesNotMatch(scaleStyle.textContent, /font-family:/);
snapshot = { ...snapshot, value: { ...defaults, uiFont: 'PingFang SC', workspaceFont: 'Microsoft YaHei' } };
subscriber();
assert.equal(state.settings.uiFont, 'system');
assert.equal(state.settings.uiCjkFont, 'PingFang SC', 'live Host sync migrates legacy UI CJK font');
assert.equal(state.settings.workspaceFont, 'system');
assert.equal(state.settings.workspaceCjkFont, 'Microsoft YaHei', 'live Host sync migrates legacy workspace CJK font');
assert.match(tokens['--dsw-font-family'].dark, /^"Segoe UI", "Helvetica Neue", Arial, "PingFang SC"/);
assert.match(scaleStyle.textContent, /font-family:"Segoe UI", "Helvetica Neue", Arial, "Microsoft YaHei"/);
for (const [latin, cjk, legacy] of [
  ['uiFont', 'uiCjkFont', 'PingFang SC'],
  ['workspaceFont', 'workspaceCjkFont', 'Microsoft YaHei'],
]) {
  for (const [field, value, expectedCjk] of [
    [cjk, 'system', 'system'], [cjk, 'Songti SC', 'Songti SC'],
    [latin, 'Segoe UI', legacy], [latin, 'system', legacy],
  ]) {
    snapshot = { ...snapshot, value: { ...defaults, [latin]: legacy } };
    subscriber();
    accept = true;
    reject = false;
    const before = writes.length;
    actions.setFont(field, value);
    assert.equal(writes.length, before + 1, 'legacy pair uses one atomic write');
    const ops = Array.from(writes.at(-1).ops, op => ({ ...op, path: Array.from(op.path) }));
    assert.deepEqual(ops, [
      { op: 'set', path: [latin], value: field === latin ? value : 'system' },
      { op: 'set', path: [cjk], value: expectedCjk },
    ]);
    snapshot = { ...snapshot, value: { ...snapshot.value } };
    for (const op of ops) snapshot.value[op.path[0]] = op.value;
    subscriber();
    assert.equal(state.settings[cjk], expectedCjk, 'accepted subscription does not remigrate or discard CJK');
    assert.deepEqual({ ...state.settings }, sanitizeSettings(snapshot.value), 'reload keeps the accepted pair');
    await flush();
  }
  for (const transportFailure of [false, true]) {
    snapshot = { ...snapshot, value: { ...defaults, [latin]: legacy } };
    subscriber();
    accept = false;
    reject = transportFailure;
    actions.setFont(cjk, 'system');
    await flush();
    assert.equal(state.settings[cjk], legacy, 'rejected migration write restores legacy CJK');
    assert.equal(snapshot.value[latin], legacy, 'rejected migration leaves Host unchanged');
  }
}
accept = true;
reject = false;
snapshot = { ...snapshot, value: { ...defaults } };
subscriber();

// Render the panel with a tiny hooks adapter. SelectRow is also expanded below
// to verify real <select>/<option> props and native event -> setFont wiring.
const renderPanel = () => {
  hookCursor = 0;
  return component({ t: key => key === 'font.unavailable' ? '{font} (unavailable)' : key,
    useStore: selector => selector(state), ...actions });
};
const rows = [];
const fontSpecs = [
  ['codex-ui-font', 'uiFont', UI_LATIN_FONT_CANDIDATES, 'font.uiFamily'],
  ['codex-ui-cjk-font', 'uiCjkFont', CJK_FONT_CANDIDATES, 'font.uiCjkFamily'],
  ['codex-workspace-font', 'workspaceFont', WORKSPACE_LATIN_FONT_CANDIDATES, 'font.workspaceFamily'],
  ['codex-workspace-cjk-font', 'workspaceCjkFont', CJK_FONT_CANDIDATES, 'font.workspaceCjkFamily'],
  ['codex-code-font', 'codeFont', CODE_LATIN_FONT_CANDIDATES, 'font.codeFamily'],
  ['codex-code-cjk-font', 'codeCjkFont', CJK_FONT_CANDIDATES, 'font.codeCjkFamily'],
];
const fontRowIds = fontSpecs.map(([id]) => id);
function walk(node) {
  if (!node || typeof node !== 'object') return;
  if (fontRowIds.includes(node.props?.id)) rows.push(node);
  const children = node.props?.children;
  for (const child of Array.isArray(children) ? children.flat() : [children]) walk(child);
}
function collectRows() {
  rows.length = 0;
  walk(renderPanel());
  assert.deepEqual(rows.map(row => row.props.id), fontRowIds);
}
function unmountPanel() {
  for (const cleanup of hookCleanups.splice(0).reverse()) cleanup?.();
  hookState.length = 0;
  hookEffects.clear();
}
function assertAllCandidates(reason) {
  collectRows();
  for (const [index, [, field, candidates, label]] of fontSpecs.entries()) {
    const row = rows[index];
    assert.equal(row.props.label, label);
    assert.equal(row.props.options[0].label, field.startsWith('workspace') ? 'font.followUi' : 'font.system');
    const ids = Array.from(row.props.options, option => option.id);
    assert.deepEqual(ids, ['system', ...candidates], `${reason}: ${field} candidates`);
    assert.equal(new Set(ids).size, ids.length, `${field} options are unique`);
  }
}
assertAllCandidates('loading');
await flush();
assertAllCandidates('empty response');
for (const mode of ['reject', 'http-error', 'malformed']) {
  unmountPanel();
  fetchMode = mode;
  renderPanel();
  await flush();
  assertAllCandidates(mode);
}
fetchMode = 'ok';

// Remount with a non-empty installed-font response and a synced font missing locally.
installedFamilies = ['Segoe UI', 'Cascadia Mono', 'Microsoft YaHei', null, 42];
const syncedFonts = {
  uiFont: 'Avenir Next', uiCjkFont: 'PingFang SC',
  workspaceFont: 'SF Mono', workspaceCjkFont: 'Songti SC',
  codeFont: 'Menlo', codeCjkFont: 'LXGW WenKai',
};
snapshot = { ...snapshot, value: { ...defaults, ...syncedFonts } };
subscriber();
unmountPanel();
renderPanel();
await flush();
collectRows();
accept = true;
reject = false;
for (const [index, [id, field, candidates]] of fontSpecs.entries()) {
  const row = rows[index];
  const current = syncedFonts[field];
  const visible = candidates.filter(family => installedFamilies.includes(family));
  assert.equal(row.props.value, current);
  assert.deepEqual(Array.from(row.props.options, option => option.id), ['system', ...visible, current], `${id}: installed fonts plus synced selection`);
  assert.equal(row.props.options.at(-1).label, `${current} (unavailable)`, `${id}: unavailable translation`);
  const renderedRow = row.type(row.props);
  const select = renderedRow.props.children[1].props.children[0];
  assert.equal(select.type, 'select');
  assert.equal(select.props.id, id);
  assert.equal(select.props.value, current);
  assert.equal(select.props['aria-label'], row.props.label);
  assert.deepEqual(Array.from(select.props.children, option => option.props.value), ['system', ...visible, current]);
  const beforeChange = writes.length;
  select.props.onChange({ currentTarget: { value: visible[0] } });
  assert.equal(writes.length, beforeChange + 1, `${id} sends exactly one setFont write`);
  assert.deepEqual(writes.at(-1), { field, value: visible[0] });
  assert.equal(state.settings[field], visible[0]);
}
assert.match(tokens['--dsw-font-family'].dark, /^"Segoe UI", "Microsoft YaHei", -apple-system/);
assert.match(tokens['--ds-font-family-code'].dark, /^"Cascadia Mono", "Microsoft YaHei"/);
assert.match(scaleStyle.textContent, /font-family:"Segoe UI", "Microsoft YaHei", -apple-system/);
await flush();
// A pending failed write must not resurrect styles after plugin unload.
reject = true;
actions.setFont('codeCjkFont', 'LXGW WenKai');
unmountPanel();
for (const dispose of disposers.reverse()) dispose?.();
await flush();
assert.equal(tokens, undefined, 'unload releases the current override layer');
assert.equal(subscriber, undefined);
assertDshFamilies('dispose custom font overrides');
assert.equal(document.querySelectorAll('style[data-plugin="dsh-codex-theme"]').length, 0,
  'effect disposal removes every plugin-owned style element');
console.log('Client configForms, atomic reset, rollback, font fallback and zero-style disposal: PASS');
console.log('ThemePresenter write-then-remove: custom -> system / reset / dispose preserves DSH fonts: PASS');
console.log('All six Latin/CJK selectors: candidates, follow-UI labels, fetch fallback, unavailable selection and native onChange writes: PASS');

for (const section of [undefined, null, false, 42, 'profile', [], {}]) {
  assert.deepEqual(sanitizeSettings(section), defaults, 'non-profile input falls back to defaults');
}
const invalidFonts = [undefined, null, 42, false, {}, ['SF Mono'], '', 'Unknown font', 'Foo; color: red', '"; color:red;/*', 'segoe ui'];
for (const [, field, candidates] of fontSpecs) {
  for (const value of invalidFonts) {
    assert.equal(sanitizeSettings({ [field]: value })[field], 'system', `${field} rejects ${JSON.stringify(value)}`);
  }
  for (const value of ['system', ...candidates]) {
    assert.equal(sanitizeSettings({ [field]: value })[field], value, `${field} accepts ${value}`);
  }
  for (const value of ALL_FONT_CANDIDATES.filter(family => !candidates.includes(family))) {
    assert.equal(sanitizeSettings({ [field]: value })[field], 'system', `${field} rejects cross-area/language font ${value}`);
  }
}
for (const field of ['uiFontSize', 'workspaceFontSize', 'codeFontSize']) {
  for (const value of [undefined, null, true, '16', {}, [], NaN, Infinity, -Infinity, 8, 33, 16.5]) {
    assert.equal(sanitizeSettings({ [field]: value })[field], defaults[field], `${field} rejects invalid size`);
  }
  for (const value of [9, 13, 16, 32]) assert.equal(sanitizeSettings({ [field]: value })[field], value);
}
for (const [field, presets] of [['lightPreset', LIGHT_PRESETS], ['darkPreset', DARK_PRESETS]]) {
  for (const value of [undefined, null, false, '1', {}, [], NaN, Infinity, -1, 0.5, presets.length]) {
    assert.equal(sanitizeSettings({ [field]: value })[field], 0, `${field} rejects invalid preset`);
  }
  for (const value of [0, 1, presets.length - 1]) assert.equal(sanitizeSettings({ [field]: value })[field], value);
}
for (const [latin, cjk, legacy] of [
  ['uiFont', 'uiCjkFont', 'PingFang SC'],
  ['workspaceFont', 'workspaceCjkFont', 'Microsoft YaHei'],
]) {
  for (const providedCjk of [undefined, 'system']) {
    const profile = { [latin]: legacy };
    if (providedCjk !== undefined) profile[cjk] = providedCjk;
    assert.deepEqual(sanitizeSettings(profile), { ...defaults, [cjk]: legacy }, `${latin}: missing/system CJK slot migrates legacy family`);
  }
  assert.deepEqual(sanitizeSettings({ [latin]: legacy, [cjk]: 'Songti SC' }), { ...defaults, [cjk]: 'Songti SC' }, 'explicit CJK choice wins over legacy font');
}
assert.deepEqual(sanitizeSettings({ codeFont: 'PingFang SC' }), defaults, 'code fonts reject legacy UI CJK migration');
console.log('All eleven settings: type/range/language/area validation and legacy CJK profile migration: PASS');

function typography(settings = {}) {
  const result = buildTypographyOverrides({ ...defaults, ...settings });
  assert.ok(Object.keys(result).every(name => !name.startsWith('--dsh-font-family-')), 'typography never overrides DSH font preferences');
  for (const [name, value] of Object.entries(result)) assert.equal(value.light, value.dark, `${name}: identical typography in both schemes`);
  if (result['--ds-font-family-code']) assert.deepEqual(result['--dsw-font-mono'], result['--ds-font-family-code']);
  return result;
}
const nativeTypography = typography();
for (const token of ['--dsw-font-family', '--ds-font-family-code', '--dsw-font-mono']) {
  assert.equal(Object.hasOwn(nativeTypography, token), false, `system releases ${token}`);
}
assert.equal(nativeTypography['--dsh-content-font-size'].dark, '16px');
assert.equal(nativeTypography['--dsh-code-font-size'].dark, '13px');
assert.equal(nativeTypography['--dsw-font-base-16-font-size'].dark, '16px');
assert.equal(nativeTypography['--dsw-font-markdown-code-block-font-size'].dark, '13px');
const scaledTypography = typography({ uiFontSize: 20, codeFontSize: 17 });
assert.equal(scaledTypography['--dsh-content-font-size'].dark, '20px');
assert.equal(scaledTypography['--dsh-code-font-size'].dark, '17px');
assert.equal(scaledTypography['--dsw-font-base-16-font-size'].dark, '20px');
assert.equal(scaledTypography['--dsw-font-markdown-code-block-font-size'].dark, '17px');
const sansFallback = '-apple-system, BlinkMacSystemFont, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", Arial, sans-serif';
const codeFallback = 'Menlo, Monaco, Consolas, "Liberation Mono", monospace';
function uniqueStack(stack) {
  const seen = new Set();
  return stack.split(', ').filter(family => {
    const key = family.replace(/^"|"$/g, '').toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  }).join(', ');
}
for (const latin of UI_LATIN_FONT_CANDIDATES) {
  const serif = ['Baskerville', 'Times New Roman'].includes(latin);
  const expected = uniqueStack(`"${latin}", ${serif ? '"Songti SC", "Times New Roman", Times, serif' : sansFallback}`);
  assert.equal(typography({ uiFont: latin })['--dsw-font-family'].dark, expected, `${latin} UI fallback`);
  assert.equal(resolveWorkspaceFontStack(latin), expected, `${latin} workspace fallback`);
}
for (const latin of CODE_LATIN_FONT_CANDIDATES) {
  assert.equal(typography({ codeFont: latin })['--ds-font-family-code'].dark, uniqueStack(`"${latin}", ${codeFallback}`));
  assert.equal(resolveWorkspaceFontStack(latin), `"${latin}", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", monospace`, `${latin}: workspace mono has CJK sans fallback`);
}
for (const cjk of CJK_FONT_CANDIDATES) {
  const sans = uniqueStack(`"Segoe UI", "Helvetica Neue", Arial, "${cjk}", ${sansFallback}`);
  assert.equal(typography({ uiCjkFont: cjk })['--dsw-font-family'].dark, sans, `${cjk}: pure Latin platform fonts precede CJK-only UI selection`);
  assert.equal(resolveWorkspaceFontStack('system', cjk), sans, `${cjk}: CJK-only workspace order`);
  assert.equal(typography({ codeCjkFont: cjk })['--ds-font-family-code'].dark,
    uniqueStack(`"SF Mono", Menlo, Consolas, "Cascadia Mono", "${cjk}", ${codeFallback}`), `${cjk}: CJK-only code order`);
  const combined = uniqueStack(`"Avenir Next", "${cjk}", ${sansFallback}`);
  assert.equal(typography({ uiFont: 'Avenir Next', uiCjkFont: cjk })['--dsw-font-family'].dark, combined, 'custom Latin before CJK before -apple-system');
  assert.equal(resolveWorkspaceFontStack('Avenir Next', cjk), combined);
  assert.equal(typography({ codeFont: 'JetBrains Mono', codeCjkFont: cjk })['--ds-font-family-code'].dark, `"JetBrains Mono", "${cjk}", ${codeFallback}`);
  assert.equal(resolveWorkspaceFontStack('SF Mono', cjk), uniqueStack(`"SF Mono", "${cjk}", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", monospace`));
}
assert.equal(typography({ uiFont: 'Times New Roman', uiCjkFont: 'Songti SC' })['--dsw-font-family'].dark,
  '"Times New Roman", "Songti SC", Times, serif', 'serif stack keeps first occurrence of each family');
assert.equal(resolveWorkspaceFontStack('SF Mono', 'system', 'system', 'PingFang SC'),
  '"SF Mono", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", monospace', 'inherited CJK is not duplicated');
const escapedStack = resolveWorkspaceFontStack('Latin",;\\\n', 'CJK",;\\\n');
assert.ok(escapedStack.startsWith('"Latin\\22 ,;\\5c \\a ", "CJK\\22 ,;\\5c \\a "'), 'family strings escape quotes, slashes and newlines');
for (const args of [
  ['system', 'system', 'system', 'system'],
  ['system', 'system', 'Avenir Next', 'PingFang SC'],
]) {
  assert.equal(resolveWorkspaceFontStack(...args), undefined, 'both workspace system slots inherit through native CSS');
  assert.doesNotMatch(buildScaleCss(0, ...args), /font-family:|--dsh-font-family-/);
}
for (const [args, expected] of [
  [['SF Mono', 'system', 'system', 'PingFang SC'], '"SF Mono", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", monospace'],
  [['system', 'Songti SC', 'Avenir Next', 'system'], `"Avenir Next", "Songti SC", ${sansFallback}`],
  [['SF Mono', 'Songti SC', 'Avenir Next', 'PingFang SC'], '"SF Mono", "Songti SC", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", monospace'],
]) {
  assert.equal(resolveWorkspaceFontStack(...args), expected, 'workspace follows only the system slot');
  const workspaceCss = buildScaleCss(0, ...args);
  assert.ok(workspaceCss.includes(`font-family:${expected}!important`), 'scale CSS consumes resolved stack');
  assert.doesNotMatch(workspaceCss, /--dsh-font-family-/);
}
console.log('Typography stacks: system, Latin-only, CJK-only, combined, serif/mono fallbacks and partial workspace inheritance: PASS');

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
function mockFontRoute(platform) {
  const mock = { failing: false, now: 1_000, calls: [], stdout: '', failHive: undefined };
  const routeModule = { exports: {} };
  vm.runInNewContext(fontRouteBundle.outputFiles[0].text, {
    module: routeModule,
    exports: routeModule.exports,
    process: { platform },
    Date: { now: () => mock.now },
    require(id) {
      if (id === 'node:util') return { ...nodeRequire(id), promisify(execFile) {
        // Node's real execFile has a custom promisifier returning both streams.
        return (...args) => new Promise((resolve, reject) => execFile(...args, (error, stdout, stderr) => {
          if (error) reject(error);
          else resolve({ stdout, stderr });
        }));
      } };
      assert.equal(id, 'node:child_process');
      return { execFile(command, args, options, callback) {
        mock.calls.push({ command, args: Array.from(args), options });
        if (platform === 'win32') {
          assert.equal(command, 'reg');
          assert.equal(args[0], 'query');
          assert.ok(['HKLM', 'HKCU'].some(hive => args[1] === `${hive}\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Fonts`));
          assert.equal(options.timeout, 10_000);
          assert.equal(options.windowsHide, true);
        } else {
          assert.equal(command, 'system_profiler');
          assert.deepEqual(Array.from(args), ['SPFontsDataType', '-json']);
          assert.equal(options.timeout, 30_000);
        }
        const failing = mock.failing || mock.failHive && args[1].startsWith(mock.failHive);
        queueMicrotask(() => callback(failing ? new Error('transient enumeration failure') : null, mock.stdout, ''));
      } };
    },
  });
  return Object.assign(mock, routeModule.exports);
}
const registry = entries => entries.map(([name, file]) => `    ${name} (TrueType)    REG_SZ    ${file}\r\n`).join('');
const profiler = faces => JSON.stringify({ SPFontsDataType: [
  { enabled: 'yes', typefaces: faces.map(_name => ({ _name })) },
  { enabled: 'no', typefaces: [{ _name: 'DisabledUnknown-Regular' }] },
] });
// Include all candidates, with actual PostScript aliases where family and face
// names differ. Test each face alone so another installed face cannot mask it.
const macFaces = {
  'Segoe UI': 'SegoeUI', Inter: 'Inter-Regular', 'Helvetica Neue': 'HelveticaNeue', 'Avenir Next': 'AvenirNext-Regular',
  'Gill Sans': 'GillSans', Futura: 'Futura-Medium', Optima: 'Optima-Regular', Baskerville: 'Baskerville',
  'Times New Roman': 'TimesNewRomanPSMT', Consolas: 'Consolas', 'Cascadia Mono': 'CascadiaMono-Regular',
  'SF Mono': 'SFMono-Regular', Menlo: 'Menlo-Regular', Monaco: 'Monaco',
  'Maple Mono': 'MapleMono-Normal-Regular', 'Maple Mono NF CN': 'MapleMono-NF-CN-Regular',
  '0xProto Nerd Font Mono': '0xProtoNFM-Regular', 'Google Sans Code': 'GoogleSansCode-Regular',
  'JetBrains Mono': 'JetBrainsMono-Regular', 'Fira Code': 'FiraCode-Regular', 'Cascadia Code': 'CascadiaCode-Regular',
  'Courier New': 'CourierNewPSMT', 'PT Mono': 'PTMono-Regular', 'Andale Mono': 'AndaleMono',
  'Microsoft YaHei': 'MicrosoftYaHei', 'Microsoft YaHei UI': 'MicrosoftYaHeiUI',
  'PingFang SC': 'PingFangSC-Regular', 'Hiragino Sans GB': 'HiraginoSansGB-W3',
  'Songti SC': 'STSongti-SC-Regular', STHeiti: 'STHeitiSC-Light',
  'Noto Sans SC': 'NotoSansSC-Regular', 'Source Han Sans SC': 'SourceHanSansSC-Regular',
  'Noto Serif SC': 'NotoSerifSC-Regular', 'Source Han Serif SC': 'SourceHanSerifSC-Regular',
  'LXGW WenKai': 'LXGWWenKai-Regular', 'HarmonyOS Sans SC': 'HarmonyOS_Sans_SC_Regular', MiSans: 'MiSans-Regular',
  'Sarasa Mono SC': 'SarasaMonoSC-Regular',
  SimSun: 'SimSun', SimHei: 'SimHei', KaiTi: 'KaiTi', FangSong: 'FangSong',
};
assert.deepEqual(Object.keys(macFaces).sort(), [...ALL_FONT_CANDIDATES].sort(), 'mock faces cover every Latin/CJK candidate');
const yaheiPair = ['Microsoft YaHei', 'Microsoft YaHei UI'];
const expectedDetection = family => family === 'Microsoft YaHei' ? yaheiPair : [family];
for (const platform of ['win32', 'darwin']) {
  const fullStdout = platform === 'win32'
    ? registry(ALL_FONT_CANDIDATES.map(family => [family, 'font.ttf']))
    : profiler(Object.values(macFaces));
  for (const family of ALL_FONT_CANDIDATES) {
    const mock = mockFontRoute(platform);
    mock.stdout = platform === 'win32' ? registry([[family, 'font.ttf']]) : profiler([macFaces[family]]);
    // The shared YaHei matcher intentionally recognizes both family names.
    const expected = yaheiPair.includes(family) ? yaheiPair : expectedDetection(family);
    assert.deepEqual(Array.from(await mock.enumerateInstalledFonts()).sort(), [...expected].sort(), `${platform}: isolated ${family} matcher`);
  }
  const mock = mockFontRoute(platform);
  mock.stdout = fullStdout;
  mock.failing = true;
  assert.deepEqual(Array.from(await mock.enumerateInstalledFonts()), [], `${platform}: failure falls back to empty`);
  const afterFailure = mock.calls.length;
  mock.failing = false;
  assert.deepEqual(Array.from(await mock.enumerateInstalledFonts()), ALL_FONT_CANDIDATES, `${platform}: retry recovers every candidate`);
  assert.ok(mock.calls.length > afterFailure, `${platform}: failure is not cached`);
  const afterSuccess = mock.calls.length;
  mock.stdout = platform === 'win32' ? '' : profiler([]);
  await mock.enumerateInstalledFonts();
  assert.equal(mock.calls.length, afterSuccess, `${platform}: success is cached immediately`);
  mock.now += 10 * 60 * 1000 - 1;
  assert.deepEqual(Array.from(await mock.enumerateInstalledFonts()), ALL_FONT_CANDIDATES, `${platform}: cache remains valid at 9:59.999`);
  assert.equal(mock.calls.length, afterSuccess);
  mock.now += 1;
  assert.deepEqual(Array.from(await mock.enumerateInstalledFonts()), [], `${platform}: cache expires at exactly 10 minutes`);
  assert.ok(mock.calls.length > afterSuccess);
  const afterEmptySuccess = mock.calls.length;
  mock.stdout = fullStdout;
  assert.deepEqual(Array.from(await mock.enumerateInstalledFonts()), [], `${platform}: successful empty result is cached`);
  assert.equal(mock.calls.length, afterEmptySuccess);
  mock.now += 10 * 60 * 1000;
  mock.failing = true;
  assert.deepEqual(Array.from(await mock.enumerateInstalledFonts()), [], `${platform}: expired cache is not reused after failure`);
  mock.failing = false;
  assert.deepEqual(Array.from(await mock.enumerateInstalledFonts()), ALL_FONT_CANDIDATES, `${platform}: expired cache failure retries immediately`);

  const unknown = mockFontRoute(platform);
  unknown.stdout = platform === 'win32'
    ? registry([['UnrelatedFont', 'unrelated.ttf']])
    : profiler(['UnrelatedFont-Regular']);
  assert.deepEqual(Array.from(await unknown.enumerateInstalledFonts()), [], `${platform}: unknown fonts excluded`);
}
// Localized names must match even when the filename has no English-family hint.
const localizedWindows = [
  ['微软雅黑', 'font.ttc', yaheiPair], ['微软雅黑 UI', 'font.ttc', yaheiPair],
  ['宋体', 'font.ttc', ['SimSun']], ['宋体 & 新宋体', 'font.ttc', ['SimSun']],
  ['黑体', 'font.ttf', ['SimHei']], ['楷体', 'font.ttf', ['KaiTi']], ['仿宋', 'font.ttf', ['FangSong']],
  ['霞鹜文楷', 'font.ttf', ['LXGW WenKai']], ['LXGW WenKai', 'font.ttf', ['LXGW WenKai']],
  ['思源黑体', 'font.otf', ['Source Han Sans SC']], ['思源宋体', 'font.otf', ['Source Han Serif SC']],
  ['苹方 简体', 'font.ttc', ['PingFang SC']], ['宋体 简体', 'font.ttc', ['Songti SC']],
  ['华文黑体', 'font.ttf', ['STHeiti']], ['冬青黑体简体中文', 'font.ttf', ['Hiragino Sans GB']],
  ['Unrelated display name', 'C:\\Windows\\Fonts\\msyh.ttc', yaheiPair],
  ['Unrelated display name', 'simsun.ttc', ['SimSun']], ['Unrelated display name', 'simhei.ttf', ['SimHei']],
  ['Unrelated display name', 'simkai.ttf', ['KaiTi']], ['Unrelated display name', 'simfang.ttf', ['FangSong']],
  ['Unrelated display name', 'segoeui.ttf', ['Segoe UI']], ['Unrelated display name', 'consolab.ttf', ['Consolas']],
];
for (const [name, file, expected] of localizedWindows) {
  const mock = mockFontRoute('win32');
  mock.stdout = registry([[name, file]]);
  assert.deepEqual(Array.from(await mock.enumerateInstalledFonts()), expected, `win32: localized/file alias ${name} / ${file}`);
}
for (const platform of ['win32', 'darwin']) {
  for (const name of [
    'SimSun-ExtB', 'SimSun-ExtG', '宋体-ExtB', 'Segoe UI Emoji', 'Segoe UI Symbol',
    'Segoe UI Variable', 'Noto Sans SC UI', 'Source Han Sans SC HW', 'LXGW WenKai Mono',
    'MiSans Latin', 'Maple Mono NF', 'JetBrains Mono NL', 'Unrelated SimSun',
    'Inter Display', 'Inter Variable', 'Sarasa Mono Slab SC', 'Sarasa Gothic SC',
  ]) {
    const mock = mockFontRoute(platform);
    mock.stdout = platform === 'win32' ? registry([[name, 'simsunb.ttf']]) : profiler([`${name}-Regular`]);
    assert.deepEqual(Array.from(await mock.enumerateInstalledFonts()), [], `${platform}: excludes related family ${name}`);
  }
}
for (const [name, file, expected] of [
  ['Segoe UI Semibold Italic', 'seguisbi.ttf', ['Segoe UI']],
  ['Times New Roman Bold Italic', 'timesbi.ttf', ['Times New Roman']],
  ['Noto Sans SC ExtraLight', 'font.otf', ['Noto Sans SC']],
  ['0xProtoNFM Regular', 'font.ttf', ['0xProto Nerd Font Mono']],
  ['Unrelated', 'not-simsun.ttc', []],
  ['Unrelated', 'segoeuivariable.ttf', []],
  ['Unrelated', 'msyh-other.ttc', []],
]) {
  const mock = mockFontRoute('win32');
  mock.stdout = registry([[name, file]]);
  assert.deepEqual(Array.from(await mock.enumerateInstalledFonts()), expected, `win32: bounded face/file ${name} / ${file}`);
}
for (const failHive of ['HKLM', 'HKCU']) {
  const mock = mockFontRoute('win32');
  mock.stdout = registry([['微软雅黑', 'msyh.ttc'], ['Consolas', 'consola.ttf']]);
  mock.failHive = failHive;
  assert.deepEqual(Array.from(await mock.enumerateInstalledFonts()), ['Consolas', ...yaheiPair], `${failHive} failure preserves fonts from the other hive`);
  assert.equal(mock.calls.length, 2);
  await mock.enumerateInstalledFonts();
  assert.equal(mock.calls.length, 2, 'one successful registry hive permits caching');
}
const disabledMac = mockFontRoute('darwin');
disabledMac.stdout = JSON.stringify({ SPFontsDataType: [
  { enabled: 'no', typefaces: [{ _name: 'PingFangSC-Regular' }] },
  { typefaces: [{ _name: 'STSongti-SC-Regular' }] },
  { enabled: 'yes', typefaces: [{ _name: null }, {}, { _name: 'Menlo-Regular' }] },
  { enabled: 'yes' },
] });
assert.deepEqual(Array.from(await disabledMac.enumerateInstalledFonts()), ['Menlo'], 'darwin: ignores disabled faces and missing/non-string names');
const malformedMac = mockFontRoute('darwin');
malformedMac.stdout = '{invalid JSON';
assert.deepEqual(Array.from(await malformedMac.enumerateInstalledFonts()), []);
malformedMac.stdout = profiler(['PingFangSC-Regular', 'STSongti-SC-Regular', 'LXGWWenKai-Regular']);
assert.deepEqual(Array.from(await malformedMac.enumerateInstalledFonts()), ['PingFang SC', 'Songti SC', 'LXGW WenKai'], 'darwin: malformed output does not poison retry cache');
assert.equal(malformedMac.calls.length, 2);
console.log('Windows/macOS font matchers: every Latin/CJK candidate, localized registry/file aliases, PostScript names and disabled faces: PASS');
console.log('Font enumeration: failure retry, partial registry success, exact 10-minute expiry and successful empty-result cache: PASS');
