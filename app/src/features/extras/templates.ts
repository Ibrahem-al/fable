/**
 * Templates — variable substitution + settings — OWNER: W5g extras.
 *
 * Pure, React-free logic for the Templates core plugin (digest-ecosystem §1.2
 * row 10). The switcher-style chooser lives in template-chooser.tsx; command
 * registration lives in index.ts. Kept dependency-light so it unit-tests cleanly.
 *
 * Settings persist to `.obsidian/templates.json` (observed keys: `folder`,
 * `dateFormat`, `timeFormat`) — read-tolerant, defaults filled in.
 */
import type { App, TFile } from '@/core/types';
import { isInsideFolder, pathBasename } from '@/core/paths';
import { formatDate } from './date-format';

export interface TemplatesSettings {
  /** Vault-relative folder holding template notes ('' = whole vault). */
  folder: string;
  /** Default format for {{date}}. */
  dateFormat: string;
  /** Default format for {{time}}. */
  timeFormat: string;
}

export const DEFAULT_TEMPLATES_SETTINGS: TemplatesSettings = {
  folder: 'Templates',
  dateFormat: 'YYYY-MM-DD',
  timeFormat: 'HH:mm',
};

/** Read `.obsidian/templates.json` tolerantly, filling defaults. */
export async function loadTemplatesSettings(app: App): Promise<TemplatesSettings> {
  const raw = await app.config.load<Record<string, unknown>>('templates');
  return {
    folder: typeof raw?.['folder'] === 'string' ? (raw['folder'] as string) : DEFAULT_TEMPLATES_SETTINGS.folder,
    dateFormat:
      typeof raw?.['dateFormat'] === 'string'
        ? (raw['dateFormat'] as string)
        : DEFAULT_TEMPLATES_SETTINGS.dateFormat,
    timeFormat:
      typeof raw?.['timeFormat'] === 'string'
        ? (raw['timeFormat'] as string)
        : DEFAULT_TEMPLATES_SETTINGS.timeFormat,
  };
}

/** Markdown files eligible as templates (inside the configured folder). */
export function listTemplateFiles(app: App, folder: string): TFile[] {
  const files = app.vault.getMarkdownFiles();
  const inFolder = folder.trim() === '' ? files : files.filter((f) => isInsideFolder(f.path, folder));
  return inFolder.sort((a, b) => a.basename.localeCompare(b.basename));
}

export interface TemplateVariableContext {
  /** Title substituted for {{title}} (the target note's basename). */
  title: string;
  /** Reference instant for {{date}}/{{time}} and their format overrides. */
  date: Date;
  dateFormat: string;
  timeFormat: string;
}

// {{ name }} or {{ name:FORMAT }} — name is letters only; unknown names untouched.
const VARIABLE = /\{\{\s*([a-zA-Z]+)\s*(?::\s*([^}]*?)\s*)?\}\}/g;

/**
 * Substitute Obsidian template variables in `content`:
 *   {{title}}            -> ctx.title
 *   {{date}} / {{time}}  -> formatDate(default format, ctx.date)
 *   {{date:FMT}}         -> formatDate(FMT, ctx.date) (also {{time:FMT}})
 * Any other `{{var}}` is left untouched (spec: "unknown vars untouched").
 * Matching is case-insensitive on the variable name.
 */
export function applyTemplateVariables(content: string, ctx: TemplateVariableContext): string {
  return content.replace(VARIABLE, (match, rawName: string, rawFmt: string | undefined): string => {
    const name = rawName.toLowerCase();
    const fmt = rawFmt && rawFmt.length > 0 ? rawFmt : undefined;
    switch (name) {
      case 'title':
        return ctx.title;
      case 'date':
        return formatDate(fmt ?? ctx.dateFormat, ctx.date);
      case 'time':
        return formatDate(fmt ?? ctx.timeFormat, ctx.date);
      default:
        return match; // unknown variable — leave verbatim
    }
  });
}

/** Title for {{title}} when inserting into `activePath` (basename, or ''). */
export function titleForPath(activePath: string | null): string {
  return activePath ? pathBasename(activePath) : '';
}
