/**
 * Internal-link resolution for rendering — OWNER: W3b editor.
 * Shared by Live Preview link marks/widgets and the Reading renderer so both
 * produce the same `<a class="internal-link" data-href>` + `.is-unresolved`.
 *
 * Resolution goes through the frozen MetadataCache interface (getFirstLinkpathDest
 * / fileToLinktext); we code against types.ts, never W3a internals.
 */
import type { App } from '@/core/types';
import { splitLinktext } from '@/core/metadata/link-resolution';

export interface RenderedLink {
  /** data-href value — the linktext as written (path + #subpath). */
  href: string;
  /** Visible label. */
  display: string;
  /** True when the target file exists (or it is a same-file subpath link). */
  resolved: boolean;
  /** Resolved destination path, or null when unresolved. */
  destPath: string | null;
}

/** Turn a subpath ("#Head#Sub" / "#^id") into a readable " › " separated tail. */
function humanizeSubpath(subpath: string): string {
  if (!subpath) return '';
  // Block ref: "#^id" — show the id without the caret.
  const body = subpath.replace(/^#/, '');
  return body
    .split('#')
    .map((seg) => seg.replace(/^\^/, ''))
    .filter((s) => s.length > 0)
    .join(' › ');
}

/**
 * Resolve a wikilink / internal markdown link for rendering.
 * @param rawTarget the linktext WITHOUT display (e.g. "Note#Heading", "#Head", "img.png")
 * @param display   explicit alias/label, if any
 */
export function resolveInternalLink(
  app: App,
  rawTarget: string,
  display: string | undefined,
  sourcePath: string,
): RenderedLink {
  const target = rawTarget.trim();
  const { path, subpath } = splitLinktext(target);
  const href = target;

  // Same-file subpath link ([[#Heading]]) is always "resolved" to this note.
  if (path === '') {
    return {
      href,
      display: display ?? humanizeSubpath(subpath) ?? target,
      resolved: true,
      destPath: sourcePath,
    };
  }

  const dest = app.metadataCache.getFirstLinkpathDest(path, sourcePath);
  let label: string;
  if (display && display.length > 0) {
    label = display;
  } else if (subpath) {
    label = `${path} › ${humanizeSubpath(subpath)}`;
  } else {
    label = path;
  }
  return {
    href,
    display: label,
    resolved: dest != null,
    destPath: dest ? dest.path : null,
  };
}

/** Escape text for safe insertion as HTML text content. */
export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** Escape a value for an HTML attribute (double-quoted). */
export function escapeAttr(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
}
