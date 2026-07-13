/**
 * Settings store — OWNER: W3a vault-core (scaffold: WORKING-MINIMAL).
 * Typed slices over .obsidian/app.json, appearance.json, core-plugins.json.
 *
 * Compat rules honored here:
 *  - app.json: only non-default values are written; unknown keys preserved.
 *  - appearance.json: internal baseColorScheme maps to observed key
 *    `theme`: "obsidian" (dark) | "moonstone" (light) | "system".
 *  - core-plugins.json: reads BOTH legacy array and current object shapes;
 *    writes the object shape.
 *
 * W5e builds the Settings UI on top of this store; W3a hardens persistence.
 * applyAppearanceToDom is the minimal boot version — W5e extends it with
 * theme.css loading and snippet <style> management.
 */
import type {
  AppearanceSettings,
  AppSettings,
  ConfigStore,
  SettingsEvents,
  SettingsStore,
} from '../types';
import { Emitter } from '../events';
import { readCorePluginsShape } from '../json';

export const DEFAULT_APP_SETTINGS: AppSettings = {
  readableLineLength: true,
  strictLineBreaks: false,
  showLineNumber: false,
  showIndentGuide: true,
  spellcheck: true,
  useTab: true,
  tabSize: 4,
  foldHeading: true,
  foldIndent: true,
  defaultViewMode: 'source',
  livePreview: true,
  autoPairBrackets: true,
  autoPairMarkdown: true,
  smartIndentList: true,
  vimMode: false,
  alwaysFocusNewTabs: true,
  propertiesInDocument: 'visible',
  useMarkdownLinks: false,
  newLinkFormat: 'shortest',
  alwaysUpdateLinks: true,
  attachmentFolderPath: '/',
  trashOption: 'system',
  userIgnoreFilters: [],
};

export const DEFAULT_APPEARANCE_SETTINGS: AppearanceSettings = {
  // Obsidian's default is 'system'; Fable ships dark-first (cosmetic deviation).
  baseColorScheme: 'dark',
  accentColor: '', // '' = Fable violet from tokens.css
  cssTheme: '',
  enabledCssSnippets: [],
  baseFontSize: 16,
  interfaceFontFamily: '',
  textFontFamily: '',
  monospaceFontFamily: '',
  showInlineTitle: true,
  showViewHeader: true,
};

/** Observed default enable-map (digest-ecosystem §1.2 — version-sensitive). */
export const DEFAULT_CORE_PLUGINS: Record<string, boolean> = {
  'file-explorer': true,
  'global-search': true,
  switcher: true,
  graph: true,
  backlink: true,
  canvas: true,
  'outgoing-link': true,
  'tag-pane': true,
  'page-preview': true,
  'command-palette': true,
  'slash-command': true,
  bookmarks: true,
  outline: true,
  'word-count': true,
  'file-recovery': true,
  'daily-notes': true,
  properties: true,
  footnote: true,
  bases: true,
  templates: false,
  'note-composer': false,
  'zk-prefixer': false,
  random: false,
  'audio-recorder': false,
  workspaces: false,
  'format-importer': false,
  webviewer: false,
  slides: false,
  sync: false,
  publish: false,
};

function copyKnownKeys<T extends Record<string, unknown>>(defaults: T, raw: unknown): T {
  const out = { ...defaults };
  if (raw && typeof raw === 'object') {
    const src = raw as Record<string, unknown>;
    for (const key of Object.keys(defaults) as Array<keyof T>) {
      const value = src[key as string];
      if (value === undefined) continue;
      const def = defaults[key];
      if (Array.isArray(def) ? Array.isArray(value) : typeof value === typeof def) {
        out[key] = value as T[keyof T];
      }
    }
  }
  return out;
}

export class SettingsStoreImpl extends Emitter<SettingsEvents> implements SettingsStore {
  app: AppSettings = { ...DEFAULT_APP_SETTINGS };
  appearance: AppearanceSettings = { ...DEFAULT_APPEARANCE_SETTINGS };
  corePlugins: Record<string, boolean> = { ...DEFAULT_CORE_PLUGINS };

  constructor(private config: ConfigStore) {
    super();
  }

  async load(): Promise<void> {
    const rawApp = await this.config.load<Record<string, unknown>>('app');
    this.app = copyKnownKeys(DEFAULT_APP_SETTINGS as unknown as Record<string, unknown>, rawApp) as unknown as AppSettings;

    const rawAppearance = await this.config.load<Record<string, unknown>>('appearance');
    const appearance = copyKnownKeys(
      DEFAULT_APPEARANCE_SETTINGS as unknown as Record<string, unknown>,
      rawAppearance,
    ) as unknown as AppearanceSettings;
    const theme = rawAppearance?.['theme'];
    if (theme === 'obsidian') appearance.baseColorScheme = 'dark';
    else if (theme === 'moonstone') appearance.baseColorScheme = 'light';
    else if (theme === 'system') appearance.baseColorScheme = 'system';
    if (typeof rawAppearance?.['cssTheme'] === 'string') {
      appearance.cssTheme = rawAppearance['cssTheme'];
    }
    if (Array.isArray(rawAppearance?.['enabledCssSnippets'])) {
      appearance.enabledCssSnippets = (rawAppearance['enabledCssSnippets'] as unknown[])
        .filter((s): s is string => typeof s === 'string');
    }
    this.appearance = appearance;

    const rawCore = await this.config.load<unknown>('core-plugins');
    if (rawCore != null) {
      if (Array.isArray(rawCore)) {
        // Legacy shape: a JSON array of enabled ids ONLY is the COMPLETE enabled
        // set (digest-ecosystem §1.1). An id absent from the array is disabled —
        // even a default-on one the user turned off. So start every known plugin
        // OFF and enable exactly what the array lists (QC-4). Merging over the
        // default enable-map (as the object shape does) would wrongly re-enable
        // omitted plugins and then persist that on the next write.
        const allOff: Record<string, boolean> = {};
        for (const id of Object.keys(DEFAULT_CORE_PLUGINS)) allOff[id] = false;
        this.corePlugins = { ...allOff, ...readCorePluginsShape(rawCore) };
      } else {
        // Current object shape: explicit per-id booleans; a missing id falls back
        // to its version default.
        this.corePlugins = { ...DEFAULT_CORE_PLUGINS, ...readCorePluginsShape(rawCore) };
      }
    }
  }

  async updateApp(patch: Partial<AppSettings>): Promise<void> {
    this.app = { ...this.app, ...patch };
    await this.persistApp();
    this.emit('change', 'app');
  }

  /** app.json: write only non-default values, preserving unknown keys. */
  private async persistApp(): Promise<void> {
    const existing = (await this.config.load<Record<string, unknown>>('app')) ?? {};
    const out: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(existing)) {
      if (!(key in DEFAULT_APP_SETTINGS)) out[key] = value; // unknown keys survive
    }
    for (const key of Object.keys(DEFAULT_APP_SETTINGS) as Array<keyof AppSettings>) {
      const value = this.app[key];
      const def = DEFAULT_APP_SETTINGS[key];
      if (JSON.stringify(value) !== JSON.stringify(def)) out[key] = value;
    }
    await this.config.save('app', out);
  }

  async updateAppearance(patch: Partial<AppearanceSettings>): Promise<void> {
    this.appearance = { ...this.appearance, ...patch };
    await this.persistAppearance();
    this.emit('change', 'appearance');
    applyAppearanceToDom(this.appearance);
  }

  /**
   * appearance.json: write-conservative like app.json (digest-core §1.5) — emit
   * `theme` (the observed key for baseColorScheme) plus only the appearance
   * values that DIFFER from the defaults, and preserve unknown foreign keys.
   * This stops a one-field change from dumping the whole internal object (empty
   * font strings, Fable-only keys like showViewHeader) into the file (QC-7).
   */
  private async persistAppearance(): Promise<void> {
    const existing = (await this.config.load<Record<string, unknown>>('appearance')) ?? {};
    const out: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(existing)) {
      if (key !== 'theme' && !(key in DEFAULT_APPEARANCE_SETTINGS)) out[key] = value; // unknowns survive
    }
    out['theme'] =
      this.appearance.baseColorScheme === 'dark'
        ? 'obsidian'
        : this.appearance.baseColorScheme === 'light'
          ? 'moonstone'
          : 'system';
    for (const key of Object.keys(DEFAULT_APPEARANCE_SETTINGS) as Array<keyof AppearanceSettings>) {
      if (key === 'baseColorScheme') continue; // represented by `theme`
      const value = this.appearance[key];
      const def = DEFAULT_APPEARANCE_SETTINGS[key];
      if (JSON.stringify(value) !== JSON.stringify(def)) out[key] = value;
    }
    await this.config.save('appearance', out);
  }

  async setCorePlugin(id: string, enabled: boolean): Promise<void> {
    this.corePlugins = { ...this.corePlugins, [id]: enabled };
    await this.config.save('core-plugins', this.corePlugins); // object shape
    this.emit('change', 'core-plugins');
  }

  isCorePluginEnabled(id: string): boolean {
    return this.corePlugins[id] ?? false;
  }
}

/* ---------------------------------------------------------------------------
 * DOM application (minimal boot version — W5e extends)
 * ------------------------------------------------------------------------- */

function hexToHsl(hex: string): { h: number; s: number; l: number } | null {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m || !m[1]) return null;
  const int = parseInt(m[1], 16);
  const r = ((int >> 16) & 255) / 255;
  const g = ((int >> 8) & 255) / 255;
  const b = (int & 255) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return { h: 0, s: 0, l: Math.round(l * 100) };
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h: number;
  if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) / 6;
  else if (max === g) h = ((b - r) / d + 2) / 6;
  else h = ((r - g) / d + 4) / 6;
  return { h: Math.round(h * 360), s: Math.round(s * 100), l: Math.round(l * 100) };
}

let systemMediaQuery: MediaQueryList | null = null;
let systemListener: ((e: MediaQueryListEvent) => void) | null = null;

/**
 * Extension hooks run at the END of applyAppearanceToDom — the sanctioned seam
 * for W5e to layer theme.css loading, CSS snippets, and font/zoom polish WITHOUT
 * editing core (see .build/MODULES.md §W5e). Returns an unregister function.
 */
const appearanceHooks = new Set<(appearance: AppearanceSettings) => void>();

export function registerAppearanceHook(hook: (appearance: AppearanceSettings) => void): () => void {
  appearanceHooks.add(hook);
  return () => appearanceHooks.delete(hook);
}

export function applyAppearanceToDom(appearance: AppearanceSettings): void {
  if (typeof document === 'undefined') return;
  const body = document.body;

  const applyScheme = (dark: boolean): void => {
    body.classList.toggle('theme-dark', dark);
    body.classList.toggle('theme-light', !dark);
  };

  if (systemMediaQuery && systemListener) {
    systemMediaQuery.removeEventListener('change', systemListener);
    systemMediaQuery = null;
    systemListener = null;
  }
  if (appearance.baseColorScheme === 'system' && typeof window !== 'undefined') {
    systemMediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
    applyScheme(systemMediaQuery.matches);
    systemListener = (e) => applyScheme(e.matches);
    systemMediaQuery.addEventListener('change', systemListener);
  } else {
    applyScheme(appearance.baseColorScheme !== 'light');
  }

  const hsl = appearance.accentColor ? hexToHsl(appearance.accentColor) : null;
  if (hsl) {
    body.style.setProperty('--accent-h', String(hsl.h));
    body.style.setProperty('--accent-s', `${hsl.s}%`);
    body.style.setProperty('--accent-l', `${hsl.l}%`);
  } else {
    body.style.removeProperty('--accent-h');
    body.style.removeProperty('--accent-s');
    body.style.removeProperty('--accent-l');
  }

  body.style.setProperty('--font-text-size', `${appearance.baseFontSize}px`);
  const fontVars: Array<[keyof AppearanceSettings, string]> = [
    ['interfaceFontFamily', '--font-interface'],
    ['textFontFamily', '--font-text'],
    ['monospaceFontFamily', '--font-monospace'],
  ];
  for (const [key, cssVar] of fontVars) {
    const value = appearance[key];
    if (typeof value === 'string' && value.trim()) {
      body.style.setProperty(cssVar, `${value}, var(${cssVar}-theme)`);
    } else {
      body.style.removeProperty(cssVar);
    }
  }

  for (const hook of [...appearanceHooks]) {
    try {
      hook(appearance);
    } catch (err) {
      console.error('[fable] appearance hook error', err);
    }
  }
}
