/**
 * Shared modal primitives — OWNER: W5f commands.
 * A generic fuzzy "suggest" modal (prompt input + keyboard-navigable list) plus
 * the match-highlight + hotkey-chip renderers. Reused by the command palette and
 * quick switcher so ranking is the only thing that differs between them.
 *
 * StrictMode-safe: the only side effects are a balanced keyboard-scope push/pop
 * and an autofocus, both in cleanup-returning effects.
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent as ReactKeyboardEvent, MouseEvent as ReactMouseEvent, ReactNode } from 'react';
import type { Hotkey } from '@/core/types';
import { hotkeyToTokens } from './hotkeys';
import { popKeyboardScope, pushKeyboardScope } from './keymap';

/** Modifier state captured from an Enter / click, mapped to open destinations. */
export interface ChooseContext {
  query: string;
  /** Ctrl/Cmd (no Alt): open in a new tab. */
  newTab: boolean;
  /** Ctrl/Cmd + Alt: open in a split. */
  split: boolean;
  /** Shift: force-create. */
  forceCreate: boolean;
}

function chooseContext(e: { ctrlKey: boolean; metaKey: boolean; altKey: boolean; shiftKey: boolean }, query: string): ChooseContext {
  const mod = e.ctrlKey || e.metaKey;
  return { query, newTab: mod && !e.altKey, split: mod && e.altKey, forceCreate: e.shiftKey };
}

export interface SuggestModalProps<T> {
  placeholder: string;
  close: () => void;
  /** Ranked rows for the current query (recompute on each keystroke). */
  compute: (query: string) => T[];
  /** False for non-selectable rows (e.g. section headers). Default: all true. */
  isSelectable?: (item: T) => boolean;
  renderRow: (item: T, query: string, selected: boolean) => ReactNode;
  rowKey: (item: T, index: number) => string;
  onChoose: (item: T | undefined, ctx: ChooseContext) => void;
  /** Fire onChoose(undefined) on Enter when nothing is selectable (create flows). */
  chooseOnEmpty?: boolean;
  emptyText?: string;
  /** aria-label / test hook on the input. */
  inputLabel?: string;
}

function firstSelectable<T>(items: T[], ok: (i: T) => boolean): number {
  for (let i = 0; i < items.length; i++) if (ok(items[i]!)) return i;
  return -1;
}

function step<T>(items: T[], from: number, dir: 1 | -1, ok: (i: T) => boolean): number {
  const n = items.length;
  if (n === 0) return -1;
  for (let k = 1; k <= n; k++) {
    const idx = (((from + dir * k) % n) + n) % n;
    if (ok(items[idx]!)) return idx;
  }
  return from;
}

export function SuggestModal<T>(props: SuggestModalProps<T>): ReactNode {
  const { compute } = props;
  const selectable = props.isSelectable ?? (() => true);
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const rowRefs = useRef<Array<HTMLDivElement | null>>([]);

  const items = useMemo(() => compute(query), [compute, query]);

  // Suppress the global keymap while this modal owns the keyboard.
  useEffect(() => {
    pushKeyboardScope();
    return () => popKeyboardScope();
  }, []);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  // Keep the selection on a selectable row as the list changes.
  useEffect(() => {
    setSelected((cur) => (items[cur] && selectable(items[cur]!) ? cur : firstSelectable(items, selectable)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items]);

  useLayoutEffect(() => {
    rowRefs.current[selected]?.scrollIntoView({ block: 'nearest' });
  }, [selected]);

  const choose = (index: number, ctx: ChooseContext): void => {
    const item = index >= 0 && items[index] && selectable(items[index]!) ? items[index] : undefined;
    if (item || props.chooseOnEmpty) props.onChoose(item, ctx);
  };

  const onKeyDown = (e: ReactKeyboardEvent): void => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelected((cur) => step(items, cur, 1, selectable));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelected((cur) => step(items, cur, -1, selectable));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      choose(selected, chooseContext(e, query));
    } else if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation(); // close only THIS modal — don't leak Esc to a modal beneath (QF-5)
      props.close();
    }
  };

  const onRowClick = (index: number, e: ReactMouseEvent): void => {
    if (!items[index] || !selectable(items[index]!)) return;
    choose(index, chooseContext(e, query));
  };

  rowRefs.current = [];
  return (
    <div className="fable-prompt" onKeyDown={onKeyDown}>
      <div className="fable-prompt-input-wrap">
        <input
          ref={inputRef}
          className="fable-prompt-input"
          type="text"
          spellCheck={false}
          autoComplete="off"
          placeholder={props.placeholder}
          aria-label={props.inputLabel ?? props.placeholder}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>
      <div className="fable-suggest-list" role="listbox">
        {items.length === 0 && props.emptyText ? (
          <div className="fable-suggest-empty">{props.emptyText}</div>
        ) : null}
        {items.map((item, i) => {
          const canSelect = selectable(item);
          const isSel = i === selected && canSelect;
          return (
            <div
              key={props.rowKey(item, i)}
              ref={(el) => {
                rowRefs.current[i] = el;
              }}
              role={canSelect ? 'option' : undefined}
              aria-selected={isSel}
              className={
                'fable-suggest-item' + (isSel ? ' is-selected' : '') + (canSelect ? '' : ' is-header')
              }
              onMouseMove={canSelect ? () => setSelected(i) : undefined}
              onClick={(e) => onRowClick(i, e)}
            >
              {props.renderRow(item, query, isSel)}
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------------------
 * Renderers shared by rows
 * ------------------------------------------------------------------------- */

/** Render `text` with fuzzy-matched ranges wrapped for highlighting. */
export function HighlightedText({
  text,
  ranges,
}: {
  text: string;
  ranges?: Array<[number, number]>;
}): ReactNode {
  if (!ranges || ranges.length === 0) return <>{text}</>;
  const parts: ReactNode[] = [];
  let last = 0;
  ranges.forEach(([s, e], i) => {
    if (s > last) parts.push(<span key={`t${i}`}>{text.slice(last, s)}</span>);
    parts.push(
      <span className="fable-suggest-hl" key={`h${i}`}>
        {text.slice(s, e)}
      </span>,
    );
    last = e;
  });
  if (last < text.length) parts.push(<span key="tail">{text.slice(last)}</span>);
  return <>{parts}</>;
}

/** A hotkey rendered as small key chips. */
export function HotkeyChips({ hotkey }: { hotkey: Hotkey }): ReactNode {
  return (
    <span className="fable-suggest-hotkey">
      {hotkeyToTokens(hotkey).map((tok, i) => (
        <kbd key={i} className="fable-kbd">
          {tok}
        </kbd>
      ))}
    </span>
  );
}
