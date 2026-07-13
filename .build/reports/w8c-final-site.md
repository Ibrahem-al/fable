# W8c — Rebuild + Site Finalization — report

**Agent:** W8c · **Date:** 2026-07-12
**Result:** All shipped artifacts rebuilt from the **fixed** code (434/434 tests green), the website fully wired with real numbers + real screenshots, docs search implemented, and the whole site re-verified in-browser (both themes, mobile + desktop, zero console errors, zero broken links). Version stays **1.0.0**. The rebuilt installer was silent-installed and driven via CDP to prove the shipped binary is the fixed build and that the QC-3 checkbox fix is live in it.

---

## 1. Rebuild evidence — hashes before/after

The pre-fix bundle `index-CVHaFC30.js` is gone; every artifact now embeds the fixed `index-Dc69Ouic.js` (main **440.76 KB gz**, matching the W6 fix report).

| Artifact | Before (pre-fix) | After (fixed rebuild) |
|---|---|---|
| `Fable-1.0.0-x64-setup.exe` | 3,654,850 B · `d96fd8db…5819f1` | **3,661,383 B** · `6f961399…264b7d` |
| `Fable-1.0.0-x64-portable.zip` | 4,384,765 B · `88eb99c8…4a31575` | **4,385,911 B** · `03758e4c…028477a` |
| `fable-web-1.0.0.zip` | 1,429,656 B · `0d8da27b…227ac2d04` | **1,430,888 B** · `e36eec75…c19b41a` |

- **Web build:** `npm run build` → `dist-web/` (fixed, sourcemaps). `website/demo/` refreshed (65 assets, maps stripped) and `fable-web-1.0.0.zip` repackaged (index.html + assets + verbatim W7 README, no `.map`).
- **Desktop build:** `npm run tauri:build` with `CARGO_TARGET_DIR=%LOCALAPPDATA%\fable-cargo-target` and the MSVC `Hostx64\x64` dir prepended to PATH (exactly per W7). Warm target → Rust release finished in **6m 40s**. NSIS `Fable_1.0.0_x64-setup.exe` copied to the site name; portable zip = `Fable.exe` (10,659,328 B) + verbatim W7 README.
- `SHA256SUMS.txt` + `versions.json` regenerated with the new sizes/hashes (date 2026-07-12). **Integrity re-verified:** recomputed `Get-FileHash` for all three = both files match.

## 2. Desktop sanity check (shipped binary = fixed build)

- Silent install (`/S`) exit **0** → `%LOCALAPPDATA%\Fable\` footprint **10.24 MB**.
- Installed `fable.exe` **embeds `index-Dc69Ouic`** (fixed) and **does NOT embed `index-CVHaFC30`** (pre-fix) — proves the shipped binary is the fixed build.
- Launched with `--remote-debugging-port`; via a dependency-free CDP driver: window opens, **demo vault renders** (full 11-note tree). Screenshot `.build/w8c-desktop-rebuilt.png`.
- **QC-3 fixed behavior verified in the binary:** opened `Guide/Tasks and Lists.md` (6-line frontmatter) in Reading view — checkboxes carry the correct source lines **11–16** (frontmatter-offset). Clicking the "An open task" checkbox (`data-line="11"`) toggled **only** line 11 (false→true); the already-complete task (line 12) and all custom-state tasks stayed unchanged. The pre-fix build wrote the wrong line.

## 3. Site changes

- **downloads.html:** all three cards enabled — `Download .exe` (3.49 MB), `Download .zip` (4.18 MB), `Open web app` → `demo/index.html`. Every `TBD`/`aria-disabled`/"Packaging"/"Soon" placeholder removed. Verify section: 3 real SHA-256 rows (installer/portable/web) + link to `SHA256SUMS.txt`, present-tense copy. System requirements updated with **real measured** numbers: idle memory **~251 MB incl. shared WebView2**, **~11 MB installed from a 3.49 MB installer**. Footer "Web app" is now a live link.
- **index.html:** hero "Try in your browser" retargeted to `demo/index.html` (Soon chip dropped); footer web-app linked; performance stats replaced with real numbers — **3.49 MB** installer (~11 MB installed, "roughly 20x smaller than a typical Electron app" — stated as typical-Electron framing, not an Obsidian benchmark) and **~0.9 s** cold start (measured); new **"See Fable in action"** section with 5 real captures (the W8a CSS hero mockup kept as the hero).
- **Real screenshots** (`website/assets/shots/`, 1520×950, 95–136 KB each): `editor-dark`, `graph-dark`, `canvas-dark`, `search-dark`, `appearance-light` — captured from the fixed `/demo/` build via Playwright. Docs placeholders filled: `interface-tour.html` → `editor-dark.png`, `graph-view.html` → `graph-dark.png`.
- **Docs polish:** the per-page `<style>` supplement (tables/kbd/figures, 2,623 B × 22 pages) folded into `assets/site.css` (§20b) and stripped from all 22 content pages. **Docs search** implemented (`assets/site.js` + generated `docs/search-index.json`, 23 pages / 133 headings / 13.2 KB): the sidebar button became a real `type="search"` input with a scored dropdown, term highlighting, heading deep-links, `/`-to-focus and ↑/↓/Enter/Esc keys — no external libs, same-origin fetch only.

## 4. Verification matrix (Playwright MCP over local static server :8799)

| Check | Result |
|---|---|
| Link sweep (27 HTML files) | **0 broken** — 1,278 file links + 174 anchors resolve |
| Console errors site-wide | **0 errors / 0 warnings** on landing, downloads, docs, `/demo/` |
| Downloads hrefs serve files | installer/portable/web/SHA256SUMS all HTTP 200 |
| `/demo/` = fixed build | loads `index-Dc69Ouic.js`; QC-3 checkbox toggled only line 11; 0 console errors |
| Docs search | `search-index.json` → 200; "graph" → Graph view + deep-linked "Keyboard shortcuts › Graph"; ↑/↓+Enter navigates; works on mobile + light |
| Folded table/kbd CSS | renders correctly (Quick-reference table styled) after inline blocks stripped |
| Docs figures | real screenshots load; sidebar `aria-current` + prev/next chains intact |
| Both themes | landing dark+light, downloads, docs all correct; theme toggle persists |
| Mobile (390px) | nav → hamburger, shots stack to 1 col, docs search usable, **no horizontal overflow** |
| Em-dashes in visible text | **0** (the 6 in site.css/js are file-header comments, never rendered) |

**Screenshots:** `.build/w8c-final-landing-{dark,light}.png` (full page), `.build/w8c-downloads-dark.png`, `.build/w8c-docs-search.png`, `.build/w8c-mobile-landing-shots.png`, `.build/w8c-mobile-docs-search-light.png`, `.build/w8c-desktop-rebuilt.png`.

## 5. Files touched (W8c ownership)

- **Rebuilt artifacts:** `website/downloads/{Fable-1.0.0-x64-setup.exe, Fable-1.0.0-x64-portable.zip, fable-web-1.0.0.zip, SHA256SUMS.txt, versions.json}`, `website/demo/**`.
- **Site edits:** `website/index.html`, `website/downloads.html`, `website/assets/site.css`, `website/assets/site.js`, `website/assets/shots/*.png` (new, 5), `website/docs/*.html` (24: search-widget swap + style-strip on 22 content pages; figures on interface-tour + graph-view), `website/docs/search-index.json` (new).
- **Build outputs (regenerated, gitignored):** `app/dist/`, `app/dist-web/`, cargo target (outside OneDrive).
- **`.build/`:** this report + the screenshots above.
- **NOT touched:** any `app/src/**` (no app-source edits), `website/serve.json`, `docs/_template.html` chrome beyond the search widget, other agents' reports. No git init/commit.
