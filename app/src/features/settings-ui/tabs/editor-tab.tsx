/**
 * Editor settings tab (→ app.json) — OWNER: W5e settings-theming.
 * Every control writes an AppSettings slice through app.settings.updateApp; the
 * editor reconfigures live (readable width, line numbers, tab size, auto-pair,
 * strict line breaks, properties, default mode — see MODULES.md verify note).
 */
import type { App, AppSettings } from '@/core/types';
import {
  Dropdown,
  NumberField,
  SettingItem,
  SettingsSection,
  Toggle,
  useSettingsTick,
} from '../components';

export function EditorTab({ app }: { app: App }) {
  useSettingsTick(app);
  const s = app.settings.app;
  const set = (patch: Partial<AppSettings>): void => void app.settings.updateApp(patch);

  return (
    <>
      <SettingsSection heading="Display">
        <SettingItem
          name="Default view for new tabs"
          description="Whether newly opened notes start in Editing or Reading view."
          control={
            <Dropdown
              value={s.defaultViewMode}
              options={[
                { value: 'source', label: 'Editing' },
                { value: 'preview', label: 'Reading' },
              ]}
              onChange={(v) => set({ defaultViewMode: v })}
            />
          }
        />
        <SettingItem
          name="Default editing mode"
          description="Live Preview renders formatting inline; Source shows raw Markdown."
          control={
            <Dropdown
              value={s.livePreview ? 'live' : 'source'}
              options={[
                { value: 'live', label: 'Live Preview' },
                { value: 'source', label: 'Source' },
              ]}
              onChange={(v) => set({ livePreview: v === 'live' })}
            />
          }
        />
        <SettingItem
          name="Properties in document"
          description="How frontmatter appears at the top of a note."
          control={
            <Dropdown
              value={s.propertiesInDocument}
              options={[
                { value: 'visible', label: 'Visible' },
                { value: 'hidden', label: 'Hidden' },
                { value: 'source', label: 'Source' },
              ]}
              onChange={(v) => set({ propertiesInDocument: v })}
            />
          }
        />
        <SettingItem
          name="Readable line length"
          description="Constrain the editor text column to a comfortable width."
          control={
            <Toggle value={s.readableLineLength} onChange={(v) => set({ readableLineLength: v })} />
          }
        />
        <SettingItem
          name="Show line numbers"
          control={<Toggle value={s.showLineNumber} onChange={(v) => set({ showLineNumber: v })} />}
        />
        <SettingItem
          name="Show indentation guides"
          control={<Toggle value={s.showIndentGuide} onChange={(v) => set({ showIndentGuide: v })} />}
        />
      </SettingsSection>

      <SettingsSection heading="Behavior">
        <SettingItem
          name="Auto-pair brackets"
          description="Typing an opening bracket inserts the matching closing bracket."
          control={
            <Toggle value={s.autoPairBrackets} onChange={(v) => set({ autoPairBrackets: v })} />
          }
        />
        <SettingItem
          name="Auto-pair Markdown syntax"
          description="Wrap a selection when you type *, _, `, ==, ~ or a quote."
          control={
            <Toggle value={s.autoPairMarkdown} onChange={(v) => set({ autoPairMarkdown: v })} />
          }
        />
        <SettingItem
          name="Smart lists"
          description="Auto-manage list indentation and renumbering."
          control={
            <Toggle value={s.smartIndentList} onChange={(v) => set({ smartIndentList: v })} />
          }
        />
        <SettingItem
          name="Fold heading"
          control={<Toggle value={s.foldHeading} onChange={(v) => set({ foldHeading: v })} />}
        />
        <SettingItem
          name="Fold indent"
          control={<Toggle value={s.foldIndent} onChange={(v) => set({ foldIndent: v })} />}
        />
        <SettingItem
          name="Strict line breaks"
          description="Off: a single newline is a line break in Reading view (Obsidian default)."
          control={
            <Toggle value={s.strictLineBreaks} onChange={(v) => set({ strictLineBreaks: v })} />
          }
        />
      </SettingsSection>

      <SettingsSection heading="Indentation">
        <SettingItem
          name="Indent using tabs"
          description="Off uses spaces for new indentation."
          control={<Toggle value={s.useTab} onChange={(v) => set({ useTab: v })} />}
        />
        <SettingItem
          name="Tab indent size"
          control={
            <NumberField
              value={s.tabSize}
              min={1}
              max={8}
              onCommit={(v) => set({ tabSize: v })}
            />
          }
        />
      </SettingsSection>

      <SettingsSection heading="Language">
        <SettingItem
          name="Spellcheck"
          description="Underline misspelled words (relies on the browser spellchecker; placeholder in v1)."
          control={<Toggle value={s.spellcheck} onChange={(v) => set({ spellcheck: v })} />}
        />
        <SettingItem
          name="Vim key bindings"
          description="Modal editing (persisted; engine wiring is a later wave)."
          control={<Toggle value={s.vimMode} onChange={(v) => set({ vimMode: v })} />}
        />
        <SettingItem
          name="Always focus new tabs"
          description="Move focus to a tab when it opens."
          control={
            <Toggle value={s.alwaysFocusNewTabs} onChange={(v) => set({ alwaysFocusNewTabs: v })} />
          }
        />
      </SettingsSection>
    </>
  );
}
