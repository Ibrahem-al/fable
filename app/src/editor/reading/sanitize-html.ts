/**
 * Allowlist HTML sanitizer — OWNER: W9 closer (P1-3).
 *
 * Enables the reading renderer's `html: true` pass SAFELY. markdown-it emits the
 * note's raw HTML into a string; we parse it in an INERT DOMParser document
 * (scripts never run and images never load there), strip everything not on a
 * strict allowlist, and only then adopt the surviving nodes into the live view.
 * So a note's `<script>` / `<img onerror>` can never execute (proven by the
 * sanitize-html tests), while ordinary formatting tags are honored (spec §3.15).
 *
 * The app's OWN trusted markup (callout/link/tag/embed/task structures produced
 * by md-plugins, and the embed <img>/<iframe> added post-render by renderer.ts)
 * is unaffected: those either use safe class / data-attribute / href patterns the
 * allowlist permits, or are inserted AFTER this pass runs. No new deps (DOM only).
 */

/** Formatting/structure tags kept (attributes still sanitized, subtree recursed). */
const ALLOWED = new Set([
  'a', 'abbr', 'address', 'b', 'bdi', 'bdo', 'blockquote', 'br', 'caption', 'cite',
  'code', 'col', 'colgroup', 'dd', 'del', 'details', 'dfn', 'div', 'dl', 'dt', 'em',
  'figcaption', 'figure', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'hr', 'i', 'img', 'ins',
  'kbd', 'li', 'mark', 'ol', 'p', 'pre', 'q', 'rp', 'rt', 'ruby', 's', 'samp',
  'section', 'small', 'span', 'strong', 'sub', 'summary', 'sup', 'table', 'tbody',
  'td', 'tfoot', 'th', 'thead', 'time', 'tr', 'u', 'ul', 'var', 'wbr',
]);

/** Tags removed WITH their content — never merely unwrapped. */
const DANGEROUS = new Set([
  'script', 'style', 'iframe', 'object', 'embed', 'form', 'textarea', 'select',
  'option', 'optgroup', 'button', 'fieldset', 'label', 'link', 'meta', 'base',
  'title', 'head', 'html', 'body', 'noscript', 'template', 'slot', 'svg', 'math',
  'canvas', 'applet', 'frame', 'frameset', 'audio', 'video', 'source', 'track',
  'param', 'map', 'area', 'marquee', 'portal', 'dialog',
]);

/** Attribute names allowed on any element (values still validated below). */
const GLOBAL_ATTRS = new Set([
  'class', 'id', 'title', 'lang', 'dir', 'role', 'align', 'valign', 'colspan',
  'rowspan', 'width', 'height', 'alt', 'href', 'src', 'name', 'start', 'reversed',
  'type', 'checked', 'disabled', 'open', 'cite', 'datetime', 'span', 'color',
  'headers', 'scope', 'abbr', 'target', 'rel', 'download',
]);

/** Sanitize an HTML string; returns safe HTML text (used by tests + callers). */
export function sanitizeHtml(html: string): string {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  sanitizeChildren(doc.body);
  return doc.body.innerHTML;
}

/**
 * Sanitize a rendered HTML string and return a DocumentFragment of safe nodes,
 * ready to adopt into a live element. Parsing happens in an inert document, so
 * no `onerror`/`onload`/script side effect can fire before stripping.
 */
export function sanitizeToFragment(html: string): DocumentFragment {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  sanitizeChildren(doc.body);
  const frag = document.createDocumentFragment();
  frag.append(...Array.from(doc.body.childNodes));
  return frag;
}

/** Recursively sanitize a parent's children in place (depth-first). */
function sanitizeChildren(parent: Element): void {
  for (const child of Array.from(parent.childNodes)) {
    if (child.nodeType === 8 /* comment */) {
      child.remove();
      continue;
    }
    if (child.nodeType !== 1 /* element */) continue; // text/other kept
    const el = child as Element;
    const tag = el.tagName.toLowerCase();

    // Clean the subtree first so an unwrap exposes already-safe nodes.
    sanitizeChildren(el);

    if (DANGEROUS.has(tag)) {
      el.remove();
      continue;
    }
    if (tag === 'input') {
      // Only inert checkboxes survive (the app's task checkboxes); user inputs go.
      if ((el.getAttribute('type') ?? '').toLowerCase() !== 'checkbox') el.remove();
      else sanitizeAttributes(el, tag);
      continue;
    }
    if (!ALLOWED.has(tag)) {
      // Unknown/disallowed but non-dangerous: unwrap, keeping sanitized children.
      const frag = document.createDocumentFragment();
      frag.append(...Array.from(el.childNodes));
      el.replaceWith(frag);
      continue;
    }
    sanitizeAttributes(el, tag);
  }
}

function sanitizeAttributes(el: Element, tag: string): void {
  for (const attr of Array.from(el.attributes)) {
    const name = attr.name.toLowerCase();
    const value = attr.value;
    // Event handlers, XML namespaces, and anything unknown are dropped.
    if (name.startsWith('on') || name === 'xmlns' || name.includes(':')) {
      el.removeAttribute(attr.name);
      continue;
    }
    if (name === 'style') {
      const safe = sanitizeStyle(value);
      if (safe) el.setAttribute('style', safe);
      else el.removeAttribute(attr.name);
      continue;
    }
    const ok = name.startsWith('data-') || name.startsWith('aria-') || GLOBAL_ATTRS.has(name);
    if (!ok) {
      el.removeAttribute(attr.name);
      continue;
    }
    if ((name === 'href' || name === 'src') && !isSafeUrl(value, tag)) {
      el.removeAttribute(attr.name);
    }
  }
}

/** True for relative/fragment URLs and http(s)/mailto/tel; data: only raster img. */
export function isSafeUrl(url: string, tag: string): boolean {
  const v = url.trim();
  if (v === '') return false;
  if (/^[#/?]/.test(v)) return true; // fragment / absolute-path / query
  const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(v);
  if (!scheme) return true; // relative path (e.g. an attachment) — inert
  const s = (scheme[1] ?? '').toLowerCase();
  if (s === 'http' || s === 'https' || s === 'mailto' || s === 'tel') return true;
  if (s === 'data') {
    // raster images only — never data:image/svg+xml (SVG can carry script).
    return tag === 'img' && /^data:image\/(png|jpe?g|gif|webp|avif|bmp);/i.test(v);
  }
  return false; // javascript:, vbscript:, file:, data:text/html, …
}

/** Drop declarations that can load/exec (url(), expression(), @import, behavior). */
export function sanitizeStyle(style: string): string {
  return style
    .split(';')
    .map((d) => d.trim())
    .filter(
      (d) =>
        d.length > 0 &&
        !/(url\s*\(|expression\s*\(|javascript:|vbscript:|@import|behaviou?r\s*:|-moz-binding|<)/i.test(d),
    )
    .join('; ');
}
