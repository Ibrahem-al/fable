/**
 * YAML frontmatter — OWNER: W3a vault-core (scaffold: WORKING-MINIMAL).
 *
 * Spec (digest-core §4): the block must start at the very first line with
 * `---` and close with a `---` line. Malformed YAML => the note has no
 * properties. JSON-object frontmatter is accepted (YAML is a JSON superset)
 * and re-serialized as YAML on write.
 *
 * W3a TODO: property type inference + types.json integration; targeted
 * key edits that preserve the user's YAML formatting/comments where possible.
 */
import { parse as parseYaml, stringify as stringifyYaml } from 'yaml';
import type { FrontmatterLinkCache, Pos } from '../types';

export interface FrontmatterExtraction {
  frontmatter: Record<string, unknown> | null;
  /** Position of the whole block including both `---` fences. */
  position: Pos | null;
  /** Char offset where the note body starts (0 when no frontmatter). */
  bodyStart: number;
  /** Line index where the note body starts. */
  bodyStartLine: number;
}

const NONE: FrontmatterExtraction = {
  frontmatter: null,
  position: null,
  bodyStart: 0,
  bodyStartLine: 0,
};

export function extractFrontmatter(text: string): FrontmatterExtraction {
  // A leading UTF-8 BOM is an encoding artifact, not content (digest-core §1.1),
  // so it must not defeat the `---` frontmatter check (QC-5). scanMarkdown already
  // strips it, but keep this robust for any direct caller.
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
  if (!text.startsWith('---')) return NONE;
  const firstLineEnd = text.indexOf('\n');
  if (firstLineEnd === -1) return NONE;
  if (text.slice(0, firstLineEnd).replace(/\r$/, '') !== '---') return NONE;

  const lines = text.split('\n');
  let closeLine = -1;
  for (let i = 1; i < lines.length; i++) {
    const l = (lines[i] ?? '').replace(/\r$/, '');
    if (l === '---' || l === '...') {
      closeLine = i;
      break;
    }
  }
  if (closeLine === -1) return NONE;

  // offsets
  let offset = 0;
  const lineOffsets: number[] = [];
  for (const l of lines) {
    lineOffsets.push(offset);
    offset += l.length + 1;
  }
  const yamlSource = lines.slice(1, closeLine).join('\n');
  let data: unknown = null;
  try {
    data = parseYaml(yamlSource);
  } catch {
    return NONE; // malformed => no properties (spec behavior)
  }
  if (data === null || typeof data !== 'object' || Array.isArray(data)) return NONE;

  const endLineText = lines[closeLine] ?? '';
  const position: Pos = {
    start: { line: 0, col: 0, offset: 0 },
    end: {
      line: closeLine,
      col: endLineText.length,
      offset: (lineOffsets[closeLine] ?? 0) + endLineText.length,
    },
  };
  const bodyStartLine = closeLine + 1;
  return {
    frontmatter: data as Record<string, unknown>,
    position,
    bodyStart: lineOffsets[bodyStartLine] ?? text.length,
    bodyStartLine,
  };
}

export function serializeFrontmatter(data: Record<string, unknown>): string {
  return `---\n${stringifyYaml(data)}---\n`;
}

/* -- reserved keys (tags / aliases, incl. legacy singulars) ----------------- */

function toStringList(value: unknown): string[] {
  if (value == null) return [];
  if (Array.isArray(value)) {
    return value.flatMap((v) => (v == null ? [] : [String(v).trim()])).filter((s) => s.length > 0);
  }
  if (typeof value === 'string') {
    // Obsidian accepts space- and comma-separated scalar forms for tags.
    return value
      .split(/[,\s]+/)
      .map((s) => s.trim())
      .filter((s) => s.length > 0);
  }
  return [String(value)];
}

/** Tags from frontmatter, WITHOUT '#'. Reads `tags` + legacy `tag`. */
export function getFrontmatterTags(fm: Record<string, unknown>): string[] {
  const raw = [...toStringList(fm['tags']), ...toStringList(fm['tag'])];
  return raw.map((t) => (t.startsWith('#') ? t.slice(1) : t)).filter((t) => t.length > 0);
}

/** Aliases from frontmatter. Reads `aliases` + legacy `alias`. NOT split on spaces. */
export function getFrontmatterAliases(fm: Record<string, unknown>): string[] {
  const collect = (value: unknown): string[] => {
    if (value == null) return [];
    if (Array.isArray(value)) return value.map((v) => String(v).trim()).filter(Boolean);
    return [String(value).trim()].filter(Boolean);
  };
  return [...collect(fm['aliases']), ...collect(fm['alias'])];
}

const FM_WIKILINK = /^\s*\[\[([^[\]\n]+?)\]\]\s*$/;

/** Quoted "[[wikilinks]]" in property values — indexed as real links (spec §4.4). */
export function extractFrontmatterLinks(fm: Record<string, unknown>): FrontmatterLinkCache[] {
  const out: FrontmatterLinkCache[] = [];
  const visit = (key: string, value: unknown): void => {
    if (typeof value === 'string') {
      const m = FM_WIKILINK.exec(value);
      if (m && m[1]) {
        const inner = m[1];
        const pipe = inner.indexOf('|');
        const link = (pipe === -1 ? inner : inner.slice(0, pipe)).trim();
        const display = pipe === -1 ? undefined : inner.slice(pipe + 1).trim();
        if (link) {
          const entry: FrontmatterLinkCache = { key, link, original: value.trim() };
          if (display) entry.displayText = display;
          out.push(entry);
        }
      }
      return;
    }
    if (Array.isArray(value)) {
      value.forEach((v, i) => visit(`${key}.${i}`, v));
    }
  };
  for (const [key, value] of Object.entries(fm)) visit(key, value);
  return out;
}
