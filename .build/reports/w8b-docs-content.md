# W8b - Documentation content

**Builder:** W8b (docs content) · **Date:** 2026-07-12 · **Status:** DONE, verified in-browser (both themes, zero console errors).

All 13 P0 launch pages plus the full recommended P1 set are written and live in `website/docs/`, every page generated from the `_template.html` chrome contract with correct sidebar active states, a symmetric prev/next chain, breadcrumbs, and per-page "On this page" TOCs. `docs/index.html` is updated: sidebar fully linked, in-progress callout rewritten, "Where to go next" links live, pager next enabled.

## Pages written (22 content pages, ~12,600 words, + updated docs home)

| Page | Words | Priority |
|---|---|---|
| `introduction.html` | 710 | P0 |
| `create-open-vault.html` | 508 | P0 |
| `interface-tour.html` | 568 | P0 |
| `files-folders-attachments.html` | 608 | P0 |
| `editing-reading-modes.html` | 673 | P0 |
| `basic-formatting.html` | 802 | P0 |
| `advanced-syntax.html` | 635 | P1 |
| `internal-links-embeds.html` | 704 | P0 |
| `backlinks-outgoing.html` | 508 | P0 |
| `tags.html` | 487 | P0 |
| `properties.html` | 593 | P0 |
| `search.html` | 693 | P0 |
| `quick-switcher-command-palette.html` | 444 | P0 |
| `panes-tabs-workspaces.html` | 661 | P1 |
| `graph-view.html` | 552 | P1 |
| `canvas.html` | 604 | P1 |
| `daily-notes-templates.html` | 478 | P1 |
| `appearance-themes-css.html` | 543 | P1 |
| `hotkeys.html` | 331 | P1 |
| `core-plugins.html` | 493 | P1 |
| `keyboard-shortcuts.html` | 360 | P1 ref |
| `file-format-reference.html` | 656 | P1 ref |

Content quality: second-person friendly-expert voice; concrete copy-paste examples for every syntax construct (wikilinks incl. aliases/heading/block forms, full callout-type table with aliases, task-status table, frontmatter examples, complete search-operator + property-query tables with example queries, hotkey tables with `<kbd>` keys); consistent digest vocabulary (vault, note, wikilink, Live Preview, Source mode, Reading view, tab group, pane); zero em-dashes.

## Pages left "Soon" (sidebar-chipped, no stubs created)

`bases.html`, `community-plugins.html`, `developer-reference.html`, `services-platforms.html`, `obsidian-uri.html` - all P2/deferred per `docs-content-inventory.md`.

## Scope honesty

Sync, Publish, plugin marketplace, and mobile are never documented as existing. `introduction.html` carries an explicit "Honest about scope" callout; `core-plugins.html` states community plugins do not run in v1 (and that installed ones in a vault are left untouched on disk); `appearance-themes-css.html` states there is no in-app theme browser (manual folder install). Web-app references (docs home) keep W8a's "on the way" framing.

## Accuracy notes (UNVERIFIED items omitted or neutralized)

- Pasted-image filename template, welcome-note filename, `$`-math tokenizer edge, search history, regex flags, quick-switcher 10k threshold, `Ctrl+W` close-tab, macOS tab-jump keys, tag-rename command label, `graph.json` numeric defaults, color-group precedence, `appearance.json`/`types.json` internal key values, audio-recorder output format: **omitted**.
- Block-id length: phrased as "a short unique one" (no length claim). Starter note: "a short starter note" (no filename). Sidebar toggles and Live Preview/Source toggle: documented as commands with **no default key**. Core-plugin defaults: phrased as "the everyday set... capture plugins start off", pointing at Settings for the authoritative list.
- `.obsidian` filenames: `file-format-reference.html` explicitly notes only `workspace.json` is officially documented and the rest are observed conventions read/written tolerantly.
- Daily-notes prev/next foldered-format flakiness (version-sensitive) omitted; commands documented plainly.

## Requests for the site-polish agent

1. **Fold the docs-content CSS supplement into `assets/site.css`.** Each generated page carries an identical `<style>` block (token-based only, both themes fine): `.docs-article .table-wrap/table/thead th/tbody td`, `.table-note`, `kbd`, `.figure/.fig-frame/figcaption`. Moving it into site.css and stripping the inline blocks removes ~1.6 KB/page of duplication. (site.css was not touched per mandate.)
2. **Wire docs search** (`[data-search-placeholder]` + `/` key) - 22 content pages now exist to index.
3. `_template.html`'s instructional HTML comment contains `<slug>.html`, which trips naive link checkers (false positive); consider annotating or excluding it from crawls.
4. Real screenshots to replace the two styled figure placeholders: `interface-tour.html` (window anatomy) and `graph-view.html` (global graph). These are the only two placeholders.
5. Optional: add popular pages (Basic formatting, Search) to the footer Documentation column across the site.

## Verification results

- **Structure (scripted, all 23 pages):** prev/next chain fully symmetric in inventory order; exactly one sidebar self `aria-current` per page (docs home's top-nav Docs link also targets `index.html` by design); every sidebar links all 22 built pages + home; exactly 7 `soon-item`s per page (5 deferred pages + 2 footer platforms); every `<h2 id>` present in its page TOC.
- **Links:** crawl of all 26 website HTML files = 1,264 internal links, 0 broken (excluding the `_template.html` comment false-positive and the 2 brief-mandated download placeholders).
- **Browser (Playwright MCP):** `file://` is blocked by the MCP, so pages were served via `py -m http.server` on `127.0.0.1:8741` (relative paths only; identical from `file://`). Loaded `basic-formatting` (longest), `search` (operators), docs home, `interface-tour`, `keyboard-shortcuts`, `internal-links-embeds`: **0 console errors and 0 warnings on every page**, both themes verified (manual toggle persistence honored), sidebar active states and pager chains spot-checked visually.
- **Screenshots saved:** `.build/website-w8b-docs-basic-formatting-dark.png`, `.build/website-w8b-docs-search-dark-full.png` (full page), `.build/website-w8b-docs-index-light.png`, `.build/website-w8b-docs-interface-tour-light.png`.
- **Em-dashes:** 0 across all docs pages.

## Files touched

- Created: `website/docs/{introduction, create-open-vault, interface-tour, files-folders-attachments, editing-reading-modes, basic-formatting, advanced-syntax, internal-links-embeds, backlinks-outgoing, tags, properties, search, quick-switcher-command-palette, panes-tabs-workspaces, graph-view, canvas, daily-notes-templates, appearance-themes-css, hotkeys, core-plugins, keyboard-shortcuts, file-format-reference}.html`
- Edited: `website/docs/index.html` (sidebar links, callout copy, next-steps links, pager, TOC)
- Untouched per mandate: `app/`, `website/index.html`, `website/downloads.html`, `website/assets/site.css`, `website/docs/_template.html`, other agents' reports.
