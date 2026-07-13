# W4 — Integration checkpoint — report

**Agent:** W4 (integrator) · **Date:** 2026-07-12
**Result:** Core is integrated and green. `tsc` 0 errors, `vitest` 168/168, `vite build` clean, end-to-end browser smoke (demo + a fake-FS "real" vault) passes with **zero console errors**. The W5 feature fleet can build on this.

---

## 1. Queued integrator requests — applied

| # | Request (owner) | Status | Where |
|---|---|---|---|
| W3a-1 | `MetadataCache`: add `getUnlinkedMentions` + `onProgress?` | ✅ ADDITIVE | `core/types.ts` |
| W3a-2 | `getExcludedFilters` into cache opts + `vault.setLinkUpdate({...})` | ✅ | `core/app.ts` |
| W3a-3 | FSA/Tauri boot path (picker) | ✅ | new `vault-boot.ts` + `app-init.ts` + `main.tsx` |
| W3c-2 | Icon ids `columns-2`, `rows-2`, `locate` | ✅ | `ui/icon.tsx` |
| W3c-4 | eState consumption in the editor | ✅ (bug — see §3) | `editor/markdown-view.tsx` |
| W3c-1 | Block-decoration crash (via ViewPlugin) | ✅ already fixed by W3b | verified `cm/live-preview.ts` uses a `StateField` for `block:true`; 0 async errors in browser |
| W3c-3 | KeymapManager attach | ⏸ deferred (§4) | `createKeymapManager` is still a throwing W5f stub |
| W3b | none blocking | — | KaTeX CSS self-contained; editor hotkeys declared on Command objects |

## 2. Wiring added (product-critical)

- **Vault-open UX** (`vault-boot.ts`, integrator-owned): `app:open-vault-folder` (gesture → `showDirectoryPicker` → persist handle → live `FsaVaultAdapter`), `app:reopen-last-vault` (re-grants permission on the saved handle), `app:open-demo-vault` (way back). A ribbon action + New-tab buttons render **only when available** (`FsaVaultAdapter.isSupported()` gates the command; UI checks `app.commands.get(...)`), so non-Chromium hides them cleanly. Switching = `initApp(adapter)` rebuild + `main.tsx` re-render (**in-app remount, not a reload** — a page reload would drop the FSA handle's readwrite permission back to "prompt"). `resolveBootAdapter()` seamlessly reopens the last vault when its permission still holds, else the demo. **Tauri stays behind `isTauri()`** — a documented seam in `resolveBootAdapter`, config-only until W7.
- **`onProgress` → status bar** (`app-init.ts`): a self-removing "Indexing N/M" item, only for vaults large enough to scan in >1 chunk (>64 md files), so the demo never flashes it.
- **`window.app` dev handle** (`import.meta.env.DEV` only; stripped from prod) for console/QA.

## 3. Bugs found + fixed (root cause)

1. **eState was never consumed by the editor** (integration gap; owner W3b). W3c writes `eState` (`{line?, match?}`) into a markdown leaf's state on `openLinkText`, but `markdown-view.tsx` had **zero `eState` references** — so clicking `[[Note#Heading]]` navigated but never scrolled. *Fix (surgical, in the W3b file):* added `applyEState(view, eState)` (scroll + place cursor to a 0-based source line, or select+scroll a match range) applied once the CM6 doc has loaded (a `ready` flag handles the async-load race; an `appliedEStateRef` de-dupes), then `setState({eState: undefined})` per the consume-then-clear contract. Verified in-browser: `Callouts Gallery#Quotes` lands the cursor on the Quotes heading (line 48) and clears eState. Reading view honors consume-then-clear without a precise scroll (see §4).
2. **`main.tsx` typecheck regression** (mine): TS didn't carry the `if (!rootEl) throw` narrowing into the `render` closure. *Fix:* capture into a non-null `const mountEl: HTMLElement`.

## 4. Deferred (documented for the owner)

- **Global hotkey dispatch — W5f/W6.** `createKeymapManager` throws (`hotkeys.ts` is a W5f stub), so I could not attach it without crashing boot. All commands remain reachable via UI/ribbon/palette; the boot attach point is ready in `app-init.ts`. Do **not** hand-roll a competing keymap in integrator files — W5f owns it.
- **Reading-view precise eState scroll — W6.** No source-line→rendered-DOM map yet; Reading view consumes+clears eState but does not precisely scroll. Low impact: the default open mode is Live Preview, which scrolls precisely.
- **Vault-switch resource lifecycle — W6.** There is no `dispose()` on App/Vault/WorkspaceService. In the primary path (demo→FSA) nothing leaks (memory adapter's `watch` is a no-op Set). Switching *away from* an FSA vault leaks its ~2 s poll interval + the old `WorkspaceService` store subscription (a spurious workspace.json write to the now-dead adapter on the next layout change). Harmless but untidy; a proper app-teardown lifecycle is the clean fix.
- **Deleting an open file leaves a stale leaf** showing an empty editor (observed while testing; pre-existing W3b/W3c behavior). Obsidian closes/repoints such leaves. Minor edge case for W6.
- **Full workspace.json cross-reload restore** needs a persistent adapter — the memory demo resets on reload (by design). Verified the **write path** (a split serializes into workspace.json) and that the **FSA adapter loads a real vault's files/layout** on switch.

## 5. Verification matrix

| Command / check | Result |
|---|---|
| `npx tsc --noEmit` (whole project) | **0 errors** |
| `npx vitest run` | **168 passed** (13 files) |
| `npx vite build` | **clean, exit 0** — main 1,155 kB / **395 kB gz** (katex lazy 261 kB); 900 kB warning is the pre-existing CM6+markdown-it note, not a regression |
| `.tmp-dist-w3*` cleanup | none present (parallel wave already cleaned) |
| Browser: demo boot, StrictMode | renders fully, **0 console errors** |
| Browser: reveal-on-cursor (LP) | click H1 → `# Live Preview` revealed on that line; other headings stay rendered |
| Browser: Reading/Source toggle | `markdown:toggle-preview` flips source↔preview |
| Browser: create+rename → link rewrite | `[[x]]`, `![[x]]`, `[md](x.md)` **all rewrite** vault-wide (validates `setLinkUpdate`) |
| Browser: resolved wikilink click | navigates (Welcome → Guide/Live Preview) |
| Browser: ghost link | `openLinkText('Roadmap 2027')` creates the note + opens it |
| Browser: split panes + different notes | 2 side-by-side leaves, independent notes/modes |
| Browser: status-bar live counts | 4/194/1151 → 3/155/965 on navigation |
| Browser: workspace.json persist | split layout reads back from `config.load('workspace')` |
| Browser: eState scroll | subpath link places cursor at heading + clears eState |
| Browser: **vault-open flow** | demo → FSA ("My Real Vault", files loaded, links re-resolved) → back to demo; **0 errors** (1 benign warning = fake handle can't be IndexedDB-cloned; a real handle clones fine) |
| Screenshot | `.build/w4-integrated-smoke.png` (LP-vs-Reading split) |

## 6. Contract changes (see MODULES.md §W4)

- **`core/types.ts` `MetadataCache` — ADDITIVE.** `getUnlinkedMentions` (W5c), `onProgress?` (status bar). Nothing breaks; both were already on `MetadataCacheImpl`.
- No new/bumped dependencies. No token changes. Icons: added 3 requested Lucide ids.

## 7. Advice for the W5 fleet

- **Read `app` live, never cache it across a vault switch.** A switch rebuilds the App; `getApp()` / `useApp()` return the current one. Module-level singletons (workspace store, status-bar store) persist across switches by design.
- `app.metadataCache.getUnlinkedMentions(file)` is live for **W5c**; excluded-files filtering is wired to `settings.app.userIgnoreFilters`.
- Rename link-rewrite is **on** (`alwaysUpdateLinks` default true) — **W5d/W5g** creating/moving files get free link maintenance.
- Ship via `app.views.register` / `app.commands.register` from your own files; the ribbon shows an action only when its command exists.
- **W5f**: implement `createKeymapManager` in `hotkeys.ts`; W6 adds the one-line boot attach. Editor/workspace commands already declare default hotkeys.
- eState (`{line, match}`) is the scroll/highlight channel — **W5a** search match-reveal rides `eState.match` (LP path works today).
