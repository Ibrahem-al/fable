/**
 * Link text helpers — OWNER: W3a vault-core (scaffold: WORKING-MINIMAL).
 * Pure functions shared by the metadata cache, editor autocomplete (W3b),
 * and the workspace's openLinkText (W3c).
 */
import { normalizePath } from '../paths';

export interface SplitLinktext {
  /** Path portion ('' when the link targets the current file, e.g. "#Heading"). */
  path: string;
  /** Subpath including '#': "#Heading", "#Head#Sub", "#^blockid", or ''. */
  subpath: string;
}

/** Split "Note#Heading|..." handling: display text must be stripped BEFORE. */
export function splitLinktext(linktext: string): SplitLinktext {
  const hash = linktext.indexOf('#');
  if (hash === -1) return { path: linktext.trim(), subpath: '' };
  return { path: linktext.slice(0, hash).trim(), subpath: linktext.slice(hash).trim() };
}

/**
 * Split a raw wikilink inner text into target + display. In a wikilink the first
 * pipe ALWAYS separates target from display — whether written plain (`|`) or
 * table-escaped (`\|`) — because a literal pipe is forbidden in a target
 * (digest-core §3.1). So `[[Note|Alias]]` and `[[Note\|Alias]]` both split.
 */
export function stripDisplayText(inner: string): { target: string; display?: string } {
  const m = /\\?\|/.exec(inner);
  if (!m) return { target: inner.trim() };
  const target = inner.slice(0, m.index).trim();
  const display = inner.slice(m.index + m[0].length).trim();
  return display ? { target, display } : { target };
}

/** Resolve a relative link path against the source file's folder. */
export function resolveRelativePath(sourceDir: string, rel: string): string {
  const parts = normalizePath(sourceDir).split('/').filter(Boolean);
  for (const seg of rel.replace(/\\/g, '/').split('/')) {
    if (seg === '' || seg === '.') continue;
    if (seg === '..') parts.pop();
    else parts.push(seg);
  }
  return parts.join('/');
}

/** Vault path -> relative path from sourceDir (for newLinkFormat: 'relative'). */
export function makeRelativePath(sourceDir: string, targetPath: string): string {
  const from = normalizePath(sourceDir).split('/').filter(Boolean);
  const to = normalizePath(targetPath).split('/').filter(Boolean);
  let common = 0;
  while (common < from.length && common < to.length && from[common] === to[common]) common++;
  const ups = from.length - common;
  const down = to.slice(common);
  return [...Array<string>(ups).fill('..'), ...down].join('/');
}

/** URL-decode a markdown link destination ("%20" etc). Non-throwing. */
export function decodeLinkDest(dest: string): string {
  try {
    return decodeURIComponent(dest);
  } catch {
    return dest;
  }
}

const SCHEME = /^[a-zA-Z][a-zA-Z0-9+.-]*:/;

/** True for http:, https:, mailto:, obsidian:, file: ... destinations. */
export function isExternalDest(dest: string): boolean {
  return SCHEME.test(dest);
}

/** Percent-encode a markdown-link destination (spaces -> %20), keeping / # ^. */
export function encodeMarkdownDest(dest: string): string {
  return dest.replace(/ /g, '%20');
}

/**
 * Rebuild a link occurrence pointing at a renamed file — preserves the ORIGINAL
 * form (wikilink vs markdown), the embed `!`, the alias/display, the `#subpath`
 * (heading/block), and table-escaped pipes. Used by link auto-update on rename.
 *
 * @param original     the exact source text, e.g. "[[Old|Alias]]", "![[Old#H]]",
 *                     "[Alias](Old%20Name.md)".
 * @param newTarget    new link text WITHOUT subpath (e.g. "Folder/New Name" or
 *                     "New%20Name.md" — caller decides extension via fileToLinktext).
 * @param subpath      "#Heading" / "#^blockid" / "" (kept verbatim).
 * @param displayText  alias/label to preserve (undefined when none).
 */
export function rebuildLink(
  original: string,
  newTarget: string,
  subpath: string,
  displayText: string | undefined,
): string {
  const embed = original.startsWith('!');
  const wiki = original.slice(embed ? 1 : 0).startsWith('[[');
  if (wiki) {
    const escapedPipe = /\\\|/.test(original);
    const sep = escapedPipe ? '\\|' : '|';
    let inner = newTarget + subpath;
    if (displayText) inner += sep + displayText;
    return (embed ? '![[' : '[[') + inner + ']]';
  }
  // markdown link: [label](dest) / ![label](dest)
  const dest = encodeMarkdownDest(newTarget + subpath);
  const label = displayText ?? '';
  return (embed ? '![' : '[') + label + '](' + dest + ')';
}
