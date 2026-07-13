/**
 * Daily notes — OWNER: W5g extras.
 *
 * Implements the Daily notes core plugin (digest-ecosystem §1.2 row 12):
 *   - "Open today's daily note": open if it exists (NEVER re-template), else
 *     create from the configured template and open.
 *   - "Open previous / next daily note": step one calendar day from the current
 *     daily note (or today when none is active) and open/create it.
 *
 * Settings persist to `.obsidian/daily-notes.json` (observed keys: `format`,
 * `folder`, `template`, `autorun`). A `/` in the format nests subfolders
 * (e.g. `YYYY/MM/YYYY-MM-DD`). Date formatting is our hand-rolled formatDate —
 * no moment/dayjs dependency. Template variables reuse the Templates engine.
 *
 * React-free; the commands are wired in index.ts.
 */
import type { App, TFile } from '@/core/types';
import { joinPath, pathBasename, parentPath, isInsideFolder } from '@/core/paths';
import { formatDate, parseDate, addDays } from './date-format';
import { applyTemplateVariables, loadTemplatesSettings } from './templates';

export interface DailyNotesSettings {
  /** Filename date format; `/` nests subfolders. */
  format: string;
  /** Folder for new daily notes ('' = vault root). */
  folder: string;
  /** Template note path ('' = none). */
  template: string;
}

export const DEFAULT_DAILY_NOTES_SETTINGS: DailyNotesSettings = {
  format: 'YYYY-MM-DD',
  folder: '',
  template: '',
};

/** Read `.obsidian/daily-notes.json` tolerantly, filling defaults. */
export async function loadDailyNotesSettings(app: App): Promise<DailyNotesSettings> {
  const raw = await app.config.load<Record<string, unknown>>('daily-notes');
  return {
    format:
      typeof raw?.['format'] === 'string' && raw['format'] ? (raw['format'] as string) : DEFAULT_DAILY_NOTES_SETTINGS.format,
    folder: typeof raw?.['folder'] === 'string' ? (raw['folder'] as string) : DEFAULT_DAILY_NOTES_SETTINGS.folder,
    template: typeof raw?.['template'] === 'string' ? (raw['template'] as string) : DEFAULT_DAILY_NOTES_SETTINGS.template,
  };
}

/** Vault path for the daily note of `date` under the given settings. */
export function dailyNotePath(settings: DailyNotesSettings, date: Date): string {
  const name = `${formatDate(settings.format, date)}.md`;
  return joinPath(settings.folder, name);
}

/** In-flight creation guard so a double-invoke never templates twice. */
const creating = new Set<string>();

/**
 * Open today's/target daily note. Opens the existing note (no re-templating) or
 * creates it from the template and opens it. Idempotent under rapid re-invoke.
 */
export async function openOrCreateDailyNote(app: App, date: Date): Promise<TFile | null> {
  const settings = await loadDailyNotesSettings(app);
  const path = dailyNotePath(settings, date);
  const key = path.toLowerCase();

  const existing = app.vault.getFileByPath(path);
  if (existing) {
    app.workspace.openFile(existing.path, { active: true });
    return existing;
  }
  if (creating.has(key)) return null; // a create is already in flight

  creating.add(key);
  try {
    // Re-check after the async settings load closed any race window.
    const nowExisting = app.vault.getFileByPath(path);
    if (nowExisting) {
      app.workspace.openFile(nowExisting.path, { active: true });
      return nowExisting;
    }
    await ensureFolder(app, parentPath(path) ?? '');
    const content = await buildDailyNoteContent(app, settings, date, pathBasename(path));
    const file = await app.vault.create(path, content);
    app.workspace.openFile(file.path, { active: true });
    return file;
  } catch (err) {
    console.error('[fable] daily-notes: failed to create note', path, err);
    return null;
  } finally {
    creating.delete(key);
  }
}

/** Resolve the template body with variables substituted (or '' when none). */
async function buildDailyNoteContent(
  app: App,
  settings: DailyNotesSettings,
  date: Date,
  title: string,
): Promise<string> {
  if (!settings.template) return '';
  const templateFile =
    app.vault.getFileByPath(settings.template) ??
    app.vault.getFileByPath(settings.template.endsWith('.md') ? settings.template : `${settings.template}.md`);
  if (!templateFile) return '';
  const raw = await app.vault.cachedRead(templateFile).catch(() => '');
  const templates = await loadTemplatesSettings(app);
  return applyTemplateVariables(raw, {
    title,
    date,
    dateFormat: templates.dateFormat,
    timeFormat: templates.timeFormat,
  });
}

/** Create a folder (and ancestors) if it does not already exist. */
async function ensureFolder(app: App, folder: string): Promise<void> {
  if (folder === '' || app.vault.getFolderByPath(folder)) return;
  try {
    await app.vault.createFolder(folder);
  } catch {
    // The adapter also creates parents on write(); ignore races/duplicates.
  }
}

/**
 * The date to navigate from: the active file's date when it is a daily note,
 * else today. Lets prev/next step relative to the note you are viewing.
 */
export async function referenceDate(app: App): Promise<Date> {
  const settings = await loadDailyNotesSettings(app);
  const active = app.workspace.getActiveFile();
  if (active && isInsideFolder(active, settings.folder)) {
    const parsed = parseDate(settings.format, pathBasename(active));
    if (parsed) return parsed;
  }
  return new Date();
}

/** Open the daily note `offset` days from the reference date (creating it). */
export async function gotoOffsetDailyNote(app: App, offset: number): Promise<void> {
  const base = await referenceDate(app);
  await openOrCreateDailyNote(app, addDays(base, offset));
}
