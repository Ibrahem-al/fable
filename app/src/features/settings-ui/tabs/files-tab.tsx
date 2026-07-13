/**
 * Files & links settings tab (→ app.json) — OWNER: W5e settings-theming.
 * Attachment location (all four modes W3a resolves), link format + auto-update,
 * deleted-file destination, and the excluded-files pattern list.
 */
import { useState } from 'react';
import type { App, AppSettings } from '@/core/types';
import {
  DebouncedTextInput,
  Dropdown,
  SettingItem,
  SettingsSection,
  TextButton,
  Toggle,
  useSettingsTick,
} from '../components';

type AttachmentMode = 'vault' | 'specified' | 'current' | 'subfolder';

function modeOf(path: string): AttachmentMode {
  if (path === '/' || path === '') return 'vault';
  if (path === './') return 'current';
  if (path.startsWith('./')) return 'subfolder';
  return 'specified';
}

function AttachmentSetting({ app }: { app: App }) {
  const s = app.settings.app;
  const set = (patch: Partial<AppSettings>): void => void app.settings.updateApp(patch);
  const mode = modeOf(s.attachmentFolderPath);
  const [folder, setFolder] = useState(mode === 'specified' ? s.attachmentFolderPath : 'Attachments');
  const [sub, setSub] = useState(mode === 'subfolder' ? s.attachmentFolderPath.slice(2) : 'attachments');

  const changeMode = (m: AttachmentMode): void => {
    if (m === 'vault') set({ attachmentFolderPath: '/' });
    else if (m === 'current') set({ attachmentFolderPath: './' });
    else if (m === 'specified') set({ attachmentFolderPath: folder || 'Attachments' });
    else set({ attachmentFolderPath: './' + (sub || 'attachments') });
  };

  return (
    <>
      <SettingItem
        name="Default location for new attachments"
        description="Where pasted or dropped images and files are saved."
        control={
          <Dropdown
            value={mode}
            options={[
              { value: 'vault', label: 'Vault folder' },
              { value: 'specified', label: 'In the folder specified below' },
              { value: 'current', label: 'Same folder as current file' },
              { value: 'subfolder', label: 'In subfolder under current folder' },
            ]}
            onChange={changeMode}
          />
        }
      />
      {mode === 'specified' ? (
        <SettingItem
          name="Attachment folder path"
          control={
            <DebouncedTextInput
              value={folder}
              placeholder="Attachments"
              onCommit={(v) => {
                setFolder(v);
                set({ attachmentFolderPath: v || 'Attachments' });
              }}
            />
          }
        />
      ) : null}
      {mode === 'subfolder' ? (
        <SettingItem
          name="Subfolder name"
          control={
            <DebouncedTextInput
              value={sub}
              placeholder="attachments"
              onCommit={(v) => {
                setSub(v);
                set({ attachmentFolderPath: './' + (v || 'attachments') });
              }}
            />
          }
        />
      ) : null}
    </>
  );
}

function ExcludedFiles({ app }: { app: App }) {
  const s = app.settings.app;
  const [draft, setDraft] = useState('');
  const set = (list: string[]): void => void app.settings.updateApp({ userIgnoreFilters: list });

  const add = (): void => {
    const v = draft.trim();
    if (!v || s.userIgnoreFilters.includes(v)) {
      setDraft('');
      return;
    }
    set([...s.userIgnoreFilters, v]);
    setDraft('');
  };

  return (
    <SettingItem
      name="Excluded files"
      description="Files matching these patterns are down-ranked in the switcher and omitted from search, graph and unlinked mentions."
      vertical
      control={
        <div className="fable-excluded">
          <div className="fable-excluded-add">
            <input
              type="text"
              className="fable-text-input"
              value={draft}
              placeholder="path fragment or /regex/"
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') add();
              }}
            />
            <TextButton label="Add" onClick={add} />
          </div>
          {s.userIgnoreFilters.length > 0 ? (
            <ul className="fable-excluded-list">
              {s.userIgnoreFilters.map((p) => (
                <li key={p}>
                  <code>{p}</code>
                  <button
                    type="button"
                    className="fable-chip-remove"
                    aria-label={`Remove ${p}`}
                    onClick={() => set(s.userIgnoreFilters.filter((x) => x !== p))}
                  >
                    ×
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <div className="fable-empty-note u-faint">No excluded patterns.</div>
          )}
        </div>
      }
    />
  );
}

export function FilesTab({ app }: { app: App }) {
  useSettingsTick(app);
  const s = app.settings.app;
  const set = (patch: Partial<AppSettings>): void => void app.settings.updateApp(patch);

  return (
    <>
      <SettingsSection heading="Attachments">
        <AttachmentSetting app={app} />
      </SettingsSection>

      <SettingsSection heading="Links">
        <SettingItem
          name="Use [[Wikilinks]]"
          description="Off writes Markdown [links](path) instead. Both are always read."
          control={
            <Toggle
              value={!s.useMarkdownLinks}
              onChange={(v) => set({ useMarkdownLinks: !v })}
            />
          }
        />
        <SettingItem
          name="New link format"
          description="The path Fable writes when creating a link."
          control={
            <Dropdown
              value={s.newLinkFormat}
              options={[
                { value: 'shortest', label: 'Shortest path when possible' },
                { value: 'relative', label: 'Relative path to file' },
                { value: 'absolute', label: 'Absolute path in vault' },
              ]}
              onChange={(v) => set({ newLinkFormat: v })}
            />
          }
        />
        <SettingItem
          name="Automatically update internal links"
          description="Rewrite links across the vault when a note is renamed or moved."
          control={
            <Toggle value={s.alwaysUpdateLinks} onChange={(v) => set({ alwaysUpdateLinks: v })} />
          }
        />
      </SettingsSection>

      <SettingsSection heading="Files">
        <SettingItem
          name="Deleted files"
          description="What happens when you delete a file from within Fable."
          control={
            <Dropdown
              value={s.trashOption}
              options={[
                { value: 'system', label: 'Move to system trash' },
                { value: 'local', label: 'Move to Obsidian trash (.trash)' },
                { value: 'none', label: 'Permanently delete' },
              ]}
              onChange={(v) => set({ trashOption: v })}
            />
          }
        />
        <ExcludedFiles app={app} />
      </SettingsSection>
    </>
  );
}
