/**
 * Recently-used commands — OWNER: W5f commands.
 * Session-scoped MRU list shared by the command palette (surfaces recents on an
 * empty query) and the KeymapManager (records hotkey-run commands too). Kept in
 * memory on purpose: recency is per-session, cheap, and never persisted.
 */
const MAX_RECENTS = 50;
const recent: string[] = [];

export function recordRecentCommand(id: string): void {
  const at = recent.indexOf(id);
  if (at !== -1) recent.splice(at, 1);
  recent.unshift(id);
  if (recent.length > MAX_RECENTS) recent.length = MAX_RECENTS;
}

export function getRecentCommands(): string[] {
  return recent.slice();
}

/** Test hook. */
export function clearRecentCommands(): void {
  recent.length = 0;
}
