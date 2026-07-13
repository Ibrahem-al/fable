/**
 * W5e settings + theming unit tests (node env, no DOM).
 * Covers the pure logic behind the UI: accent HSL math, CSS-snippet load
 * ordering, both core-plugins.json shapes, and the app.json / appearance.json
 * round-trip (unknown foreign keys preserved) through the store the UI writes to.
 */
import { describe, expect, it } from 'vitest';
import type { ConfigStore } from '@/core/types';
import { readCorePluginsShape } from '@/core/json';
import {
  DEFAULT_APP_SETTINGS,
  DEFAULT_APPEARANCE_SETTINGS,
  SettingsStoreImpl,
} from '@/core/settings/settings-store';
import {
  accentHexOrDefault,
  DEFAULT_ACCENT_HSL,
  hexToHsl,
  hslToHex,
} from '../color';
import { computeSnippetStyles, toggleSnippet } from '../snippets';

/* -- accent color math ------------------------------------------------------ */

describe('accent HSL math', () => {
  it('parses primaries exactly', () => {
    expect(hexToHsl('#ffffff')).toEqual({ h: 0, s: 0, l: 100 });
    expect(hexToHsl('#000000')).toEqual({ h: 0, s: 0, l: 0 });
    expect(hexToHsl('#ff0000')).toEqual({ h: 0, s: 100, l: 50 });
    expect(hexToHsl('#00ff00')).toEqual({ h: 120, s: 100, l: 50 });
    expect(hexToHsl('#0000ff')).toEqual({ h: 240, s: 100, l: 50 });
  });

  it('rejects malformed input', () => {
    expect(hexToHsl('nope')).toBeNull();
    expect(hexToHsl('#fff')).toBeNull(); // 3-digit shorthand not supported (matches core)
    expect(hexToHsl('')).toBeNull();
  });

  it('composes HSL back to hex', () => {
    expect(hslToHex(0, 100, 50)).toBe('#ff0000');
    expect(hslToHex(120, 100, 50)).toBe('#00ff00');
    expect(hslToHex(0, 0, 100)).toBe('#ffffff');
  });

  it('round-trips hex -> hsl -> hex within rounding tolerance', () => {
    const samples = ['#897af4', '#4b7bec', '#e64980', '#37b24d', '#f2b706', '#123456'];
    for (const hex of samples) {
      const hsl = hexToHsl(hex);
      expect(hsl).not.toBeNull();
      const back = hexToHsl(hslToHex(hsl!.h, hsl!.s, hsl!.l))!;
      // Compare in HSL space (hex rounding), lenient by a couple of units.
      expect(Math.abs(back.l - hsl!.l)).toBeLessThanOrEqual(2);
      expect(Math.abs(back.s - hsl!.s)).toBeLessThanOrEqual(3);
    }
  });

  it('seeds the color input from the accent, or the Fable default', () => {
    expect(accentHexOrDefault('#00ff00')).toBe('#00ff00');
    expect(accentHexOrDefault('GARBAGE')).toBe(
      hslToHex(DEFAULT_ACCENT_HSL.h, DEFAULT_ACCENT_HSL.s, DEFAULT_ACCENT_HSL.l),
    );
    expect(accentHexOrDefault('')).toBe(
      hslToHex(DEFAULT_ACCENT_HSL.h, DEFAULT_ACCENT_HSL.s, DEFAULT_ACCENT_HSL.l),
    );
  });
});

/* -- snippet ordering ------------------------------------------------------- */

describe('CSS snippet load ordering', () => {
  const contents = new Map<string, string>([
    ['a', '/* a */'],
    ['b', '/* b */'],
    ['c', '/* c */'],
  ]);

  it('emits enabled snippets in load order (later wins the cascade)', () => {
    const styles = computeSnippetStyles(['a', 'b', 'c'], contents);
    expect(styles.map((s) => s.name)).toEqual(['a', 'b', 'c']);
    expect(styles.map((s) => s.css)).toEqual(['/* a */', '/* b */', '/* c */']);
  });

  it('respects a custom enabled order', () => {
    expect(computeSnippetStyles(['c', 'a'], contents).map((s) => s.name)).toEqual(['c', 'a']);
  });

  it('skips disabled/absent snippets and de-dupes', () => {
    expect(computeSnippetStyles(['a', 'missing', 'a', 'b'], contents).map((s) => s.name)).toEqual([
      'a',
      'b',
    ]);
  });

  it('toggleSnippet appends on enable and removes on disable, preserving order', () => {
    expect(toggleSnippet(['a', 'b'], 'c', true)).toEqual(['a', 'b', 'c']);
    expect(toggleSnippet(['a', 'b', 'c'], 'a', false)).toEqual(['b', 'c']);
    // Re-enabling moves it to the end (becomes the winning snippet).
    expect(toggleSnippet(['a', 'b'], 'a', true)).toEqual(['b', 'a']);
  });
});

/* -- core-plugins.json: both shapes ---------------------------------------- */

describe('core-plugins.json shapes', () => {
  it('reads the legacy array shape', () => {
    expect(readCorePluginsShape(['file-explorer', 'graph'])).toEqual({
      'file-explorer': true,
      graph: true,
    });
  });

  it('reads the current object shape', () => {
    expect(readCorePluginsShape({ 'file-explorer': true, graph: false })).toEqual({
      'file-explorer': true,
      graph: false,
    });
  });
});

/* -- persistence round-trip (the path the UI writes through) ---------------- */

class FakeConfig implements ConfigStore {
  store = new Map<string, unknown>();
  async load<T>(name: string): Promise<T | null> {
    return (this.store.get(name) as T) ?? null;
  }
  async save(name: string, data: unknown): Promise<void> {
    // Emulate the real store: serialize + reparse so we test plain-JSON round-trips.
    this.store.set(name, JSON.parse(JSON.stringify(data)));
  }
  async mergeSave(name: string, patch: Record<string, unknown>): Promise<void> {
    const existing = (this.store.get(name) as Record<string, unknown>) ?? {};
    await this.save(name, { ...existing, ...patch });
  }
}

describe('settings persistence round-trip', () => {
  it('loads both core-plugins shapes through the store', async () => {
    const legacy = new FakeConfig();
    legacy.store.set('core-plugins', ['file-explorer', 'templates']);
    const s1 = new SettingsStoreImpl(legacy);
    await s1.load();
    expect(s1.isCorePluginEnabled('file-explorer')).toBe(true);
    expect(s1.isCorePluginEnabled('templates')).toBe(true);

    const obj = new FakeConfig();
    obj.store.set('core-plugins', { graph: false, canvas: true });
    const s2 = new SettingsStoreImpl(obj);
    await s2.load();
    expect(s2.isCorePluginEnabled('graph')).toBe(false);
    expect(s2.isCorePluginEnabled('canvas')).toBe(true);
  });

  it('setCorePlugin writes the object shape', async () => {
    const cfg = new FakeConfig();
    const store = new SettingsStoreImpl(cfg);
    await store.load();
    await store.setCorePlugin('graph', false);
    const written = cfg.store.get('core-plugins') as Record<string, boolean>;
    expect(Array.isArray(written)).toBe(false);
    expect(written.graph).toBe(false);
  });

  it('preserves an unknown foreign key in appearance.json across an update', async () => {
    const cfg = new FakeConfig();
    cfg.store.set('appearance', {
      theme: 'moonstone',
      accentColor: '#ff0000',
      enabledCssSnippets: ['mine'],
      futurePluginKey: { nested: 42 },
    });
    const store = new SettingsStoreImpl(cfg);
    await store.load();
    expect(store.appearance.baseColorScheme).toBe('light');
    expect(store.appearance.accentColor).toBe('#ff0000');
    expect(store.appearance.enabledCssSnippets).toEqual(['mine']);

    await store.updateAppearance({ accentColor: '#00ff00' });

    const saved = cfg.store.get('appearance') as Record<string, unknown>;
    expect(saved.futurePluginKey).toEqual({ nested: 42 }); // foreign key survives
    expect(saved.accentColor).toBe('#00ff00');
    expect(saved.theme).toBe('moonstone'); // baseColorScheme -> observed `theme`
    expect(saved.enabledCssSnippets).toEqual(['mine']);
  });

  it('preserves an unknown foreign key in app.json and writes only non-defaults', async () => {
    const cfg = new FakeConfig();
    cfg.store.set('app', {
      readableLineLength: false,
      futureEditorKey: 'keep-me',
    });
    const store = new SettingsStoreImpl(cfg);
    await store.load();
    expect(store.app.readableLineLength).toBe(false);

    await store.updateApp({ tabSize: 2 });

    const saved = cfg.store.get('app') as Record<string, unknown>;
    expect(saved.futureEditorKey).toBe('keep-me'); // foreign key survives
    expect(saved.readableLineLength).toBe(false); // non-default persisted
    expect(saved.tabSize).toBe(2);
    // A key left at its default is NOT written.
    expect('spellcheck' in saved).toBe(DEFAULT_APP_SETTINGS.spellcheck !== true);
  });

  it('starts from documented defaults with an empty config', async () => {
    const store = new SettingsStoreImpl(new FakeConfig());
    await store.load();
    expect(store.app).toEqual(DEFAULT_APP_SETTINGS);
    expect(store.appearance).toEqual(DEFAULT_APPEARANCE_SETTINGS);
  });
});
