# W8a - Website foundation (design system + marketing landing + downloads + docs shell)

**Builder:** W8a · **Date:** 2026-07-12 · **Status:** DONE, verified in-browser (both themes, desktop + mobile, zero console errors).

Pure static HTML/CSS/JS. No build step, no frameworks, no CDNs, zero external requests. Works from `file://` and any static server. All files live under `website/`.

## Files built

| File | What it is |
|---|---|
| `website/assets/site.css` | The design system: token layer mirroring the app, type scale, layout, and every component (nav, buttons, cards, bento, code blocks, app-window mockup, graph, docs shell, footer). ~1,050 lines. |
| `website/assets/site.js` | ~140 lines, dependency-free: theme toggle (localStorage + live system sync), mobile nav, copy-to-clipboard for code blocks, IntersectionObserver scroll reveals, footer year, docs-search placeholder. |
| `website/assets/logo.svg` | The Fable mark: an open book whose page-tops are graph nodes joined by a wikilink edge, violet-indigo gradient. Transparent bg, works on light + dark. |
| `website/assets/favicon.svg` | App-tile version of the mark (gradient rounded square + bold white glyph), tuned to read at 16px. |
| `website/index.html` | Marketing landing (hero + crafted app-window, compatibility strip, features, Obsidian-compat, philosophy, CTA, footer). |
| `website/downloads.html` | Download page: 3 cards (installer / portable / web), system requirements, checksum/verify section. |
| `website/docs/index.html` | Docs home "Get started with Fable" with the full sidebar TOC + working quick-start content. |
| `website/docs/_template.html` | Reusable docs page scaffold for the content agent; demonstrates every content component, with inline how-to comments. |

## Design decisions

- **Kin to the app.** The token palette is copied from `app/src/styles/tokens.css`: accent `hsl(254 82% 68%)` (~`#897af4`), dark canvas `#17171f`, the same interface + monospace font stacks, graph/callout/canvas colors. The site and app read as one product.
- **Theme model.** Dark-first default (brand). `prefers-color-scheme: light` auto-applies the light palette when the visitor hasn't chosen. A manual `data-theme` on `<html>` always wins and persists to `localStorage['fable-theme']`. A tiny inline `<head>` bootstrap sets the theme before first paint (no flash) and adds a `js` class. **No-JS safe:** reveal animations only hide content when `html.js` is present, so without JS everything renders. Reduced-motion collapses all motion.
- **Typography = restraint + a brand device.** No web fonts (would contradict the "instant, tiny" story and the zero-request rule). Instead: the system interface stack for prose, and **monospace as the identity signal** (kickers, stat numbers, code, chips, UI chrome). Distinctive without a download.
- **Icons: hand-rolled inline SVG.** The taste skill prefers an icon library, but zero-external-requests forbids one, so I authored a small consistent set (24x24, 1.75 stroke, `currentColor`). Documented override.
- **App-window mockup crafted in markup** (per brief; real screenshots swap in later). It is a real product illustration built from the app's own tokens (sidebar + live-preview editor with wikilinks/callout/tasks/tags + floating graph), not a lazy div-screenshot.
- **Anti-slop discipline.** Zero em-dashes anywhere visible. Exactly 2 section kickers on the landing (hero + compatibility) to respect eyebrow limits. **No fake testimonials or fake customer logos** (new product) - replaced by an honest format-compatibility strip and product-truth stats. An explicit "honest about scope" block states what v1 does not include. Footer carries a "not affiliated with Obsidian.md" disclaimer.
- **Honest performance numbers** sourced from `ARCHITECTURE.md` (~10 MB Tauri vs ~100 MB Electron, 10k-note target, under 500 KB app code, sub-300 MB idle), framed as design goals, not guarantees.
- **Accessibility:** skip links, visible focus rings, semantic landmarks, `aria-*` on the toggle/menu/download controls, WCAG AA verified (primary button 5.42:1, lead text 6.48:1, soon-chip 6.41:1).

## Placeholder wiring map (for the downloads / demo / docs agents)

### Downloads artifacts (`downloads.html`)
Structured so wiring is a label/attribute swap; the `href` values are already final.
- Installer: `a[data-download="installer"]` -> `downloads/Fable-1.0.0-x64-setup.exe`
- Portable: `a[data-download="portable"]` -> `downloads/Fable-1.0.0-x64-portable.zip`
- **To go live per card:** drop the artifact at the href path, then change the button label ("Coming soon" -> "Download .exe" / "Download .zip") and remove **both** `aria-disabled="true"` and `tabindex="-1"`. Replace each card's "Size TBD" chip with the real size.
- Checksums: `.checksum` rows show `sha256: TBD` + a "Pending" chip. Replace `TBD` with real hashes and drop the chip. Consider publishing `downloads/SHA256SUMS.txt`.
- Version string `1.0.0` appears in: the hero chip, each card's meta chips, artifact filenames, and checksum filenames. Update all if the version changes.

### Web demo (`demo/` agent)
- Downloads "Web App" card: `a[data-download="web"]` (card `id="web-app"`), currently `href="downloads.html#web-app"`, `aria-disabled`. Point href at the deployed demo (e.g. `../demo/` or `demo/index.html`), swap "Launching soon" -> "Open web app", remove `aria-disabled` + `tabindex`.
- Landing hero secondary CTA (`index.html`): the "Try in your browser" link currently targets `downloads.html#web-app` and carries a `Soon` chip. When the demo ships, retarget it to the demo URL and drop the `.chip-soon`.
- Footer "Web app" `soon-item`s appear on `index.html` and `downloads.html`.

### Docs content (`docs/` agent)
- Author pages from `docs/_template.html`: copy to `docs/<slug>.html`, then reuse the component patterns shown (h2/h3 with `id`, `.bullets`, `.callout`, `.code-block`, `.inline-link`, `.docs-pager`, `.docs-toc`).
- **To publish a page:** in the sidebar of `docs/index.html` **and** every sibling docs page, change that page's `<span class="soon-item">Title <span class="chip-soon">Soon</span></span>` into `<a href="<slug>.html">Title</a>`. On the page itself, mark its own sidebar item `aria-current="page"`. This keeps "link only pages that exist / no dead links" true throughout.
- The search box (`[data-search-placeholder]`) is intentionally non-functional; wire real search once content + an index exist.
- Full slug map (10 groups, 24 primary pages + 3 reference), matching `docs-content-inventory.md`:

| Group | Page -> slug |
|---|---|
| Getting Started | Get started -> `index.html` (built) · Introduction -> `introduction.html` · Create/open vault -> `create-open-vault.html` · Tour -> `interface-tour.html` |
| Writing & Formatting | Files/folders -> `files-folders-attachments.html` · Editing/reading -> `editing-reading-modes.html` · Basic formatting -> `basic-formatting.html` · Advanced syntax -> `advanced-syntax.html` |
| Linking & Organizing | Internal links -> `internal-links-embeds.html` · Backlinks -> `backlinks-outgoing.html` · Tags -> `tags.html` · Properties -> `properties.html` |
| Finding & Navigating | Search -> `search.html` · Quick switcher/palette -> `quick-switcher-command-palette.html` · Panes/tabs/workspaces -> `panes-tabs-workspaces.html` |
| Views & Visualization | Graph -> `graph-view.html` · Canvas -> `canvas.html` · Bases -> `bases.html` |
| Capture Workflows | Daily notes/templates -> `daily-notes-templates.html` |
| Customization | Appearance/themes/CSS -> `appearance-themes-css.html` · Hotkeys -> `hotkeys.html` |
| Plugins & Extensibility | Core plugins -> `core-plugins.html` · Community plugins -> `community-plugins.html` · Developer reference -> `developer-reference.html` |
| Services & Platforms | Sync/Publish/mobile -> `services-platforms.html` |
| Reference | Keyboard shortcuts -> `keyboard-shortcuts.html` · File formats -> `file-format-reference.html` · Obsidian URI -> `obsidian-uri.html` |

### Real screenshots (whenever the app UI is ready)
The `.app-window` mockups in `index.html` (hero, Write split, Obsidian-compat panel) are markup placeholders. They can be replaced with real captures later; the surrounding layout does not depend on their internals.

## Verification results

- **Browser:** served over `http://127.0.0.1` (Playwright blocks `file://`) via `py -m http.server`. All internal links also resolve identically from `file://` (relative paths only).
- **Console:** 0 errors and 0 warnings on landing, downloads, and docs.
- **Screenshots saved** (full-page, both themes): `.build/website-w8a-{landing,downloads,docs}-{dark,light}.png`.
- **Responsive:** at 390px the nav collapses to a hamburger (`nav-links: none`, `nav-toggle: flex`) and every section stacks to one column. Docs shows the 3-column shell (264px sidebar + content + 210px TOC) at 1440px.
- **Interactions (scripted):** theme toggle flips light<->dark and persists to `localStorage` with `aria-pressed` updating; copy button is injected into `.code-block` with an aria-label; mobile menu opens/closes with correct `aria-expanded`; disabled download CTAs are non-navigable (`pointer-events: none`, `tabindex="-1"`).
- **Contrast (WCAG AA):** primary button 5.42:1, lead text 6.48:1, soon-chip 6.41:1.
- **Links:** automated crawl of all 4 HTML files = 97 resolvable internal links, 0 broken. The only excluded targets are the 2 brief-mandated download placeholders (`downloads/Fable-1.0.0-*`).
- **Em-dashes:** 0 in any visible page text (checked mechanically; the only `—` occurrences are in CSS/JS code comments, never rendered).

## Notes / handoff caveats
- A parallel agent runs the app's Vite dev server on `:5173`; unrelated to this static site.
- `.build/reports/` was created by this task. No `app/` or other `.build/` files were modified beyond the screenshots and this report.
