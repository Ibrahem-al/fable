# W3b — Editor (Live Preview / Reading / Modes / Autocomplete)

**Status:** COMPLETE. Zero tsc errors in owned files; 48 editor unit tests green (168/168 full
suite); `vite build` succeeds; **browser-verified** the crown jewel (reveal-on-cursor, block
widgets, embeds, mode toggle, Reading pipeline) with 0 console errors across repeated editor mounts.

## Architecture delivered

Two-surface OFM with a **single shared parsing truth** in `editor/ofm/*` (callout, tasks, links,
icons) so Live Preview and Reading cannot diverge (architect risk #2):

- **Live Preview** = CM6 decorations over `visibleRanges`, split per CM6 rules:
  - **StateField** `blockField` → block widgets (callout / table / math-block / embed / frontmatter).
  - **ViewPlugin** `inlinePlugin` → line decorations (heading/task/code/quote) + inline marks + inline
    widgets (checkbox / image-embed / inline-math), viewport-limited.
  - Reveal logic is pure + node-tested (`cm/lp-reveal.ts`): `scanBlocks`, `rangeActive`,
    `widgetBlockLines`. Reveal unit = line (inline) / block (widgets). `atomicRanges` from both.
  - OFM lezer grammar (`cm/ofm-language.ts`): Highlight, Wikilink, Embed, Tag, `HmComment`,
    InlineMath — feeds Source-mode highlighting AND the LP tree-walk.
- **Reading view** = markdown-it + OFM plugins (`reading/md-plugins.ts`) → HTML string, then async DOM
  post-processing (embeds w/ depth cap 5 + cycle guard, lazy KaTeX, live `query` blocks, code copy,
  link/tag/checkbox/callout-fold interactions). Registered as `app.renderer`.

## Per-construct status (LP = Live Preview, RV = Reading view)

| Construct | LP | RV | Notes |
|---|---|---|---|
| Headings (hide `#`, size line) | ✅ | ✅ | ATX; setext not hidden (rare) |
| Bold / italic / strike / ==highlight== / `code` | ✅ | ✅ | delimiters hidden inactive, styled always |
| Wikilinks + alias display + subpath | ✅ | ✅ | `internal-link` + `data-href`, `.is-unresolved` |
| Markdown links (internal + external) | ✅ | ✅ | external gets `target=_blank rel=noopener nofollow` |
| Tags (clickable) `#a/b`, `#1984` excluded | ✅ | ✅ | `a.tag data-tag`; click → search command |
| Task checkboxes (toggle writes through) | ✅ | ✅ | custom states via `data-task`; write-through verified |
| Blockquotes / Callouts (icon/title/fold/nest) | ✅ | ✅ | `data-callout` + `data-callout-fold`; foldable click |
| Tables | ✅ | ✅ | LP renders widget; click-to-edit reveals raw |
| Horizontal rule | ✅ | ✅ | LP line class |
| Inline math `$x$` / block `$$` | ✅ | ✅ | lazy KaTeX chunk (browser-verified rendering) |
| Fenced code (lang flair, copy btn) | ✅ | ✅ | body editable in LP; copy button in RV |
| Image embeds `![[img|w x h]]` | ✅ | ✅ | sized via pipe / alt token |
| Note transclusion `![[Note#Head]]` `#^id` | ✅ | ✅ | section/block extraction; depth cap + cycle guard |
| `%%comments%%` | ✅ faint | ✅ hidden | LP shows faint, RV strips (spec) |
| Footnotes (ref + inline `^[]`) | RV | ✅ | inline footnotes render RV-only per spec |
| Block ids `^id` | stripped | stripped | anchors removed from display |
| Frontmatter → Properties panel | ✅ widget | ✅ panel | both agree; `propertiesInDocument: hidden` honored |
| Embedded ` ```query ` blocks | ✅ | ✅ | calls W5a `renderQueryBlock` (lazy import, graceful) |

**Modes:** three presentations (Reading / Live Preview / Source) with per-tab state
`{file,mode,source}`; `Ctrl/Cmd+E` (`markdown:toggle-preview`) and `markdown:toggle-source`; LP↔Source
via a mode Compartment (no remount); reactive settings via a settings Compartment; external-edit
intake dispatches into the buffer when unfocused.

**Autocomplete:** `[[` files+aliases (alias→`[[Note|alias]]`), `[[#`/`[[Note#` headings, `[[Note#^`
blocks, `[[##`/`[[^^` vault-wide, `#` tags, `/` commands. Uses `core/fuzzy.ts` + `fileToLinktext`.

**Editor affordances:** list continuation + smart backspace (`markdownKeymap`), markdown auto-pair
(wrap selection), close-brackets, fold gutter + `foldAll/unfoldAll`, indent/tab, paste pipeline
(URL-over-selection, image→attachment via `adapter.writeBinary`). Commands registered:
`markdown:toggle-preview` (Mod+E), `markdown:toggle-source`, `editor:toggle-bold` (Mod+B),
`:toggle-italic` (Mod+I), `:toggle-highlight`, `:toggle-strikethrough`, `:toggle-code`,
`:insert-wikilink` (Mod+K), `:toggle-checkbox` (Mod+L), `:fold-all`, `:unfold-all`, `:focus`.
`app.getActiveEditor()` wired to the focused view's handle.

## Coordinator's blocking bug — FIXED (independently found + fixed before the report arrived)

W3c flagged block decorations provided via ViewPlugin ("Block decorations may not be specified via
plugins"), which threw async errors and blanked the page. I hit the same crash in my own browser
smoke and had already restructured: **all block widgets now come from a `StateField`**
(`blockField`), inline/line decorations stay in the ViewPlugin. Re-verified: navigating between notes
and toggling modes (StrictMode double-mount active) produces **0 console errors** and stable mounts.

## Integrator requests

1. **None blocking.** `editor.css` is imported from `editor/index.ts` (loads at boot) — no shared-file
   edit needed.
2. **KaTeX CSS** ships inside the lazy `katex` chunk via `import('katex/dist/katex.min.css')` in
   `reading/math.ts` (self-contained; no tokens.css/base.css change).
3. If a keymap manager (W5f) lands, editor command default hotkeys are declared on the Command objects
   and should be picked up automatically; nothing further required from me.

## Verification

- `npx tsc --noEmit` → **0 errors** (whole app).
- `npx vitest run` → **168/168 pass** (48 mine: `ofm.test.ts` 18, `reading.test.ts` 22,
  `autocomplete.test.ts` 8 — covering callout/task/media/link helpers, the block scanner + reveal
  intersection, the OFM lezer grammar in node, full Reading HTML DOM contract against a real
  Vault+MetadataCache, and all three autocomplete triggers).
- `npx vite build --outDir .tmp-dist-w3b` → **succeeds**; katex split into a **lazy 261 KB chunk**
  (77 KB gz), query block seam a lazy chunk, main bundle **393 KB gz** (within the <500 KB gz budget;
  the 900 KB min-size warning is the pre-existing CM6+markdown-it note, Risk #9).
- **Browser (Playwright, demo vault):** verified reveal-on-cursor (`**` reappear on the active line
  while other lines stay rendered), headings, bold/italic, callouts+icons, foldable callout,
  frontmatter→Properties widget/panel agreement, KaTeX block math, wikilinks (resolved/unresolved/
  alias/subpath/block-ref), **note transclusion** (`![[Callouts Gallery#Quotes]]` renders the section
  incl. its nested callout), and Editing↔Reading toggle via W3c's view header. 0 console errors.

## Needs browser-level QA (jsdom can't exercise CM6 view/widget DOM)

- Checkbox click write-through in **both** LP and RV (logic tested; DOM click path smoke-only).
- Image/audio/video/PDF embed resource loading via `vault.getResourceUrl` (memory adapter returns
  data/blob URLs; real-FS adapters need a pass).
- Paste pipeline (URL-over-selection, image→attachment) — needs a real clipboard.
- Autocomplete popup UX (navigation, alias curved-arrow icon, slash-run) — sources unit-tested, popup
  interaction is browser-only.
- Large-doc perf: `scanBlocks` runs over the whole doc each rebuild (cheap string ops, fine for
  typical notes); consider windowing block scan for very large files if profiling shows it.

## Known limitations / deferred (with rationale)

- On editor mount the cursor sits at offset 0 (inside frontmatter), so the Properties widget shows raw
  until the user clicks out — correct reveal behavior but Obsidian starts the cursor after the
  frontmatter. Minor; can set initial selection later.
- Setext headings and indented code blocks aren't specially decorated in LP (ATX + fenced covered).
- Reading-view code blocks are monospaced but not syntax-highlighted (spec-acceptable "unknown
  language → plain monospace"); LP/Source use CM6 highlighting.
- Frontmatter Properties are read-only (typed editing is P1, W3a `types.json` territory).
- `mermaid` / `.base` blocks: out of scope (P2, not pinned / other owners).
