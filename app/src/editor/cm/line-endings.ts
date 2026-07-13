/**
 * Line-ending preservation for the CM6 editor — OWNER: W3b editor.
 *
 * CodeMirror 6's Text always stores and returns lines joined with '\n', so a
 * note written with CRLF would have EVERY line ending rewritten to LF on the
 * first debounced save — whole-file churn for diff/sync tools from a single
 * keystroke (QC-9). We remember a consistently-CRLF file's ending and convert
 * the buffer's LF output back to CRLF at save time, keeping untouched lines
 * byte-faithful.
 */

/**
 * The file's dominant line ending. Returns '\r\n' ONLY when every LF is part of
 * a CRLF pair (a consistently-CRLF file); mixed or LF files return '\n' so no
 * conversion is applied.
 */
export function detectLineEnding(text: string): '\n' | '\r\n' {
  const crlf = (text.match(/\r\n/g) ?? []).length;
  if (crlf === 0) return '\n';
  const lf = (text.match(/\n/g) ?? []).length;
  return crlf === lf ? '\r\n' : '\n';
}

/**
 * Reapply a file's line ending to the editor buffer's (LF-only) text before
 * writing it back. A no-op for LF files; for CRLF it rewrites the bare `\n`
 * CodeMirror produced back to `\r\n`.
 */
export function applyLineEnding(text: string, eol: '\n' | '\r\n'): string {
  return eol === '\r\n' ? text.replace(/\n/g, '\r\n') : text;
}
