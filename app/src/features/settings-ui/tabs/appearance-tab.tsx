/**
 * Appearance settings tab (→ appearance.json) — OWNER: W5e settings-theming.
 * Base color scheme, accent color, fonts + size, inline title / view header,
 * theme selection, and the CSS snippets manager. All appearance writes flow
 * through app.settings.updateAppearance → core applyAppearanceToDom → our
 * registered hook (theme.css + snippet <style> injection).
 */
import { useEffect, useState } from 'react';
import type { App, AppearanceSettings } from '@/core/types';
import {
  DebouncedTextInput,
  Dropdown,
  NumberField,
  SettingItem,
  SettingsSection,
  TextButton,
  Toggle,
  useSettingsTick,
} from '../components';
import { ACCENT_PRESETS, accentHexOrDefault } from '../color';
import {
  createSnippet,
  listSnippetNames,
  listThemeNames,
  toggleSnippet,
} from '../snippets';
import { refreshAll } from '../theme-loader';

function AccentControl({ app }: { app: App }) {
  const a = app.settings.appearance;
  const setAcc = (hex: string): void => void app.settings.updateAppearance({ accentColor: hex });
  return (
    <div className="fable-accent">
      <input
        type="color"
        className="fable-color-input"
        aria-label="Accent color"
        value={accentHexOrDefault(a.accentColor)}
        onChange={(e) => setAcc(e.target.value)}
      />
      <div className="fable-accent-swatches">
        {ACCENT_PRESETS.map((p) => (
          <button
            key={p.hex}
            type="button"
            className="fable-swatch"
            title={p.label}
            aria-label={p.label}
            style={{ background: p.hex }}
            onClick={() => setAcc(p.hex)}
          />
        ))}
      </div>
      {a.accentColor ? <TextButton label="Reset" onClick={() => setAcc('')} /> : null}
    </div>
  );
}

function starterSnippet(hue: number): string {
  return `/* A Fable CSS snippet — edit this file in your vault's snippets folder,
   then click "Reload snippets". Toggling it recolors the accent, showing how
   snippets override theme tokens (later-enabled snippets win the cascade). */
body {
  --accent-h: ${hue} !important;
  --accent-s: 80% !important;
  --accent-l: 62% !important;
}
`;
}

function SnippetsSection({ app }: { app: App }) {
  const [names, setNames] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const enabled = app.settings.appearance.enabledCssSnippets;

  const load = async (): Promise<void> => setNames(await listSnippetNames(app));
  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [app]);

  const toggle = (name: string, on: boolean): void => {
    void app.settings.updateAppearance({ enabledCssSnippets: toggleSnippet(enabled, name, on) });
  };
  const reload = async (): Promise<void> => {
    setBusy(true);
    await refreshAll(app);
    await load();
    setBusy(false);
  };
  const create = async (): Promise<void> => {
    setBusy(true);
    await createSnippet(app, 'Untitled snippet', starterSnippet((names.length * 47) % 360));
    await refreshAll(app);
    await load();
    setBusy(false);
  };

  return (
    <SettingItem
      name="CSS snippets"
      description="Individual .css files in your vault's snippets folder. Enabled snippets stack on top of the theme in load order."
      vertical
      control={
        <div className="fable-snippets">
          <div className="fable-snippets-actions">
            <TextButton label="New snippet" onClick={() => void create()} />
            <TextButton label={busy ? 'Reloading…' : 'Reload snippets'} onClick={() => void reload()} />
          </div>
          {names.length > 0 ? (
            <ul className="fable-snippets-list">
              {names.map((name) => (
                <li key={name} className="fable-snippet-row">
                  <span className="fable-snippet-name">{name}</span>
                  <Toggle
                    value={enabled.includes(name)}
                    ariaLabel={`Toggle snippet ${name}`}
                    onChange={(on) => toggle(name, on)}
                  />
                </li>
              ))}
            </ul>
          ) : (
            <div className="fable-empty-note u-faint">
              No snippets found. Use “New snippet” to add one.
            </div>
          )}
        </div>
      }
    />
  );
}

function ThemeSection({ app }: { app: App }) {
  const [themes, setThemes] = useState<string[]>([]);
  const a = app.settings.appearance;
  useEffect(() => {
    void listThemeNames(app).then(setThemes);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [app]);
  const options = [
    { value: '', label: 'Fable Violet (default)' },
    ...themes.map((t) => ({ value: t, label: t })),
  ];
  return (
    <SettingItem
      name="Theme"
      description="Fable ships one built-in theme. A community theme browser is out of scope in v1 — drop a theme folder into your vault's themes directory and reload to use it."
      control={
        <Dropdown
          value={a.cssTheme}
          options={options}
          onChange={(v) => void app.settings.updateAppearance({ cssTheme: v })}
        />
      }
    />
  );
}

export function AppearanceTab({ app }: { app: App }) {
  useSettingsTick(app);
  const a = app.settings.appearance;
  const set = (patch: Partial<AppearanceSettings>): void => void app.settings.updateAppearance(patch);

  return (
    <>
      <SettingsSection heading="Color">
        <SettingItem
          name="Base color scheme"
          description="Choose light or dark, or follow your operating system."
          control={
            <Dropdown
              value={a.baseColorScheme}
              options={[
                { value: 'system', label: 'Adapt to system' },
                { value: 'light', label: 'Light' },
                { value: 'dark', label: 'Dark' },
              ]}
              onChange={(v) => set({ baseColorScheme: v })}
            />
          }
        />
        <SettingItem
          name="Accent color"
          description="Drives --accent-h/s/l across the interface, including links and tags."
          control={<AccentControl app={app} />}
        />
        <ThemeSection app={app} />
      </SettingsSection>

      <SettingsSection heading="Font">
        <SettingItem
          name="Font size"
          description="Base text size for notes."
          control={
            <NumberField
              value={a.baseFontSize}
              min={10}
              max={30}
              suffix="px"
              onCommit={(v) => set({ baseFontSize: v })}
            />
          }
        />
        <SettingItem
          name="Interface font"
          description="Used for the app chrome. Empty = system default."
          control={
            <DebouncedTextInput
              value={a.interfaceFontFamily}
              placeholder="System default"
              onCommit={(v) => set({ interfaceFontFamily: v })}
            />
          }
        />
        <SettingItem
          name="Text font"
          description="Used for note content."
          control={
            <DebouncedTextInput
              value={a.textFontFamily}
              placeholder="System default"
              onCommit={(v) => set({ textFontFamily: v })}
            />
          }
        />
        <SettingItem
          name="Monospace font"
          description="Used for code."
          control={
            <DebouncedTextInput
              value={a.monospaceFontFamily}
              placeholder="System default"
              monospace
              onCommit={(v) => set({ monospaceFontFamily: v })}
            />
          }
        />
      </SettingsSection>

      <SettingsSection heading="Interface">
        <SettingItem
          name="Show inline title"
          description="Display the note's title above its content."
          control={<Toggle value={a.showInlineTitle} onChange={(v) => set({ showInlineTitle: v })} />}
        />
        <SettingItem
          name="Show tab title bar"
          description="Show the header bar (title + navigation) on each pane."
          control={<Toggle value={a.showViewHeader} onChange={(v) => set({ showViewHeader: v })} />}
        />
      </SettingsSection>

      <SettingsSection heading="CSS">
        <SnippetsSection app={app} />
      </SettingsSection>
    </>
  );
}
