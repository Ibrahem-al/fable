/**
 * W9 P1-3 — HTML sanitizer, security-critical PURE logic (node env).
 *
 * The DOM tree-walk (script removal, on* stripping, tag allowlist) is verified
 * authoritatively in the real browser (Playwright, .build/qa/w9-closed-p1-3*),
 * since the node vitest env has no DOM and no jsdom dep is permitted. These
 * tests lock the URL-scheme and inline-style predicates the walk relies on —
 * the exact gates that keep `javascript:` / `url()` / SVG-data payloads out.
 */
import { describe, expect, it } from 'vitest';
import { isSafeUrl, sanitizeStyle } from '../reading/sanitize-html';

describe('isSafeUrl', () => {
  it('allows relative paths, fragments, and http(s)/mailto/tel', () => {
    expect(isSafeUrl('note.png', 'img')).toBe(true);
    expect(isSafeUrl('/vault/img.png', 'img')).toBe(true);
    expect(isSafeUrl('#heading', 'a')).toBe(true);
    expect(isSafeUrl('https://example.com', 'a')).toBe(true);
    expect(isSafeUrl('http://example.com', 'a')).toBe(true);
    expect(isSafeUrl('mailto:x@y.com', 'a')).toBe(true);
  });

  it('rejects javascript:, vbscript:, file:, and data:text/html', () => {
    expect(isSafeUrl('javascript:alert(1)', 'a')).toBe(false);
    expect(isSafeUrl('  JAVASCRIPT:alert(1)', 'a')).toBe(false); // trims + case-fold
    expect(isSafeUrl('vbscript:msgbox', 'a')).toBe(false);
    expect(isSafeUrl('file:///etc/passwd', 'a')).toBe(false);
    expect(isSafeUrl('data:text/html,<script>alert(1)</script>', 'img')).toBe(false);
  });

  it('allows only raster data: images, never SVG (script vector)', () => {
    expect(isSafeUrl('data:image/png;base64,AAAA', 'img')).toBe(true);
    expect(isSafeUrl('data:image/gif;base64,AAAA', 'img')).toBe(true);
    expect(isSafeUrl('data:image/svg+xml;base64,AAAA', 'img')).toBe(false);
    expect(isSafeUrl('data:image/png;base64,AAAA', 'a')).toBe(false); // only for <img>
  });

  it('rejects empty', () => {
    expect(isSafeUrl('', 'a')).toBe(false);
    expect(isSafeUrl('   ', 'a')).toBe(false);
  });
});

describe('sanitizeStyle', () => {
  it('keeps benign declarations', () => {
    expect(sanitizeStyle('color: red; font-weight: bold')).toBe('color: red; font-weight: bold');
    expect(sanitizeStyle('text-align:center')).toBe('text-align:center');
  });

  it('drops declarations that can load or execute', () => {
    expect(sanitizeStyle('color: red; background: url(javascript:alert(1))')).toBe('color: red');
    expect(sanitizeStyle('width: expression(alert(1))')).toBe('');
    expect(sanitizeStyle('behavior: url(x.htc); color: blue')).toBe('color: blue');
    expect(sanitizeStyle('background:url(https://x/y.png)')).toBe('');
    expect(sanitizeStyle('@import url(evil.css)')).toBe('');
  });
});
