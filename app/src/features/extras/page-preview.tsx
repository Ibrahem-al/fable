/**
 * Page preview (hover popover) — OWNER: W5g extras.
 *
 * Implements the Page preview core plugin (digest-ecosystem §1.2 row 8). A
 * single delegated hover handler on the document catches every internal link —
 * `.internal-link[data-href]` is emitted identically by the Reading renderer,
 * Live Preview, and the panes — so one installation covers editor, reading view,
 * backlinks, and search. The target note is rendered through the frozen
 * app.renderer into a viewport-clamped popover; heading/block links excerpt to
 * the fragment.
 *
 * Contracts honoured:
 *  - Mod-hover: links inside the editor (.cm-editor) require Ctrl/Cmd; elsewhere
 *    plain hover previews. A `.obsidian/page-preview.json`
 *    { requireModifierEverywhere } flag can force the modifier everywhere.
 *  - Cycle-safe: links INSIDE a popover never spawn a nested popover.
 *  - Dismiss on mouse-out (with a grace window to move into the popover), Esc,
 *    or scroll.
 *
 * Despite the .tsx name this module is an imperative DOM controller (no JSX) —
 * it renders through app.renderer, not React — but lives with the other extras.
 */
import type { App, TFile } from '@/core/types';
import { splitLinktext } from '@/core/metadata/link-resolution';

const SHOW_DELAY = 280;
const HIDE_GRACE = 220;
const MAX_EXCERPT_LINES = 80;
const LINK_SELECTOR = '.internal-link[data-href]';

/** Module-level handle so re-install (e.g. a vault switch) never stacks listeners. */
let activeDispose: (() => void) | null = null;

export function installPagePreview(app: App): () => void {
  // Tear down any prior installation first (idempotent across vault switches).
  if (activeDispose) {
    activeDispose();
    activeDispose = null;
  }

  let requireModEverywhere = false;
  void app.config
    .load<Record<string, unknown>>('page-preview')
    .then((raw) => {
      if (raw && typeof raw['requireModifierEverywhere'] === 'boolean') {
        requireModEverywhere = raw['requireModifierEverywhere'];
      }
    })
    .catch(() => undefined);

  let hoverLink: HTMLElement | null = null;
  let popover: HTMLElement | null = null;
  let overPopover = false;
  let showTimer: number | undefined;
  let hideTimer: number | undefined;

  const clearShow = (): void => window.clearTimeout(showTimer);
  const clearHide = (): void => window.clearTimeout(hideTimer);

  const hideNow = (): void => {
    clearShow();
    clearHide();
    if (popover) {
      popover.remove();
      popover = null;
    }
    overPopover = false;
  };

  const scheduleHide = (): void => {
    clearHide();
    hideTimer = window.setTimeout(() => {
      if (!overPopover && !hoverLink) hideNow();
    }, HIDE_GRACE);
  };

  const needsModifier = (link: HTMLElement): boolean =>
    requireModEverywhere || !!link.closest('.cm-editor');

  const scheduleShow = (link: HTMLElement): void => {
    clearShow();
    showTimer = window.setTimeout(() => void showPreview(link), SHOW_DELAY);
  };

  const showPreview = async (link: HTMLElement): Promise<void> => {
    const href = link.getAttribute('data-href') ?? '';
    if (!href) return;
    // Already showing this exact link.
    if (popover && popover.dataset['link'] === href) return;
    hideNow();

    const el = document.createElement('div');
    el.className = 'fable-page-preview';
    el.dataset['link'] = href;
    el.addEventListener('mouseenter', () => {
      overPopover = true;
      clearHide();
    });
    el.addEventListener('mouseleave', () => {
      overPopover = false;
      scheduleHide();
    });
    document.body.appendChild(el);
    popover = el;

    const source = app.workspace.getActiveFile() ?? '';
    const { path, subpath } = splitLinktext(href);
    const dest = path ? app.metadataCache.getFirstLinkpathDest(path, source) : app.vault.getFileByPath(source);

    if (!dest) {
      el.classList.add('is-empty');
      el.textContent = `"${path || href}" has not been created yet.`;
    } else {
      const content = document.createElement('div');
      content.className = 'fable-page-preview-content markdown-rendered';
      el.appendChild(content);
      try {
        const md = await extractExcerpt(app, dest, subpath);
        await app.renderer.render(md, content, dest.path);
      } catch (err) {
        el.textContent = 'Preview unavailable.';
        console.error('[fable] page-preview render error', err);
      }
    }
    // The element may have been removed while awaiting (mouse left). Bail if so.
    if (popover !== el || !el.isConnected) return;
    position(el, link);
  };

  const onMouseOver = (e: MouseEvent): void => {
    const target = e.target as HTMLElement | null;
    const link = target?.closest?.(LINK_SELECTOR) as HTMLElement | null;
    if (!link) return;
    if (link.closest('.fable-page-preview')) return; // no nested previews (cycle guard)
    hoverLink = link;
    clearHide();
    if (popover && popover.dataset['link'] === (link.getAttribute('data-href') ?? '')) return;
    if (needsModifier(link) && !(e.ctrlKey || e.metaKey)) return; // wait for Ctrl/Cmd
    scheduleShow(link);
  };

  const onMouseOut = (e: MouseEvent): void => {
    const target = e.target as HTMLElement | null;
    const link = target?.closest?.(LINK_SELECTOR) as HTMLElement | null;
    if (link && link === hoverLink) {
      hoverLink = null;
      clearShow();
      scheduleHide();
    }
  };

  const onKeyDown = (e: KeyboardEvent): void => {
    if (e.key === 'Escape') {
      hideNow();
    } else if ((e.key === 'Control' || e.key === 'Meta') && hoverLink && needsModifier(hoverLink)) {
      scheduleShow(hoverLink);
    }
  };

  const onScroll = (): void => {
    if (popover && !overPopover) hideNow();
  };

  document.addEventListener('mouseover', onMouseOver, true);
  document.addEventListener('mouseout', onMouseOut, true);
  document.addEventListener('keydown', onKeyDown, true);
  window.addEventListener('scroll', onScroll, true);
  window.addEventListener('blur', hideNow);

  const dispose = (): void => {
    document.removeEventListener('mouseover', onMouseOver, true);
    document.removeEventListener('mouseout', onMouseOut, true);
    document.removeEventListener('keydown', onKeyDown, true);
    window.removeEventListener('scroll', onScroll, true);
    window.removeEventListener('blur', hideNow);
    hideNow();
    if (activeDispose === dispose) activeDispose = null;
  };
  activeDispose = dispose;
  return dispose;
}

/** Position `el` near `link`, preferring below, clamped inside the viewport. */
function position(el: HTMLElement, link: HTMLElement): void {
  const rect = link.getBoundingClientRect();
  const pop = el.getBoundingClientRect();
  const margin = 8;
  let top = rect.bottom + margin;
  if (top + pop.height > window.innerHeight - margin) {
    const above = rect.top - pop.height - margin;
    top = above >= margin ? above : Math.max(margin, window.innerHeight - pop.height - margin);
  }
  let left = rect.left;
  left = Math.min(left, window.innerWidth - pop.width - margin);
  left = Math.max(margin, left);
  el.style.left = `${Math.round(left)}px`;
  el.style.top = `${Math.round(top)}px`;
}

/** Whole-body / heading-section / block excerpt of `file` for `subpath`. */
async function extractExcerpt(app: App, file: TFile, subpath: string): Promise<string> {
  const raw = await app.vault.cachedRead(file).catch(() => '');
  const cache = app.metadataCache.getFileCache(file);
  const bodyStart = cache?.frontmatterPosition ? cache.frontmatterPosition.end.offset + 1 : 0;
  const body = raw.slice(bodyStart);

  if (!subpath) return capLines(body, MAX_EXCERPT_LINES);

  const lines = raw.split('\n');
  if (subpath.startsWith('#^')) {
    const id = subpath.slice(2);
    const block = cache?.blocks?.[id];
    if (block) {
      return lines
        .slice(block.position.start.line, block.position.end.line + 1)
        .join('\n')
        .replace(/\s*\^[A-Za-z0-9-]+\s*$/, '');
    }
    return capLines(body, MAX_EXCERPT_LINES);
  }

  const headTitle = subpath.replace(/^#/, '').split('#').pop() ?? '';
  const headings = cache?.headings ?? [];
  const foldEq = (a: string, b: string): boolean => a.trim().toLowerCase() === b.trim().toLowerCase();
  const startIdx = headings.findIndex((h) => foldEq(h.heading, headTitle));
  if (startIdx === -1) return capLines(body, MAX_EXCERPT_LINES);
  const start = headings[startIdx]!;
  let endLine = lines.length;
  for (let j = startIdx + 1; j < headings.length; j++) {
    if (headings[j]!.level <= start.level) {
      endLine = headings[j]!.position.start.line;
      break;
    }
  }
  return capLines(lines.slice(start.position.start.line, endLine).join('\n'), MAX_EXCERPT_LINES);
}

function capLines(text: string, max: number): string {
  const lines = text.split('\n');
  return lines.length <= max ? text : `${lines.slice(0, max).join('\n')}\n\n…`;
}
