/**
 * Reading-view renderer — OWNER: W3b editor. Registered as app.renderer; reused
 * by panes / canvas / search. markdown-it + OFM plugins (md-plugins.ts) produce
 * the base HTML; this class post-processes the DOM for the async constructs
 * (note/image embeds, KaTeX math, live ```query``` blocks, code copy buttons)
 * and wires link/tag/checkbox interactions per the MODULES §W3b DOM contract.
 */
import MarkdownIt from 'markdown-it';
import type { App, MarkdownRenderer, TFile, VaultPath } from '@/core/types';
import { splitLinktext } from '@/core/metadata/link-resolution';
import { installOfmPlugins, splitInner } from './md-plugins';
import { isImagePath, isAudioPath, isVideoPath, isPdfPath } from './media';
import { renderMathIn } from './math';
import { sanitizeToFragment } from './sanitize-html';
import { renderModifiersFromEvent } from '../commands/open-helpers';

const EMBED_DEPTH_CAP = 5;

export interface RenderContext {
  depth: number;
  /** Lower-cased source paths currently on the embed stack (cycle guard). */
  stack: Set<string>;
}

export class FableMarkdownRenderer implements MarkdownRenderer {
  private md: MarkdownIt;

  constructor(private app: App) {
    this.md = new MarkdownIt({
      // Raw HTML is parsed, then run through an allowlist sanitizer (see
      // renderInto → sanitizeToFragment) before it reaches the live DOM, so safe
      // formatting tags are honored while script/handlers/unsafe URLs are stripped
      // (spec §3.15 / P1-3).
      html: true,
      linkify: true,
      breaks: !app.settings.app.strictLineBreaks,
      typographer: false,
    });
    installOfmPlugins(this.md, app);
    this.installFenceOverride();
  }

  async render(markdown: string, el: HTMLElement, sourcePath: VaultPath): Promise<void> {
    await this.renderInto(markdown, el, sourcePath, { depth: 0, stack: new Set() });
  }

  /** Depth-aware core used by both the public API and note transclusion. */
  private async renderInto(
    markdown: string,
    el: HTMLElement,
    sourcePath: VaultPath,
    ctx: RenderContext,
  ): Promise<void> {
    el.classList.add('markdown-rendered');
    // breaks may have changed since construction (settings are reactive).
    this.md.set({ breaks: !this.app.settings.app.strictLineBreaks });
    // Strip YAML frontmatter so it never renders as HR + list. The Properties
    // panel is the note-view's concern (rendered by markdown-view / the LP
    // FrontmatterWidget), NOT every render() caller — keeping it out here avoids
    // embeds inheriting the host note's properties.
    // Render to a string with raw HTML enabled, then sanitize in an inert doc
    // BEFORE it touches the live DOM (so no onerror/onload/script can fire), and
    // adopt the surviving nodes. The app's own embed <img>/<iframe> are added by
    // the post-processing below — after this pass — so they are unaffected.
    const html = this.md.render(stripFrontmatter(markdown), {
      sourcePath,
      lineOffset: frontmatterLineCount(markdown),
    });
    el.replaceChildren(sanitizeToFragment(html));
    this.processCodeBlocks(el);
    void renderMathIn(el);
    await this.processEmbeds(el, sourcePath, ctx);
    this.processQueryBlocks(el, sourcePath);
    this.attachInteractions(el, sourcePath);
  }

  /* ----- fenced ```query``` → live embed placeholder --------------------- */

  private installFenceOverride(): void {
    const md = this.md;
    const base =
      md.renderer.rules.fence ??
      ((tokens, idx, options, _env, self) => self.renderToken(tokens, idx, options));
    md.renderer.rules.fence = (tokens, idx, options, env, self) => {
      const token = tokens[idx]!;
      const info = token.info.trim().split(/\s+/)[0] ?? '';
      if (info === 'query') {
        return `<div class="query-embed" data-query="${escapeAttr(token.content)}"></div>`;
      }
      return base(tokens, idx, options, env, self);
    };
  }

  /* ----- code copy buttons ---------------------------------------------- */

  private processCodeBlocks(el: HTMLElement): void {
    el.querySelectorAll('pre > code').forEach((code) => {
      const pre = code.parentElement as HTMLElement;
      if (pre.querySelector('.copy-code-button')) return;
      const btn = document.createElement('button');
      btn.className = 'copy-code-button';
      btn.textContent = 'Copy';
      btn.addEventListener('click', () => {
        void navigator.clipboard?.writeText(code.textContent ?? '');
        btn.textContent = 'Copied';
        window.setTimeout(() => (btn.textContent = 'Copy'), 1200);
      });
      pre.appendChild(btn);
    });
  }

  /* ----- live query blocks (W5a) ---------------------------------------- */

  private processQueryBlocks(el: HTMLElement, sourcePath: VaultPath): void {
    const blocks = el.querySelectorAll<HTMLElement>('.query-embed[data-query]');
    if (blocks.length === 0) return;
    void (async () => {
      try {
        const mod = await import('@/features/search/query');
        blocks.forEach((block) => {
          const source = block.getAttribute('data-query') ?? '';
          block.removeAttribute('data-query');
          try {
            (mod as { renderQueryBlock?: (app: App, s: string, e: HTMLElement) => () => void })
              .renderQueryBlock?.(this.app, source, block);
          } catch (err) {
            block.textContent = `Query error: ${String(err)}`;
          }
        });
      } catch {
        blocks.forEach((b) => {
          b.classList.add('is-unsupported');
          b.textContent = 'Query blocks require the search module.';
        });
      }
      void sourcePath;
    })();
  }

  /* ----- embeds: images, note transclusion, other media ------------------ */

  private async processEmbeds(el: HTMLElement, sourcePath: VaultPath, ctx: RenderContext): Promise<void> {
    const embeds = Array.from(el.querySelectorAll<HTMLElement>('.internal-embed[data-src]'));
    for (const node of embeds) {
      const src = node.getAttribute('data-src') ?? '';
      const size = node.getAttribute('data-size') ?? '';
      await this.renderOneEmbed(node, src, size, sourcePath, ctx);
    }
  }

  private async renderOneEmbed(
    node: HTMLElement,
    src: string,
    size: string,
    sourcePath: VaultPath,
    ctx: RenderContext,
  ): Promise<void> {
    const { path, subpath } = splitLinktext(src);
    const targetForType = path || sourcePath;

    if (isImagePath(targetForType)) {
      const file = this.app.metadataCache.getFirstLinkpathDest(path, sourcePath);
      if (!file) return this.markUnresolved(node, src);
      const url = await this.app.vault.getResourceUrl(file).catch(() => '');
      const img = document.createElement('img');
      if (url) img.src = url;
      img.alt = file.basename;
      applySize(img, size);
      node.replaceChildren(img);
      node.classList.add('is-loaded');
      return;
    }

    const file = this.app.metadataCache.getFirstLinkpathDest(path, sourcePath);
    if (!file) return this.markUnresolved(node, src);

    if (isAudioPath(file.path) || isVideoPath(file.path)) {
      const url = await this.app.vault.getResourceUrl(file).catch(() => '');
      const media = document.createElement(isAudioPath(file.path) ? 'audio' : 'video');
      media.setAttribute('controls', '');
      if (url) media.setAttribute('src', url);
      node.replaceChildren(media);
      node.classList.add('is-loaded');
      return;
    }
    if (isPdfPath(file.path)) {
      const url = await this.app.vault.getResourceUrl(file).catch(() => '');
      const frame = document.createElement('iframe');
      frame.className = 'pdf-embed';
      if (url) frame.setAttribute('src', url);
      node.replaceChildren(frame);
      return;
    }

    // Note transclusion (markdown / canvas fall back to markdown text).
    if (file.extension !== 'md') {
      this.markUnresolved(node, src, `Cannot embed .${file.extension}`);
      return;
    }
    const key = file.path.toLowerCase();
    if (ctx.depth >= EMBED_DEPTH_CAP || ctx.stack.has(key)) {
      node.classList.add('is-loaded', 'mod-empty');
      node.textContent = ctx.stack.has(key) ? 'Embed cycle detected.' : 'Embed depth limit reached.';
      return;
    }
    const content = await this.extractSubContent(file, subpath).catch(() => '');
    const wrap = document.createElement('div');
    wrap.className = 'markdown-embed';
    const titleEl = document.createElement('div');
    titleEl.className = 'markdown-embed-title';
    titleEl.textContent = subpath ? `${file.basename} ${subpath}` : file.basename;
    const body = document.createElement('div');
    body.className = 'markdown-embed-content';
    wrap.append(titleEl, body);
    node.replaceChildren(wrap);
    node.classList.add('is-loaded');
    await this.renderInto(content, body, file.path, {
      depth: ctx.depth + 1,
      stack: new Set([...ctx.stack, key]),
    });
  }

  private markUnresolved(node: HTMLElement, src: string, msg?: string): void {
    node.classList.add('is-unresolved');
    node.textContent = msg ?? `"${src}" is not created yet`;
  }

  /** Extract the whole body (minus frontmatter), a heading section, or a block. */
  private async extractSubContent(file: TFile, subpath: string): Promise<string> {
    const raw = await this.app.vault.cachedRead(file);
    const cache = this.app.metadataCache.getFileCache(file);
    const bodyStart = cache?.frontmatterPosition ? cache.frontmatterPosition.end.offset + 1 : 0;
    const full = raw.slice(bodyStart);
    if (!subpath) return full;

    const lines = raw.split('\n');
    if (subpath.startsWith('#^')) {
      const id = subpath.slice(2);
      const block = cache?.blocks?.[id];
      if (block) {
        const from = block.position.start.line;
        const to = block.position.end.line;
        return lines.slice(from, to + 1).join('\n').replace(/\s*\^[A-Za-z0-9-]+\s*$/, '');
      }
      return full;
    }
    // Heading section: from the matching heading to the next heading of <= level.
    const headTitle = subpath.replace(/^#/, '').split('#').pop() ?? '';
    const headings = cache?.headings ?? [];
    const foldEq = (a: string, b: string): boolean => a.trim().toLowerCase() === b.trim().toLowerCase();
    const startIdx = headings.findIndex((h) => foldEq(h.heading, headTitle));
    if (startIdx === -1) return full;
    const start = headings[startIdx]!;
    let endLine = lines.length;
    for (let j = startIdx + 1; j < headings.length; j++) {
      if (headings[j]!.level <= start.level) {
        endLine = headings[j]!.position.start.line;
        break;
      }
    }
    return lines.slice(start.position.start.line, endLine).join('\n');
  }

  /* ----- interactions: link/tag click, checkbox write-through ------------ */

  private attachInteractions(el: HTMLElement, sourcePath: VaultPath): void {
    // Avoid double-binding when a consumer re-renders into the same element.
    const marker = el as HTMLElement & { __fableBound?: boolean };
    if (marker.__fableBound) return;
    marker.__fableBound = true;

    el.addEventListener('click', (ev) => {
      const target = ev.target as HTMLElement;
      const link = target.closest('a.internal-link') as HTMLElement | null;
      if (link) {
        ev.preventDefault();
        const href = link.getAttribute('data-href') ?? '';
        void this.app.workspace.openLinkText(href, sourcePath, renderModifiersFromEvent(ev));
        return;
      }
      const tag = target.closest('a.tag') as HTMLElement | null;
      if (tag) {
        ev.preventDefault();
        const t = tag.getAttribute('data-tag') ?? '';
        void this.app.commands.execute('global-search:open-with-query').then((ok) => {
          if (!ok) this.app.workspace.revealSidebarView('search');
          void t;
        });
        return;
      }
      // Fold/unfold a foldable callout by clicking its title.
      const calloutTitle = target.closest('.callout[data-callout-fold] > .callout-title') as HTMLElement | null;
      if (calloutTitle) {
        calloutTitle.parentElement?.classList.toggle('is-collapsed');
        return;
      }
    });

    el.addEventListener('change', (ev) => {
      const box = ev.target as HTMLInputElement;
      if (!box.classList.contains('task-list-item-checkbox')) return;
      const line = Number(box.getAttribute('data-line') ?? '-1');
      if (line < 0) return;
      void this.toggleTaskLine(sourcePath, line, box.checked);
    });
  }

  private async toggleTaskLine(sourcePath: VaultPath, line: number, checked: boolean): Promise<void> {
    const file = this.app.vault.getFileByPath(sourcePath);
    if (!file) return;
    await this.app.vault.process(file, (data) => toggleTaskInText(data, line, checked));
  }
}

/**
 * A task list item, allowing leading indentation and blockquote/callout `>`
 * markers so a checkbox rendered inside a `> [!note]` callout or a `>` quote
 * writes back to its own line. Group 1 is the whole prefix through `[`.
 */
const TASK_LINE_RE = /^(\s*(?:>[ \t]*)*(?:[-*+]|\d+[.)])[ \t]+)\[(.)\]/;

/**
 * Flip the checkbox on `line` (a 0-based full-file line) between `[ ]`/`[x]`,
 * preserving custom marker prefixes and blockquote indentation. Returns the text
 * unchanged when the line is out of range or is not a task — so a click on a
 * mis-mapped line can never corrupt an unrelated line. Exported for the reading
 * write-back path and its regression tests (QC-3 / QF-3).
 */
export function toggleTaskInText(text: string, line: number, checked: boolean): string {
  if (line < 0) return text;
  const lines = text.split('\n');
  const current = lines[line];
  if (current === undefined) return text;
  const next = current.replace(TASK_LINE_RE, (_m, pfx: string) => `${pfx}[${checked ? 'x' : ' '}]`);
  if (next === current) return text;
  lines[line] = next;
  return lines.join('\n');
}

function applySize(img: HTMLImageElement, size: string): void {
  const m = /^(\d+)(?:x(\d+))?$/.exec(size.trim());
  if (!m) return;
  img.width = Number(m[1]);
  if (m[2]) img.height = Number(m[2]);
}

function escapeAttr(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

/**
 * Remove a leading YAML frontmatter block (`---` … `---`) from markdown. A UTF-8
 * BOM is an encoding artifact, not content (digest-core §1.1), so it is stripped
 * first — otherwise a BOM-prefixed note's frontmatter would render as a stray
 * `---` thematic break + visible YAML (QC-5).
 */
export function stripFrontmatter(markdown: string): string {
  const text = markdown.charCodeAt(0) === 0xfeff ? markdown.slice(1) : markdown;
  if (!text.startsWith('---')) return text;
  const m = /^---\r?\n[\s\S]*?\r?\n---[ \t]*(?:\r?\n|$)/.exec(text);
  return m ? text.slice(m[0].length) : text;
}

/**
 * Number of leading lines `stripFrontmatter` removes — i.e. the full-file line
 * index of the rendered body's line 0. Used as the reading renderer's task
 * `data-line` offset so a checkbox maps to its exact on-disk source line.
 */
export function frontmatterLineCount(markdown: string): number {
  const body = stripFrontmatter(markdown);
  if (body === markdown) return 0;
  const removedLen = markdown.length - body.length;
  let n = 0;
  for (let i = 0; i < removedLen; i++) if (markdown.charCodeAt(i) === 10 /* \n */) n++;
  return n;
}

export { splitInner };
