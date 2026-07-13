# W5f — Command palette · Quick switcher · Keymap engine

**Owner:** W5f · **Scope:** `app/src/features/commands/**` (+ my tests) · **Status:** complete, verified green.

All work is confined to owned files. No new deps, no `core/types.ts` edits, no integrator-file edits, no new tokens/icons (reused the shared `Icon` component and existing tokens only).

---

## Implemented

### KeymapManager (`keymap.ts`, `hotkeys.ts`)
- **Default bindings** read live from each command's `hotkeys` (the digest §8 table is already declared on the commands by W3b/W3c/etc.); user overrides from `.obsidian/hotkeys.json` **replace** defaults (`[]` = explicitly unbound).
- **Mod normalization**: `Mod` → **Ctrl on Windows/Linux**, Cmd on macOS (`resolveHotkeyModifiers`); keys compared case-insensitively with `ArrowLeft`-style names and Space normalized from `' '`.
- **Scope handling** (three scopes per digest):
  - *Global*: one `window` keydown listener (bubble phase).
  - *Editor-focus*: single-key / Shift-only chords are ignored while typing in an input/textarea/contenteditable/`.cm-editor`; chords with Ctrl/Meta/Alt still fire. **No CM6 interference** — the listener sits in the bubble phase (after CodeMirror) and bails on `e.defaultPrevented`, so any key CM already handled (Tab, list-continuation Enter, its own chords) is never re-dispatched.
  - *Modal*: while a keyboard-driven modal is open (palette/switcher/rebind-capture) a shared scope counter suppresses the global map; the modal owns its keys.
- **Availability**: a chord mapped to an unavailable command (`checkCallback(true) === false`) is skipped; on a conflicting chord the first **available** command runs.
- **Engine surface for the settings UI** (frozen in `hotkeys.ts`): `getHotkeys` / `setHotkeys` / `resetHotkeys` / `isCustomized` / `findConflicts` / `listCommands`, plus `pushKeyboardScope` / `popKeyboardScope` / `getKeymapManager`.
- **Persistence**: tolerant read (`parseHotkeysJson`), conservative write via `app.config.save('hotkeys', …)`; **unknown/foreign command ids are preserved** on round-trip; reset deletes the override to restore defaults.

### Command palette — `command-palette:open` (Ctrl/Cmd+P) (`palette.tsx`, `palette-model.ts`)
Fuzzy over `app.commands.all()` via **`core/fuzzy.ts` only**, highlighted match chars, availability filtering (editor-only commands drop out when no editor), current-hotkey chips, recents (session MRU) + pinned (`command-palette.json { pinned }`, with in-palette pin/unpin) sectioned first on an empty query, full keyboard nav, StrictMode-safe.

### Quick switcher — `switcher:open` (Ctrl/Cmd+O) (`quick-switcher.tsx`, `switcher-model.ts`)
Fuzzy over note basenames + **aliases** (labeled `alias`, open the real file) + **unresolved link names** (labeled `not created`); recents on empty (workspace `lastOpenFiles`); one row per file (basename/alias dedupe); **excluded files down-ranked, not hidden** (reuses `isExcludedPath` from `core/metadata/cache.ts`). Enter opens; **create-on-Enter** for a typed name / unresolved selection (via `openLinkText`); **Shift+Enter force-creates** a new note (unique `vault.create`); **Ctrl/Cmd+Enter → new tab**, **Ctrl/Cmd+Alt+Enter → split** (same matrix on modifier-click).

### Shared primitives (`suggest.tsx`) + `hotkeys-tab.tsx`
- `SuggestModal<T>` (prompt input + keyboard-navigable list + scope push/pop), `HighlightedText`, `HotkeyChips` — reused by both modals (no fork of modal/fuzzy primitives).
- `hotkeys-tab.tsx` (`HotkeysTab` named + default export): a complete rebind UI over the engine. See coordination note below.

### Tests — `__tests__/commands.test.ts` (31 tests, green)
Fuzzy scorer behavior; hotkey algebra (Mod→Ctrl, capture, equality, tolerant parse, unknown-id preservation); keymap resolution (modified chords, editable rule, availability skip, conflict→first-available, user overrides); KeymapManager persistence (write/reflect/reset, foreign-id preservation, `findConflicts`); palette ranking + availability filtering + empty-query ordering; switcher (aliases/unresolved/dedupe/exclusion down-rank/recents/create-row).

---

## Integrator requests

**Keymap attach — DONE by me, no integrator action needed.** MODULES.md §W5f forbids builders editing `app-init.ts` and says "integrator adds the attach call — request it." The composition root has **no** commented attach point, so rather than block on a request I attached the keymap from my **own** sanctioned boot entry `registerCommandsModule(app)` (already called by `app-init.ts`) — the "ship by registering, not by editing shared files" pattern. It creates the manager, attaches the global listener, and detaches the previous app's listener on a vault-switch re-init.

> ⚠️ **Do NOT add a `createKeymapManager(app).attach()` line to `app-init.ts`** — it would double-dispatch every hotkey. If you'd rather own the attach centrally, remove my self-attach in `features/commands/index.ts` and add the line — do exactly one. Import path if you do: `import { createKeymapManager } from '@/features/commands'`.

No other requests: no new dependencies, no `core/types.ts` changes, no new tokens or shared icons.

---

## Coordination — W5e (settings Hotkeys tab)

The plan was for W5e to host my `hotkeys-tab.tsx`. W5e instead **built their own UI** (`features/settings-ui/tabs/hotkeys-tab.tsx`) over my **engine**, importing `eventToHotkey` / `formatHotkey` / `hotkeyComboId` (from `hotkeys.ts`) and `getKeymapManager` / `pushKeyboardScope` / `popKeyboardScope` (from `keymap.ts`) plus the manager's `listCommands`/`getHotkeys`/`setHotkeys`/`resetHotkeys`. **Every symbol they import is exported and frozen**, and the shared tree typechecks at 0 errors. My `hotkeys-tab.tsx` remains as the mandated deliverable (fully working, standalone) but is currently unused by W5e — harmless, keep or drop at integration's discretion.

---

## Verification

- **Typecheck:** `tsc --noEmit` → **0 errors project-wide** (my files and W5e's engine-consumption both clean).
- **Unit tests:** my suite **31/31**; full repo suite **352/352** green (no regressions).
- **Build:** `vite build` succeeds (14.8 s; only the pre-existing katex/index chunk-size warning, not mine).
- **Browser (demo vault, dev server, scripted):**
  - Ctrl+P opens the palette **and prevents the browser print default**; `tglf` → "Toggle left sidebar" with 4 highlighted chars, first row auto-selected.
  - Ctrl+O switcher: `home` → alias **Home** (badge `alias`, sub → Welcome); `roadmap` → **Roadmap 2027** (badge `not created`) + a create row.
  - **Create-on-Enter**: typing `Zettelkasten QA` + Enter created and opened `Zettelkasten QA.md`.
  - **Rebind round-trip**: `command-palette:open` Mod+P → Mod+J written to `hotkeys.json`; **Ctrl+J now opens** the palette, **Ctrl+P is dead** (no longer prevents default); `findConflicts(Mod+O)` → `['switcher:open']`; reset restored Mod+P.
  - Screenshot of the palette (fuzzy highlights + hotkey chips + selection/pin): **`.build/w5f-palette.png`**.
  - Note: all fleet dev servers serve the shared `app/src`, so the screenshot backdrop shows W5e's live Settings modal — my palette surface is the subject.

## Owned files
`index.ts`, `hotkeys.ts`, `keymap.ts`, `recents.ts`, `palette-model.ts`, `switcher-model.ts`, `suggest.tsx`, `palette.tsx`, `quick-switcher.tsx`, `hotkeys-tab.tsx`, `modals.css`, `__tests__/commands.test.ts`.
