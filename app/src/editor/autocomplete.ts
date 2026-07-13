/**
 * Editor autocomplete — OWNER: W3b editor (digest-core §3, digest-ui §5.3).
 *
 * Trigger sources over the current line before the cursor:
 *   [[            files + aliases (alias pick emits [[Note|alias]], curved-arrow)
 *   [[#           headings in the CURRENT note
 *   [[##          vault-wide heading search
 *   [[Note#       headings in the target note
 *   [[Note#^      blocks in the target note (^id)
 *   [[^^          vault-wide block search
 *   #             tags from metadataCache.getAllTags() (first-seen casing)
 *   /             editor-scoped commands (runs the command on pick)
 *
 * Ranking uses core/fuzzy.ts (prepareFuzzySearch) — never a bespoke matcher.
 * Link text is generated via metadataCache.fileToLinktext, honoring
 * useMarkdownLinks + newLinkFormat.
 */
import type { CompletionContext, CompletionResult, Completion } from '@codemirror/autocomplete';
import type { App, TFile } from '@/core/types';
import { prepareFuzzySearch } from '@/core/fuzzy';
import { splitLinktext } from '@/core/metadata/link-resolution';

const MAX_RESULTS = 50;

export function ofmCompletionSource(app: App) {
  return (context: CompletionContext): CompletionResult | null => {
    const line = context.state.doc.lineAt(context.pos);
    const before = line.text.slice(0, context.pos - line.from);

    const wiki = /\[\[([^\]\n]*)$/.exec(before);
    if (wiki) return wikilinkCompletions(app, context, line.from + wiki.index + 2, wiki[1] ?? '');

    const tag = /(?:^|[\s([{"'>~])#([\p{L}\p{N}_/-]*)$/u.exec(before);
    if (tag) {
      const q = tag[1] ?? '';
      const start = context.pos - q.length;
      return tagCompletions(app, context, start, q);
    }

    const slash = /(?:^|\s)\/([\w-]*)$/.exec(before);
    if (slash) {
      const q = slash[1] ?? '';
      const start = context.pos - q.length - 1; // include the '/'
      return slashCompletions(app, context, start, q);
    }

    return null;
  };
}

/* -------------------------------------------------------------------------- */
/* [[ wikilink / heading / block                                              */
/* -------------------------------------------------------------------------- */

function wikilinkCompletions(
  app: App,
  context: CompletionContext,
  queryStart: number,
  raw: string,
): CompletionResult | null {
  const sourcePath = activeSourcePath(app);
  const hashIdx = raw.indexOf('#');

  if (hashIdx !== -1) {
    const notePart = raw.slice(0, hashIdx);
    const sub = raw.slice(hashIdx + 1);
    // Vault-wide searches.
    if (notePart === '' && sub.startsWith('#')) return vaultHeadingCompletions(app, context, sub.slice(1));
    if (notePart === '' && sub.startsWith('^')) return vaultBlockCompletions(app, context, sub.slice(1));
    // Current-note headings ([[#...).
    const targetFile =
      notePart === ''
        ? app.vault.getFileByPath(sourcePath)
        : app.metadataCache.getFirstLinkpathDest(notePart, sourcePath);
    if (!targetFile) return null;
    if (sub.startsWith('^')) return blockCompletions(app, context, targetFile, sub.slice(1));
    return headingCompletions(app, context, targetFile, sub);
  }

  // File + alias suggestions.
  const matcher = prepareFuzzySearch(raw);
  const scored: Array<{ score: number; option: Completion }> = [];
  for (const file of app.vault.getMarkdownFiles()) {
    const linktext = app.metadataCache.fileToLinktext(file, sourcePath);
    const nameHit = matcher(file.basename);
    if (nameHit) {
      scored.push({
        score: nameHit.score,
        option: {
          label: file.basename,
          detail: file.parent || undefined,
          type: 'file',
          apply: buildLinkInsert(app, linktext, undefined),
        },
      });
    }
    for (const alias of app.metadataCache.getAliases(file)) {
      const aliasHit = matcher(alias);
      if (aliasHit) {
        scored.push({
          score: aliasHit.score + 0.1,
          option: {
            label: alias,
            detail: `↪ ${file.basename}`,
            type: 'alias',
            apply: buildLinkInsert(app, linktext, alias),
          },
        });
      }
    }
  }
  return finalize(context, queryStart, scored);
}

/**
 * Build the inserted text for a link pick. The `[[` is already typed, so this
 * always completes to wikilink form (closing `]]`); an alias pick emits the
 * canonical `Note|alias` per digest-core §3.2.
 */
function buildLinkInsert(_app: App, linktext: string, alias: string | undefined): string {
  return alias ? `${linktext}|${alias}]]` : `${linktext}]]`;
}

function headingCompletions(app: App, context: CompletionContext, file: TFile, query: string): CompletionResult | null {
  const cache = app.metadataCache.getFileCache(file);
  const headings = cache?.headings ?? [];
  const matcher = prepareFuzzySearch(query);
  const start = context.pos - query.length;
  const scored = headings
    .map((h) => ({ hit: matcher(h.heading), h }))
    .filter((x) => x.hit)
    .map((x) => ({
      score: x.hit!.score,
      option: { label: x.h.heading, detail: '#'.repeat(x.h.level), type: 'text', apply: `${x.h.heading}]]` } as Completion,
    }));
  return finalize(context, start, scored);
}

function blockCompletions(app: App, context: CompletionContext, file: TFile, query: string): CompletionResult | null {
  const cache = app.metadataCache.getFileCache(file);
  const blocks = cache?.blocks ?? {};
  const matcher = prepareFuzzySearch(query);
  const start = context.pos - query.length;
  const scored = Object.values(blocks)
    .map((b) => ({ hit: matcher(b.id), b }))
    .filter((x) => x.hit)
    .map((x) => ({
      score: x.hit!.score,
      option: { label: `^${x.b.id}`, type: 'text', apply: `^${x.b.id}]]` } as Completion,
    }));
  return finalize(context, start, scored);
}

function vaultHeadingCompletions(app: App, context: CompletionContext, query: string): CompletionResult | null {
  const matcher = prepareFuzzySearch(query);
  const sourcePath = activeSourcePath(app);
  const start = context.pos - query.length;
  const scored: Array<{ score: number; option: Completion }> = [];
  for (const file of app.vault.getMarkdownFiles()) {
    const linktext = app.metadataCache.fileToLinktext(file, sourcePath);
    for (const h of app.metadataCache.getFileCache(file)?.headings ?? []) {
      const hit = matcher(h.heading);
      if (hit) {
        scored.push({
          score: hit.score,
          option: {
            label: h.heading,
            detail: file.basename,
            type: 'text',
            apply: `${linktext}#${h.heading}]]`,
          },
        });
      }
    }
  }
  return finalize(context, start, scored);
}

function vaultBlockCompletions(app: App, context: CompletionContext, query: string): CompletionResult | null {
  const matcher = prepareFuzzySearch(query);
  const sourcePath = activeSourcePath(app);
  const start = context.pos - query.length;
  const scored: Array<{ score: number; option: Completion }> = [];
  for (const file of app.vault.getMarkdownFiles()) {
    const linktext = app.metadataCache.fileToLinktext(file, sourcePath);
    for (const b of Object.values(app.metadataCache.getFileCache(file)?.blocks ?? {})) {
      const hit = matcher(b.id);
      if (hit) {
        scored.push({
          score: hit.score,
          option: { label: `^${b.id}`, detail: file.basename, type: 'text', apply: `${linktext}#^${b.id}]]` },
        });
      }
    }
  }
  return finalize(context, start, scored);
}

/* -------------------------------------------------------------------------- */
/* # tags                                                                     */
/* -------------------------------------------------------------------------- */

function tagCompletions(app: App, context: CompletionContext, start: number, query: string): CompletionResult | null {
  const matcher = prepareFuzzySearch(query);
  const scored = app.metadataCache
    .getAllTags()
    .map((t) => ({ hit: matcher(t.tag.slice(1)), t }))
    .filter((x) => x.hit)
    .map((x) => ({
      score: x.hit!.score + Math.min(x.t.count, 20) * 0.02,
      option: { label: x.t.tag, detail: String(x.t.count), type: 'keyword', apply: x.t.tag.slice(1) } as Completion,
    }));
  return finalize(context, start, scored);
}

/* -------------------------------------------------------------------------- */
/* / slash commands                                                           */
/* -------------------------------------------------------------------------- */

function slashCompletions(app: App, context: CompletionContext, start: number, query: string): CompletionResult | null {
  const matcher = prepareFuzzySearch(query);
  const scored = app.commands
    .all()
    .map((cmd) => ({ hit: matcher(cmd.name), cmd }))
    .filter((x) => x.hit)
    .map((x) => ({
      score: x.hit!.score,
      option: {
        label: x.cmd.name,
        type: 'function',
        apply: (view: import('@codemirror/view').EditorView, _c: Completion, from: number, to: number) => {
          view.dispatch({ changes: { from, to, insert: '' } });
          void app.commands.execute(x.cmd.id);
        },
      } as Completion,
    }));
  return finalize(context, start, scored);
}

/* -------------------------------------------------------------------------- */

function finalize(
  context: CompletionContext,
  from: number,
  scored: Array<{ score: number; option: Completion }>,
): CompletionResult | null {
  if (scored.length === 0) {
    // Keep the popup open while the user is still typing a trigger.
    return context.explicit ? { from, options: [] } : null;
  }
  scored.sort((a, b) => b.score - a.score);
  const options = scored.slice(0, MAX_RESULTS).map((s) => s.option);
  return { from, options, filter: false };
}

function activeSourcePath(app: App): string {
  return app.workspace.getActiveFile() ?? '';
}
