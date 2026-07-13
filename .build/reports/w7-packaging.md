# W7 — Packaging — report

**Agent:** W7 (packaging) · **Date:** 2026-07-12
**Result:** Fable 1.0.0 ships as a real, verified Windows desktop app (Tauri 2 / WebView2) plus a web bundle. NSIS installer is **3.5 MB** (target was "well under 25 MB"), installed footprint **10.7 MB**, window in **~0.9 s cold**, idle app-attributed memory **~251 MB private** with a real vault open. All artifacts + real SHA-256 hashes + `versions.json` published to `website/downloads/`; the web build also deployed (unzipped) to `website/demo/` and verified working under the subdirectory. Tree left green: `tsc` 0 errors, vitest all passing (415 at final run; count moves as W6-QA lands cases), `npm run build` clean.

---

## 1. What was built

| # | Artifact | File (in `website/downloads/`) | Size | SHA-256 |
|---|---|---|---|---|
| 1 | Windows installer (NSIS, x64, per-user) | `Fable-1.0.0-x64-setup.exe` | 3,654,850 B (3.49 MB) | `d96fd8db3196d1bfe80e9ff5c64537c613fe5c1ff46ce0fec4161a4d8b5819f1` |
| 2 | Windows portable (zip: `Fable.exe` + README) | `Fable-1.0.0-x64-portable.zip` | 4,384,765 B (4.18 MB) | `88eb99c88a9ace653fbc4fe3ae7f3a2ef3e16975f867554bd02eb1d3b4a31575` |
| 3 | Web app (static, self-hosted, README incl. serve/browser matrix) | `fable-web-1.0.0.zip` | 1,429,656 B (1.36 MB) | `0d8da27b14da55f9f2aa443dcf0aa1224a47a4f0120cb2c9baf5aaa227ac2d04` |
| — | Checksums | `SHA256SUMS.txt` | real hashes of the three above | — |
| — | Site manifest | `versions.json` | name/version/date + per-artifact file/bytes/sha256/kind | — |
| — | Browser demo (unzipped web build) | `website/demo/` (index.html + assets) | — | — |

Artifact names match the links already hardcoded in `website/downloads.html` (`downloads/Fable-1.0.0-x64-setup.exe`, `downloads/Fable-1.0.0-x64-portable.zip`) — the mandate's suggested `fable-setup-1.0.0.exe` was adjusted to the site's existing convention rather than touching W8's HTML. The raw single-file binary is `Fable.exe` inside the portable zip (Tauri embeds the whole frontend in the exe; WebView2 runtime is the only external dependency and ships with Windows 10/11).

## 2. Dependencies added (the sanctioned W7 exception) — exact versions

npm (pinned exact in `app/package.json`, version bumped 0.1.0 → **1.0.0**):
- `@tauri-apps/api` **2.11.1**, `@tauri-apps/plugin-fs` **2.5.1**, `@tauri-apps/plugin-dialog` **2.7.1**, `@tauri-apps/plugin-shell` **2.3.5** (dependencies)
- `@tauri-apps/cli` **2.11.4** (devDependency)

Rust (Cargo.lock resolution of the pre-written `Cargo.toml` ranges; verified against crates.io):
- `tauri` **2.11.5**, `tauri-build` **2.6.3**, `tauri-plugin-fs` **2.5.1**, `tauri-plugin-dialog` **2.7.1**, `tauri-plugin-shell` **2.3.5**, `notify` **6.1.1**, `notify-debouncer-full` **0.3.2**, `trash` **5.2.6**

New scripts: `build:desktop` (web build + `scripts/tauri-shims.mjs`), `tauri`, `tauri:build`.

## 3. Rust commands implemented (`src-tauri/src/lib.rs`) — matches the JS seam exactly

Contract source: `app/src/core/vault/tauri-adapter.ts` (`TauriBackend`, `TauriListing`, `TauriVaultEvent`).

- **`list_vault(root, includeConfig?) -> {files, folders, stats}`** — one-IPC recursive walk; vault-relative `/`-separated paths; `stats` = `{ctime, mtime, size}` (ms epoch) per file; dot-segment (`.obsidian`, `.git`, …) entries skipped unless `includeConfig`; unreadable subdirs skipped, never fatal. Calling it also (re)arms the watcher for that root (adapter always lists before watching).
- **Vault watcher** — `notify-debouncer-full` (250 ms debounce, recursive) emitting **batched** `fable://vault-event` arrays `{type: create|modify|delete|rename, path, oldPath?, kind?}`; rename pairs mapped to `rename` (or degraded to create/delete when one side is hidden); `Access` events dropped; paths filtered to visible vault-relative form. Watcher is swapped when a different vault root is listed (managed `WatchState`).
- **`trash_path(path) -> bool`** — `trash` crate → OS Recycle Bin; `false` on failure (JS falls back per settings).
- **Plugins registered:** `fs`, `dialog`, `shell` + capabilities (`capabilities/default.json`): full-disk `fs:scope` `**` (deliberate — an Obsidian-class app opens any user-picked folder; documented in the file), dialog default, `shell:allow-open`.
- **Asset protocol** enabled with `**` scope (`convertFileSrc` → vault images render in real vaults).
- `tauri.conf.json`: version 1.0.0, `bundle.active: true`, `targets: ["nsis"]`, NSIS `installMode: currentUser`, icons wired.

## 4. JS-side wiring (W7-owned seams only)

- `src/platform/desktop.ts` — native folder picker (`plugin-dialog` `open({directory:true})`) → `TauriVaultAdapter`; last-vault memory (`localStorage: fable-tauri-vault`); reopen guard (`adapter.exists('')` — a missing/renamed folder falls back to demo instead of failing boot).
- `src/vault-boot.ts` — filled the pre-marked `TODO(W7)` seams: `isTauri()` branches in `openVaultFolderInteractive` / `reopenLastVaultInteractive` / `resolveBootAdapter` (desktop now seamlessly reopens the last real vault across restarts).
- `src/app-init.ts` — vault commands (`app:open-vault-folder`, `app:reopen-last-vault`) now register under Tauri too (was FSA-only).
- `app/scripts/tauri-shims.mjs` (new, desktop build only) — the web build must stay tauri-free, so the adapter loads `@tauri-apps/*` via variable-specifier dynamic imports; this post-build step esbuild-bundles the four entry points to `dist/tauri/*.js` and injects an import map into `dist/index.html` so the bare specifiers resolve inside WebView2. It also strips sourcemaps from the desktop dist (tauri embeds ALL of `dist/` into the exe; 6.4 MB of `.map` files don't belong in an installer). The pure-web build (`npm run build`) is untouched by all of this — verified: `dist-web/` contains zero `@tauri-apps` references, no import map.
- `vite.config.ts` — `base: './'` (sanctioned) so one build works at a site root, under `/demo/`, and at the `tauri.localhost` root.
- Icons: `src-tauri/icon-src.svg` (1024², website logo mark on the brand dark-violet rounded tile) → `npx tauri icon` → full `icons/` set incl. `icon.ico` (multi-size) + `icon.icns`; visually spot-checked.

## 5. Verification evidence

**Environment note:** the interactive desktop session was **locked** during the run — `CopyFromScreen` captured black and `SendKeys` was denied, so screenshots use `PrintWindow(PW_RENDERFULLCONTENT)` and the app was driven through the WebView2 CDP debug port (`WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port`, dependency-free Node driver in scratchpad). All checks below ran against the **installed** app (`%LOCALAPPDATA%\Fable\fable.exe` from the NSIS silent install).

| Check | Result |
|---|---|
| NSIS silent install (`/S`) | exit 0 → `%LOCALAPPDATA%\Fable\` (`fable.exe` 10,658,304 B + `uninstall.exe` 79 KB = **10.74 MB footprint**) |
| Window opens, demo vault renders | ✅ screenshot `.build/w7-desktop-demo.png` — full demo vault (11 notes), Welcome in Live Preview, rendered callout, backlinks pane, status bar |
| Open a REAL folder vault | ✅ end-to-end through the seam: the exact path string the dialog returns was injected into the picker's persistence (`fable-tauri-vault` + intent) → reload → `list_vault` listed the throwaway vault (`w7-test-vault`, 2 notes) → Welcome auto-opened via plugin-fs read. **The one step CDP cannot reach is the native dialog's own UI** (OS input was locked): manual step = ribbon "Open a vault folder" (or Ctrl+P → same) → Windows folder picker → Select Folder. The command itself, `plugin-dialog` registration, and everything after the pick are exercised. |
| Edit a note → file changed on disk | ✅ palette → "Focus editor" → Ctrl+End → typed ` EDITED-BY-W7-DESKTOP` → ~1 s later the string is in `Welcome.md` on disk (grep = 1) |
| Checkbox a task | ✅ cursor to task line → Ctrl+L (`editor:toggle-checkbox`) → disk shows `- [x] verify the desktop build` |
| FS watcher (Rust notify) | ✅ appended `Second mention: [[Welcome]] …` to `notes/Second.md` **externally**; ~2 s later the Backlinks panel live-updated to Linked mentions 2 with the new snippet (watcher → adapter batch → vault → metadata cache → view) |
| `trash_path` IPC | ✅ direct invoke on a scratch file → returned `true`, file left the disk (Recycle Bin) |
| Last-vault reopen across restart | ✅ fresh process launch booted straight into `w7-test-vault` (then state reset to demo intent for a clean first run) |
| Final screenshot | `.build/w7-desktop.png` — real vault open: checked task, typed marker, tag pill, wikilink, live backlinks ×2 |
| Web demo under subdirectory | ✅ served `website/` statically → `/demo/` boots the full app, file tree + Welcome render, **0 console errors/warnings**. Caveat: the extension-less URL `/demo` (no trailing slash) 404s assets **only under `npx serve`'s cleanUrls redirect** — added `website/serve.json` (`cleanUrls:false`) so local serving matches real static hosts; all site-internal links use explicit `.html` paths. |
| Web zip | ✅ structure verified after extraction (index.html + assets + README.txt, no sourcemaps); README covers `npx serve`/`python -m http.server`, FSA=Chromium matrix, file:// unsupported |

## 6. Performance (honest numbers, Ryzen AI 9 365 / 31 GB / NVMe)

| Metric | Measured |
|---|---|
| Installer size | **3.49 MB** (budget: well under 25 MB) |
| Installed footprint | **10.74 MB** (2 files) |
| Portable zip | 4.18 MB (exe alone 10.2 MB) |
| Cold start → window visible | **867 ms** (first-ever launch); warm relaunches 78–218 ms |
| In-page DOMContentLoaded | 229 ms after navigation start; small real vault interactive right after (tree populated at first CDP poll ~2 s incl. tooling latency) |
| Idle RAM, real vault open (7 processes) | **250.9 MB private (app-attributed)** / 454 MB working set incl. shared WebView2 pages — fable.exe itself 26 MB WS / 6.4 MB private (budget: < 300 MB app-attributed) |
| Rust release build | 7 m 42 s (fat LTO, codegen-units=1, opt-level=s, strip) |
| Web bundle | main 439.5 KB gz (+ lazy: graph 15.6 KB gz, katex 77.6 KB gz) |

## 7. Build notes / gotchas hit (for reproducibility)

1. **`CARGO_TARGET_DIR=%LOCALAPPDATA%\fable-cargo-target`** used for every cargo/tauri command (OneDrive caveat from environment.md) — nothing Rust-built lands under OneDrive. `~2.5 GB` cache there; safe to delete anytime.
2. **MSVC bin dir prepended to PATH** (`...\VC\Tools\MSVC\14.44.35207\bin\Hostx64\x64`) so the real `link.exe` shadows Git's coreutils one; build linked cleanly.
3. One real compile fix during the run: `use notify::Watcher;` (trait providing `.watch()`) — everything else compiled first try against the pre-written contract.
4. Tauri v2 lower-camel-cases Rust arg names for the invoke payload (`include_config` ⇐ `includeConfig`) — verified in tauri-macros source before building.
5. NSIS tooling (makensis 3.11 + nsis_tauri_utils 0.5.3) is auto-downloaded by the tauri CLI on first bundle.
6. There is no "portable" bundle target in Tauri v2 on Windows; the portable artifact is the (self-contained) release exe zipped with a README — it needs only the OS-provided WebView2 Evergreen runtime, documented in the zip.
7. The desktop app was left installed (`%LOCALAPPDATA%\Fable`, per-user; uninstall.exe present + Add/Remove entry) with vault intent reset to the demo — first manual launch shows the demo vault.

## 8. Files touched (W7 ownership)

`app/src-tauri/**` (lib.rs implementation, Cargo.toml 1.0.0, tauri.conf.json, capabilities, icons/, icon-src.svg) · `app/src/platform/desktop.ts` · seam-marked blocks of `app/src/vault-boot.ts` + `app/src/app-init.ts` (integrator-sanctioned W7 TODOs) · `app/scripts/tauri-shims.mjs` (new) · `app/package.json` + lock (deps above, version, scripts) · `app/vite.config.ts` (base) · `app/.gitignore` (+dist-web) · `website/downloads/*` (5 artifacts) · `website/demo/**` (web build) · `website/serve.json` (new, local-serve parity) · `.build/w7-desktop.png`, `.build/w7-desktop-demo.png`, this report. **Not touched:** any `website/*.html`, other agents' modules, git.
