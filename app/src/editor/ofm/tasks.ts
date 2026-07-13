/**
 * Task-checkbox state — OWNER: W3b editor. Shared by Live Preview + Reading.
 *
 * digest-core §2.1: `[x]`/`[X]` = done; `[ ]` = incomplete; ANY other single
 * char is a theme-styled custom state (`/` in-progress, `>` forwarded, `-`
 * cancelled, `?` question, ...). The bracket holds EXACTLY one char.
 *
 * DOM contract (MODULES §W3b): `<input class="task-list-item-checkbox"
 * data-task=" |x|/..." >` — data-task carries the raw char (space for open).
 */

export interface TaskState {
  /** Raw char inside the brackets (' ' for an open task). */
  char: string;
  /** True only for x / X. */
  checked: boolean;
  /** True for any non-space, non-x char (theme-styled). */
  custom: boolean;
}

export function taskState(rawChar: string): TaskState {
  const char = rawChar.length > 0 ? rawChar : ' ';
  const checked = char === 'x' || char === 'X';
  const custom = !checked && char !== ' ';
  return { char, checked, custom };
}

/**
 * Build the checkbox `<input>` HTML for the Reading renderer. `dataLine` lets
 * the click handler map back to the source line for write-through.
 */
export function checkboxHtml(rawChar: string, dataLine: number): string {
  const st = taskState(rawChar);
  const checkedAttr = st.checked ? ' checked' : '';
  const dataTask = st.char === ' ' ? '' : ` data-task="${escapeAttr(st.char)}"`;
  return (
    `<input class="task-list-item-checkbox" type="checkbox"${dataTask}` +
    ` data-line="${dataLine}"${checkedAttr}>`
  );
}

function escapeAttr(v: string): string {
  return v.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
}
