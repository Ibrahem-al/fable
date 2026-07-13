/**
 * Command-palette ranking — OWNER: W5f commands (pure, unit-tested).
 * Fuzzy matching goes through core/fuzzy.ts ONLY (shared with the switcher and
 * link autocomplete). Availability, recents-first-on-empty, and pinned ordering
 * live here so the React shell (palette.tsx) stays declarative.
 */
import type { Command } from '@/core/types';
import { prepareFuzzySearch, type FuzzyMatch } from '@/core/fuzzy';

export interface PaletteItem {
  command: Command;
  /** Fuzzy match for highlighting; null on an empty query. */
  match: FuzzyMatch | null;
  pinned: boolean;
}

/**
 * A command is available when its checkCallback reports so (checking=true), or
 * when it has a plain callback. Commands with neither are inert -> hidden.
 * Editor-only commands use checkCallback(true) === (an editor is active), so
 * they drop out of the list when no editor is focused (digest §5.2).
 */
export function isCommandAvailable(cmd: Command): boolean {
  if (cmd.checkCallback) return cmd.checkCallback(true) !== false;
  return typeof cmd.callback === 'function';
}

/**
 * Rank the palette for `query`. Empty query: pinned (config order), then recents
 * (MRU), then the rest alphabetically. Non-empty: fuzzy score desc, recency as a
 * tiebreak, name as the final tiebreak. Unavailable commands are filtered out.
 */
export function rankCommands(
  commands: Command[],
  query: string,
  opts: { recents: string[]; pinned: string[] },
): PaletteItem[] {
  const available = commands.filter(isCommandAvailable);
  const pinnedSet = new Set(opts.pinned);
  const q = query.trim();

  if (q.length === 0) {
    const byId = new Map(available.map((c) => [c.id, c]));
    const seen = new Set<string>();
    const out: PaletteItem[] = [];
    const take = (id: string, pinned: boolean): void => {
      const c = byId.get(id);
      if (!c || seen.has(id)) return;
      seen.add(id);
      out.push({ command: c, match: null, pinned });
    };
    for (const id of opts.pinned) take(id, true);
    for (const id of opts.recents) take(id, pinnedSet.has(id));
    const rest = available
      .filter((c) => !seen.has(c.id))
      .sort((a, b) => a.name.localeCompare(b.name));
    for (const c of rest) out.push({ command: c, match: null, pinned: pinnedSet.has(c.id) });
    return out;
  }

  const matcher = prepareFuzzySearch(q);
  const recentRank = new Map(opts.recents.map((id, i) => [id, i] as const));
  const scored: Array<PaletteItem & { score: number }> = [];
  for (const command of available) {
    const match = matcher(command.name);
    if (!match) continue;
    scored.push({ command, match, pinned: pinnedSet.has(command.id), score: match.score });
  }
  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    const ra = recentRank.get(a.command.id) ?? Number.POSITIVE_INFINITY;
    const rb = recentRank.get(b.command.id) ?? Number.POSITIVE_INFINITY;
    if (ra !== rb) return ra - rb;
    return a.command.name.localeCompare(b.command.name);
  });
  return scored.map(({ command, match, pinned }) => ({ command, match, pinned }));
}
