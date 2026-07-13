/**
 * Per-leaf navigation history tests — OWNER: W3c workspace-shell.
 */
import { describe, expect, it } from 'vitest';
import type { ViewStateOf } from '@/core/types';
import {
  canGoBack,
  canGoForward,
  currentEntry,
  goBack,
  goForward,
  initialHistory,
  pushEntry,
} from '../history';

const view = (file: string): ViewStateOf => ({ type: 'markdown', state: { file } });

describe('leaf history', () => {
  it('starts with a single current entry', () => {
    const h = initialHistory(view('A.md'));
    expect(h.entries.length).toBe(1);
    expect(h.index).toBe(0);
    expect(canGoBack(h)).toBe(false);
    expect(canGoForward(h)).toBe(false);
    expect(currentEntry(h).state.state['file']).toBe('A.md');
  });

  it('pushes and navigates back/forward', () => {
    let h = initialHistory(view('A.md'));
    h = pushEntry(h, view('B.md'));
    expect(h.index).toBe(1);
    expect(canGoBack(h)).toBe(true);
    expect(canGoForward(h)).toBe(false);

    h = goBack(h);
    expect(h.index).toBe(0);
    expect(currentEntry(h).state.state['file']).toBe('A.md');
    expect(canGoForward(h)).toBe(true);

    h = goForward(h);
    expect(currentEntry(h).state.state['file']).toBe('B.md');
  });

  it('truncates the forward stack when navigating after going back', () => {
    let h = initialHistory(view('A.md'));
    h = pushEntry(h, view('B.md')); // A, [B]
    h = goBack(h); // [A], B
    h = pushEntry(h, view('C.md')); // A, [C] — B discarded
    expect(h.entries.map((e) => e.state.state['file'])).toEqual(['A.md', 'C.md']);
    expect(h.index).toBe(1);
    expect(canGoForward(h)).toBe(false);
  });

  it('carries an eState on the pushed entry', () => {
    let h = initialHistory(view('A.md'));
    h = pushEntry(h, view('B.md'), { line: 12 });
    expect(currentEntry(h).eState?.line).toBe(12);
  });

  it('caps history length', () => {
    let h = initialHistory(view('0.md'));
    for (let i = 1; i < 60; i++) h = pushEntry(h, view(`${i}.md`));
    expect(h.entries.length).toBeLessThanOrEqual(50);
    expect(currentEntry(h).state.state['file']).toBe('59.md');
    expect(canGoForward(h)).toBe(false);
  });

  it('does not mutate the input history (immutability)', () => {
    const h = initialHistory(view('A.md'));
    const pushed = pushEntry(h, view('B.md'));
    expect(h.entries.length).toBe(1);
    expect(pushed.entries.length).toBe(2);
  });
});
