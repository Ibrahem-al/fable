# W10 — Deploy (GitHub + public website)

**Agent:** W10 DEPLOY · **Date:** 2026-07-12
**Result:** Fable 1.0.0 is public. Source on GitHub, website live on GitHub Pages, all three downloads hash-verified over HTTPS against the published `SHA256SUMS.txt`.

## Where everything lives

| Thing | URL |
|---|---|
| Repository (public) | https://github.com/Ibrahem-al/fable |
| Live site | https://ibrahem-al.github.io/fable/ |
| Downloads page | https://ibrahem-al.github.io/fable/downloads.html |
| In-browser demo | https://ibrahem-al.github.io/fable/demo/ |
| Docs | https://ibrahem-al.github.io/fable/docs/index.html |

## Repo setup

- `git init -b main` at repo root; **repo-local** identity `Ibrahem-al <208964588+Ibrahem-al@users.noreply.github.com>` (global config existed but used a personal gmail — the noreply avoids GH007 email-privacy push rejection and keeps the personal address out of a public repo), `core.autocrlf=false` (byte-identity for the published, hash-listed website files).
- New root files: `.gitignore` (node_modules/, app/dist/, app/dist-web/, app/.tmp-dist*/, .playwright-mcp/ [W9's session-debris note], app/src-tauri/target/, Thumbs.db, Desktop.ini, *.log), `README.md`, MIT `LICENSE` (© 2026 Ibrahem-al). Nothing under `app/` or `website/` was modified.
- Kept in git: `website/downloads/` binaries, `website/demo/`, all of `.build/` (provenance incl. screenshots + `qa/torture-vault`), `app/demo-vault/`.
- Initial commit `c34aee2` — "Fable 1.0.0 — Obsidian-compatible knowledge base: app, website, docs, and downloads" (538 files; 0 ignored junk paths staged; keep-list spot-checked in the index). No OneDrive lock flakes occurred.
- Repo `Ibrahem-al/fable` created public (name was free; fallbacks unneeded), description set, homepage set to the live URL. `main` pushed.

## Pages configuration

- Orphan `gh-pages` branch built via a detached worktree + `git switch --orphan`: root = **contents** of `website/` (`index.html` at root) + `.nojekyll` (so Jekyll can't drop `docs/_template.html` / underscore paths). Root commit `e92d69c`, 109 files. Binaries in the worktree re-hashed against `SHA256SUMS.txt` **before** push: all OK.
- Pages: `build_type: legacy` (branch-based — no workflow scope needed), source `gh-pages` @ `/`, HTTPS enforced. Pushing the branch auto-enabled Pages (POST returned 409 "already enabled"; PUT confirmed the source). First build: `built` in ~24 s, commit `e92d69c`, no error.

## Live verification matrix (all over HTTPS against ibrahem-al.github.io)

| # | Check | Result |
|---|---|---|
| a | Landing `/` HTTP 200, contains "Fable" | **PASS** (200, 19 occurrences) |
| b | Docs pages 200 | **PASS** — introduction.html, keyboard-shortcuts.html, properties.html all 200 |
| b | kbd tables served | **PASS** — keyboard-shortcuts.html has 28 `<kbd>` tags live |
| b | `.nojekyll` effective | **PASS** — `docs/_template.html` returns 200 (Jekyll would have dropped it) |
| c | `docs/search-index.json` | **PASS** — 200, valid JSON, 23 entries (matches W9) |
| d | Demo boots | **PASS** — `demo/` 200; parsed script src = `assets/index-D5W1T7dH.js` (the W9 fixed bundle) → 200 |
| e | Installer download intact | **PASS** — 200, **3,662,476 bytes** (exact), SHA-256 `21ea8be9…c988e` matches live `SHA256SUMS.txt` |
| e | Portable zip | **PASS** — 200, 4,389,932 bytes, SHA-256 `b98cb782…5735` matches |
| e | Web zip | **PASS** — 200, 1,434,160 bytes, SHA-256 `1c3e2144…62b1` matches |
| e | Live `SHA256SUMS.txt` == repo copy | **PASS** (byte-identical; also == `versions.json` == w9-close.md) |
| f | Landing asset sweep (favicon.svg, site.css, site.js, logo.svg, 5 screenshots, downloads.html) | **PASS** — 10/10 HEAD 200, no 404s |

The exe serving check (e) doubles as the MIME/truncation check: exact byte count + matching hash proves GitHub Pages serves the binary unmodified.

## Follow-up commit

- README placeholder links replaced with the live URLs (site, downloads, demo, docs); this report added. Commit "Link live site" pushed to `main` (the commit containing this file).

## Caveats for the user

- **CDN propagation:** all checks passed from here, but GitHub Pages' CDN can take a few extra minutes to serve fresh content in every region; if a friend sees a 404 in the first minutes, refresh shortly after.
- **Windows SmartScreen:** the installer/portable exe are unsigned, so Windows will show "Windows protected your PC" — More info → Run anyway. The downloads page's checksums let cautious users verify (`certutil -hashfile Fable-1.0.0-x64-setup.exe SHA256`).
- **Site URL shape:** the site lives under the `/fable/` project path (not a custom domain); all internal links are relative, so this is transparent.
- Pages is on the **legacy branch pipeline** by design (token lacks `workflow` scope). Future site updates = update `website/`, copy contents onto `gh-pages`, push; no Actions involved.
- The gh-pages worktree used for deployment was a temp-dir scratch worktree and has been removed (`git worktree remove`); the `gh-pages` branch itself remains, tracking origin.
