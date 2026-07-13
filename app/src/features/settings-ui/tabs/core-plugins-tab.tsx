/**
 * Core plugins settings tab (→ core-plugins.json) — OWNER: W5e settings-theming.
 * Per-plugin on/off toggles driving app.settings.setCorePlugin (persists the
 * object shape; both legacy-array and object shapes are read). Honest note: in
 * v1 the toggle round-trips the enabled set and gates plugins that check it at
 * registration (e.g. daily notes / templates); live tear-down of already-mounted
 * core surfaces is a later integration concern.
 */
import { useMemo, useState } from 'react';
import type { App } from '@/core/types';
import { SettingItem, Toggle, useSettingsTick } from '../components';
import { prepareFuzzySearch } from '@/core/fuzzy';

interface PluginInfo {
  id: string;
  name: string;
  description: string;
}

/** Friendly labels for known core-plugin ids (digest-ecosystem §1.2). */
const CATALOG: PluginInfo[] = [
  { id: 'file-explorer', name: 'File explorer', description: 'Browse and manage vault files and folders.' },
  { id: 'global-search', name: 'Search', description: 'Full-text search across the whole vault.' },
  { id: 'switcher', name: 'Quick switcher', description: 'Jump to a note by name or alias.' },
  { id: 'graph', name: 'Graph view', description: 'Visualize the link graph of the vault.' },
  { id: 'backlink', name: 'Backlinks', description: 'Notes that link to the active note.' },
  { id: 'outgoing-link', name: 'Outgoing links', description: 'Links out of the active note.' },
  { id: 'tag-pane', name: 'Tags view', description: 'All tags in the vault with counts.' },
  { id: 'page-preview', name: 'Page preview', description: 'Hover preview of linked notes.' },
  { id: 'canvas', name: 'Canvas', description: 'Infinite spatial board of cards and connections.' },
  { id: 'outline', name: 'Outline', description: 'Heading outline of the active note.' },
  { id: 'properties', name: 'Properties view', description: 'Edit a note’s frontmatter properties.' },
  { id: 'bookmarks', name: 'Bookmarks', description: 'Quick-access shortcuts to files and searches.' },
  { id: 'command-palette', name: 'Command palette', description: 'Run any command by fuzzy name.' },
  { id: 'slash-command', name: 'Slash commands', description: 'In-editor “/” command menu.' },
  { id: 'daily-notes', name: 'Daily notes', description: 'Create and open one note per day.' },
  { id: 'templates', name: 'Templates', description: 'Insert reusable snippets with variables.' },
  { id: 'note-composer', name: 'Note composer', description: 'Split and merge notes with link updates.' },
  { id: 'zk-prefixer', name: 'Unique note creator', description: 'Zettelkasten timestamp-id notes.' },
  { id: 'word-count', name: 'Word count', description: 'Word / character count in the status bar.' },
  { id: 'footnote', name: 'Footnotes view', description: 'List of footnotes in the active note.' },
  { id: 'file-recovery', name: 'File recovery', description: 'Local content snapshots and version history.' },
  { id: 'random', name: 'Random note', description: 'Open a random note.' },
  { id: 'audio-recorder', name: 'Audio recorder', description: 'Record audio and embed it in a note.' },
  { id: 'workspaces', name: 'Workspaces', description: 'Save and restore whole layouts.' },
  { id: 'slides', name: 'Slides', description: 'Present a note as slides.' },
  { id: 'bases', name: 'Bases', description: 'Database views over note properties.' },
  { id: 'format-importer', name: 'Format converter', description: 'Bulk import / modernize notes.' },
  { id: 'webviewer', name: 'Web viewer', description: 'In-app browser tabs (desktop only).' },
  { id: 'sync', name: 'Sync', description: 'Obsidian Sync client (out of scope in Fable).' },
  { id: 'publish', name: 'Publish', description: 'Obsidian Publish client (out of scope in Fable).' },
];

export function CorePluginsTab({ app }: { app: App }) {
  useSettingsTick(app);
  const [query, setQuery] = useState('');

  // Union of the catalog and whatever ids are actually in the enable-map, so a
  // foreign/unknown id from core-plugins.json still shows a working toggle.
  const rows = useMemo(() => {
    const known = new Map(CATALOG.map((p) => [p.id, p]));
    const ids = new Set<string>([...CATALOG.map((p) => p.id), ...Object.keys(app.settings.corePlugins)]);
    return [...ids]
      .map((id) => known.get(id) ?? { id, name: id, description: 'Unknown plugin (from core-plugins.json).' })
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [app]);

  const matcher = prepareFuzzySearch(query);
  const filtered = query.trim()
    ? rows.filter((p) => matcher(p.name) !== null || matcher(p.id) !== null)
    : rows;

  return (
    <div className="fable-core-plugins">
      <div className="fable-notice">
        Toggles persist to <code>core-plugins.json</code>. Some plugins check this at startup; a few
        core surfaces already mounted in this session may need a reload to fully disable.
      </div>
      <input
        type="search"
        className="fable-hotkeys-search"
        placeholder="Filter plugins…"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      <div className="fable-hotkeys-list">
        {filtered.map((p) => (
          <SettingItem
            key={p.id}
            name={p.name}
            description={p.description}
            control={
              <Toggle
                value={app.settings.isCorePluginEnabled(p.id)}
                ariaLabel={`Toggle ${p.name}`}
                onChange={(v) => void app.settings.setCorePlugin(p.id, v)}
              />
            }
          />
        ))}
      </div>
    </div>
  );
}
