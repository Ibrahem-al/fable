/**
 * Quick-switcher ranking — OWNER: W5f commands (pure, unit-tested).
 * Fuzzy over note basenames + aliases + unresolved link names, all via
 * core/fuzzy.ts. Excluded files (settings.app.userIgnoreFilters) are DOWN-RANKED,
 * not hidden (digest §5.1). Aliases are labeled; unresolved names are labeled
 * "Not created"; empty query returns recents.
 */
import type { App, TFile, VaultPath } from '@/core/types';
import { prepareFuzzySearch, type FuzzyMatch } from '@/core/fuzzy';
import { isExcludedPath } from '@/core/metadata/cache';

export type SwitcherItemKind = 'file' | 'alias' | 'unresolved' | 'create';

export interface SwitcherItem {
  kind: SwitcherItemKind;
  /** Linktext / path used to open (or the name to create). */
  target: string;
  /** Primary display text: basename, alias, or unresolved/typed name. */
  display: string;
  /** Secondary muted text: folder, aliased-from note, or a status label. */
  sub: string;
  file: TFile | null;
  match: FuzzyMatch | null;
  excluded: boolean;
}

const EXCLUDED_PENALTY = 1000;
const UNRESOLVED_PENALTY = 0.5;

function folderOf(path: VaultPath): string {
  const i = path.lastIndexOf('/');
  return i === -1 ? '' : path.slice(0, i);
}

function fileItem(app: App, file: TFile): SwitcherItem {
  return {
    kind: 'file',
    target: file.path,
    display: file.basename,
    sub: folderOf(file.path),
    file,
    match: null,
    excluded: isExcludedPath(file.path, app.settings.app.userIgnoreFilters),
  };
}

/** All switcher candidates for the current vault (files + aliases + unresolved). */
export function buildSwitcherItems(app: App): SwitcherItem[] {
  const files = app.vault.getMarkdownFiles();
  const items: SwitcherItem[] = [];
  const basenames = new Set<string>();

  for (const file of files) {
    basenames.add(file.basename.toLowerCase());
    const excluded = isExcludedPath(file.path, app.settings.app.userIgnoreFilters);
    items.push(fileItem(app, file));
    for (const alias of app.metadataCache.getAliases(file)) {
      items.push({
        kind: 'alias',
        target: file.path,
        display: alias,
        sub: file.basename,
        file,
        match: null,
        excluded,
      });
    }
  }

  const seenUnresolved = new Set<string>();
  for (const rec of Object.values(app.metadataCache.unresolvedLinks)) {
    for (const name of Object.keys(rec)) {
      const key = name.toLowerCase();
      if (basenames.has(key) || seenUnresolved.has(key)) continue;
      seenUnresolved.add(key);
      items.push({
        kind: 'unresolved',
        target: name,
        display: name,
        sub: 'Not created',
        file: null,
        match: null,
        excluded: false,
      });
    }
  }
  return items;
}

/**
 * Rank candidates for a non-empty query. One row per file (best of basename /
 * alias); unresolved names kept separately. Excluded files sink to the bottom.
 */
export function rankSwitcherItems(items: SwitcherItem[], query: string): SwitcherItem[] {
  const q = query.trim();
  if (!q) return [];
  const matcher = prepareFuzzySearch(q);

  const scored: Array<{ item: SwitcherItem; score: number }> = [];
  for (const item of items) {
    const match = matcher(item.display);
    if (!match) continue;
    let score = match.score;
    if (item.excluded) score -= EXCLUDED_PENALTY;
    if (item.kind === 'unresolved') score -= UNRESOLVED_PENALTY;
    scored.push({ item: { ...item, match }, score });
  }
  scored.sort((a, b) => b.score - a.score);

  const takenFile = new Set<string>();
  const result: SwitcherItem[] = [];
  for (const { item } of scored) {
    if (item.file) {
      if (takenFile.has(item.file.path)) continue; // already have this file's best row
      takenFile.add(item.file.path);
    }
    result.push(item);
  }
  return result;
}

/** Recently opened notes (workspace lastOpenFiles); falls back to mtime order. */
export function recentSwitcherItems(app: App): SwitcherItem[] {
  const out: SwitcherItem[] = [];
  const seen = new Set<string>();
  for (const path of app.workspace.getLayout().lastOpenFiles) {
    if (seen.has(path)) continue;
    const file = app.vault.getFileByPath(path);
    if (!file || file.extension !== 'md') continue;
    seen.add(path);
    out.push(fileItem(app, file));
  }
  if (out.length === 0) {
    const byRecent = app.vault.getMarkdownFiles().slice().sort((a, b) => b.stat.mtime - a.stat.mtime);
    for (const file of byRecent) out.push(fileItem(app, file));
  }
  return out;
}

/** A synthetic "create note" row for a typed name that has no exact match. */
export function createRow(query: string): SwitcherItem {
  const name = query.trim();
  return {
    kind: 'create',
    target: name,
    display: name,
    sub: 'Enter to create',
    file: null,
    match: null,
    excluded: false,
  };
}

/** Full switcher list for a query: recents on empty, else ranked + create row. */
export function computeSwitcherRows(
  app: App,
  base: SwitcherItem[],
  query: string,
): SwitcherItem[] {
  const q = query.trim();
  if (!q) return recentSwitcherItems(app);
  const ranked = rankSwitcherItems(base, q);
  const exact = ranked.some(
    (it) => it.kind !== 'unresolved' && it.display.toLowerCase() === q.toLowerCase(),
  );
  return exact ? ranked : [...ranked, createRow(q)];
}
