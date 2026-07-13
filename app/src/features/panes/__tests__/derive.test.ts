/**
 * W5c pane derivations — pure-function unit tests (node env).
 * Covers the correctness-sensitive transforms called out in the W5c contract:
 * tag-tree derivation, outline derivation, unlinked-mention link generation,
 * and the offset-safe wrap edit.
 */
import { describe, expect, it } from 'vitest';
import type { HeadingCache, Pos, TagInfo } from '@/core/types';
import {
  allTagIds,
  buildOutline,
  buildTagTree,
  makeMentionLink,
  neighborLines,
  snippetForPos,
  wrapMention,
} from '../derive';

const pos = (line: number, offset: number, len: number): Pos => ({
  start: { line, col: offset, offset },
  end: { line, col: offset + len, offset: offset + len },
});

const heading = (text: string, level: number, line: number): HeadingCache => ({
  heading: text,
  level,
  position: pos(line, 0, text.length),
});

describe('buildTagTree', () => {
  it('nests on "/", rolls counts up, and keeps first-seen casing', () => {
    const tags: TagInfo[] = [
      { tag: '#fable/guide', count: 3 },
      { tag: '#fable/meta', count: 1 },
      { tag: '#inbox/to-read', count: 2 },
      { tag: '#Meeting', count: 1 },
    ];
    const tree = buildTagTree(tags, 'frequency');

    const fable = tree.find((n) => n.id === 'fable')!;
    expect(fable.count).toBe(4); // 3 + 1 rolled up
    expect(fable.self).toBe(0); // "#fable" itself never occurs
    expect(fable.display).toBe('#fable');
    expect(fable.children.map((c) => c.name).sort()).toEqual(['guide', 'meta']);
    expect(fable.children.find((c) => c.name === 'guide')!.count).toBe(3);

    const inbox = tree.find((n) => n.id === 'inbox')!;
    expect(inbox.count).toBe(2);
    expect(inbox.children[0]!.id).toBe('inbox/to-read');

    // frequency sort: fable (4) before inbox (2) before Meeting (1)
    expect(tree.map((n) => n.name)).toEqual(['fable', 'inbox', 'Meeting']);
  });

  it('handles a tag that is both a parent and a leaf', () => {
    const tree = buildTagTree([
      { tag: '#inbox', count: 5 },
      { tag: '#inbox/to-read', count: 2 },
    ]);
    const inbox = tree.find((n) => n.id === 'inbox')!;
    expect(inbox.self).toBe(5);
    expect(inbox.count).toBe(7);
    expect(inbox.display).toBe('#inbox');
    expect(inbox.children[0]!.count).toBe(2);
  });

  it('sorts by name in both directions and lists collapsible ids', () => {
    const tags: TagInfo[] = [
      { tag: '#zeta', count: 1 },
      { tag: '#alpha/one', count: 1 },
      { tag: '#alpha/two', count: 1 },
    ];
    expect(buildTagTree(tags, 'name').map((n) => n.name)).toEqual(['alpha', 'zeta']);
    expect(buildTagTree(tags, 'name-rev').map((n) => n.name)).toEqual(['zeta', 'alpha']);
    // only nodes with children are collapsible
    expect(allTagIds(buildTagTree(tags))).toEqual(['alpha']);
  });

  it('folds case for grouping while preserving each tag display', () => {
    const tree = buildTagTree([
      { tag: '#Inbox/Read', count: 1 },
      { tag: '#inbox/read', count: 1 },
    ]);
    // both fold into one path; parent+leaf counts merge
    expect(tree).toHaveLength(1);
    expect(tree[0]!.id).toBe('Inbox'); // first-seen casing wins
    expect(tree[0]!.children[0]!.count).toBe(2);
  });
});

describe('buildOutline', () => {
  it('nests headings by level', () => {
    const tree = buildOutline([
      heading('Title', 1, 0),
      heading('Section A', 2, 5),
      heading('Sub A1', 3, 8),
      heading('Section B', 2, 12),
    ]);
    expect(tree).toHaveLength(1);
    const title = tree[0]!;
    expect(title.children.map((c) => c.heading)).toEqual(['Section A', 'Section B']);
    expect(title.children[0]!.children[0]!.heading).toBe('Sub A1');
    expect(title.children[0]!.children[0]!.line).toBe(8);
  });

  it('handles non-monotonic level jumps (h3 right after h1)', () => {
    const tree = buildOutline([heading('Top', 1, 0), heading('Deep', 3, 2), heading('Next Top', 1, 4)]);
    expect(tree.map((n) => n.heading)).toEqual(['Top', 'Next Top']);
    expect(tree[0]!.children[0]!.heading).toBe('Deep');
  });

  it('supports multiple top-level headings and empty input', () => {
    expect(buildOutline([])).toEqual([]);
    const tree = buildOutline([heading('One', 1, 0), heading('Two', 1, 1)]);
    expect(tree.map((n) => n.heading)).toEqual(['One', 'Two']);
  });
});

describe('makeMentionLink', () => {
  it('emits a plain link when the raw text equals the canonical target', () => {
    expect(makeMentionLink('Live Preview', 'Live Preview')).toBe('[[Live Preview]]');
  });

  it('emits an aliased link (canonical target + raw display) for alias/case differences', () => {
    // active note "Welcome.md" (basename/canonical "Welcome"), alias mention "Home"
    expect(makeMentionLink('Welcome', 'Home')).toBe('[[Welcome|Home]]');
    // the aliased "Welcome to Fable" mention -> canonical target, alias display
    expect(makeMentionLink('Welcome', 'Welcome to Fable')).toBe('[[Welcome|Welcome to Fable]]');
    // casing difference is preserved as display
    expect(makeMentionLink('Welcome', 'welcome')).toBe('[[Welcome|welcome]]');
  });
});

describe('wrapMention', () => {
  it('wraps the exact occurrence at the given offsets', () => {
    const text = 'see Live Preview here';
    const out = wrapMention(text, 4, 16, 'Live Preview', '[[Live Preview]]');
    expect(out).toBe('see [[Live Preview]] here');
  });

  it('re-locates the occurrence when offsets are stale', () => {
    const text = 'PREFIX ADDED see Home here';
    // offsets point where "Home" used to be (before PREFIX was prepended)
    const out = wrapMention(text, 4, 8, 'Home', '[[Welcome|Home]]');
    expect(out).toBe('PREFIX ADDED see [[Welcome|Home]] here');
  });

  it('returns null when the expected text is gone (unsafe to edit)', () => {
    expect(wrapMention('nothing to see', 0, 4, 'Home', '[[Welcome|Home]]')).toBeNull();
  });

  it('only wraps a single occurrence', () => {
    const text = 'Home and Home';
    const out = wrapMention(text, 0, 4, 'Home', '[[Home]]');
    expect(out).toBe('[[Home]] and Home');
  });
});

describe('snippetForPos', () => {
  it('splits a line around the match', () => {
    const text = 'alpha\nbefore the MATCH after text\nomega';
    const lineStart = text.indexOf('before');
    const matchOff = text.indexOf('MATCH');
    const p: Pos = {
      start: { line: 1, col: matchOff - lineStart, offset: matchOff },
      end: { line: 1, col: matchOff - lineStart + 5, offset: matchOff + 5 },
    };
    const s = snippetForPos(text, p);
    expect(s.match).toBe('MATCH');
    expect(s.before).toBe('before the ');
    expect(s.after).toBe(' after text');
    expect(s.line).toBe(1);
    expect(s.truncated).toBe(false);
  });

  it('elides very long context and marks it truncated', () => {
    const long = 'x'.repeat(400);
    const text = `${long} TARGET ${long}`;
    const off = text.indexOf('TARGET');
    const p: Pos = {
      start: { line: 0, col: off, offset: off },
      end: { line: 0, col: off + 6, offset: off + 6 },
    };
    const s = snippetForPos(text, p, 80);
    expect(s.match).toBe('TARGET');
    expect(s.truncated).toBe(true);
    expect(s.before.startsWith('…')).toBe(true);
    expect(s.after.endsWith('…')).toBe(true);
  });
});

describe('neighborLines', () => {
  it('returns trimmed lines above and below', () => {
    const text = 'line0\n  line1  \nline2\nline3';
    expect(neighborLines(text, 2, 1)).toEqual({ above: ['line1'], below: ['line3'] });
    expect(neighborLines(text, 0, 1)).toEqual({ above: [], below: ['line1'] });
  });
});
