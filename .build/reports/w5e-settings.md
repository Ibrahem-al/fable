# W5e — Settings + Theming UI — Build Report

**Owner:** W5e · **Scope:** `app/src/features/settings-ui/**` · **Status:** DONE, verified.

## Summary

Full tabbed **Settings modal** (`app:open-settings`, Mod+,, via `app.workspace.openModal`) with an
Obsidian-style left-nav layout and six tabs, every control mapped 1:1 to a `SettingsStore` slice and
applying **live** (no restart). Plus the **theming layer** that hangs off the sanctioned
`registerAppearanceHook` seam (no core edits): active theme.css + CSS snippets injected as ordered
`<style>` tags on top of the core's scheme/accent/font application.

## Implemented

**Files (all new under `app/src/features/settings-ui/`):**
- `index.ts` — registers `app:open-settings` (Mod+,) + `initTheming(app)`; imports `settings.css`.
- `settings-modal.tsx` — left-nav shell, tab state, Escape-to-close (bubble phase so the Hotkeys
  rebind capture can intercept Esc first), scrim-close via the host.
- `components.tsx` — reusable `SettingItem`/`SettingsSection`/`Toggle`/`Dropdown`/`DebouncedTextInput`
  (400 ms debounce + blur/Enter flush)/`NumberField` (optimistic functional-state stepper)/`TextButton`;
  `useSettingsTick` live-reflection hook.
- `tabs/editor-tab.tsx`, `tabs/files-tab.tsx`, `tabs/appearance-tab.tsx`, `tabs/hotkeys-tab.tsx`,
  `tabs/core-plugins-tab.tsx`, `tabs/about-tab.tsx`.
- `theme-loader.ts` — the single appearance hook; caches snippet/theme file contents; reconciles
  `<style data-fable-theme>` + `<style data-fable-snippet="name">` in load order; DOM-guarded so it is
  import-safe in the node test env; tears down cleanly on a vault switch.
- `snippets.ts` — list/read/create `<configDir>/snippets/*.css`, list themes; **pure** `computeSnippetStyles`
  (ordering) + `toggleSnippet`.
- `color.ts` — **pure** `hexToHsl` (mirrors core exactly) / `hslToHex` / `accentHexOrDefault` + presets.
- `settings.css` — all styles from `var(--token)` only; upsizes the shared `.fable-modal` via
  `:has(> .fable-settings)` (self-contained, no integrator-file edits).
- `__tests__/settings.test.ts` — 16 tests, green.

**Tabs & behaviors (each setting actually affects the app):**
- **Editor → app.json:** default view for new tabs (`defaultViewMode`), default editing mode
  (`livePreview`) — both consumed by `workspace.openFile`; properties-in-document, readable line length,
  line numbers, indent guides, auto-pair brackets/markdown, smart lists, fold heading/indent, strict
  line breaks (consumed by the reading renderer), indent-using-tabs + tab size, spellcheck (placeholder),
  vim (stored), always-focus-new-tabs. Verified line-numbers + readable-width reconfigure the live CM6
  editor instantly.
- **Files and links → app.json:** attachment location with all four modes W3a resolves
  (`/`, fixed folder, `./`, `./subfolder`); use-wikilinks (`useMarkdownLinks` inverted), new link format,
  auto-update links, deleted-files destination (`trashOption`), and an excluded-files pattern editor.
- **Appearance → appearance.json:** base color scheme (system/light/dark, OS tracking via core),
  **accent color picker** writing hex → core `--accent-h/s/l` (verified 254→131 recolors links/tags/
  interactive), font size stepper, interface/text/monospace font fields, inline-title + tab-title-bar
  toggles, **theme selector** ("Fable Violet" default + any installed themes; community browser honestly
  marked out of scope), and the **CSS snippets manager** (New snippet / Reload snippets / per-snippet
  toggle; injected in enabled order).
- **Hotkeys → hotkeys.json:** searchable command list, current bindings (chips), key-capture rebind
  (Esc cancels), per-binding remove, conflict badges, restore-defaults. Built against W5f's frozen
  `KeymapManager` via `getKeymapManager(app)` + `listCommands`/`setHotkeys`/`resetHotkeys`; pushes the
  modal keyboard scope during capture so the global keymap doesn't eat the combo.
- **Core plugins → core-plugins.json:** searchable friendly catalog, per-plugin toggle via
  `setCorePlugin` (writes object shape; reads both shapes). Honest notice that already-mounted surfaces
  may need a reload to fully disable.
- **About:** version, current vault/config dir, and an honest scope statement (compatible formats;
  community marketplace + Sync/Publish out of scope; not affiliated with Obsidian).

## Coordination with W5f (landed mid-wave)

W5f's keymap engine landed during my build. It exposes the engine + `getKeymapManager(app)` (the live
per-app manager) + `listCommands`/`findConflicts` + `eventToHotkey`/`hotkeyToTokens` +
`pushKeyboardScope`/`popKeyboardScope` — **not** a prebuilt `hotkeys-tab` component. So I host my own
Hotkeys UI over those frozen surfaces (sanctioned cross-import). Rebinds persist to `hotkeys.json` in the
correct `{modifiers,key}` format (verified round-trip). NOTE: the integrator has **not** yet wired
`getKeymapManager(app).attach()` at boot (app-init has no keymap wiring; the W4 note deferred it), so
global keyboard dispatch of custom bindings isn't active in this build — the tab is fully functional
(view/edit/persist) regardless.

## BLOCKING-BUG FIX (raised mid-flight by W5g)

The first draft of `hotkeys-tab.tsx` imported `createKeymapManager` from `@/features/commands/hotkeys`,
which W5f moved to `@/features/commands/keymap` — an unresolved import that aborted app boot + `vite build`
for the fleet. **Fixed:** the tab now imports `getKeymapManager`/`pushKeyboardScope`/`popKeyboardScope`
from `@/features/commands/keymap` and `eventToHotkey`/`formatHotkey`/`hotkeyComboId` from
`@/features/commands/hotkeys`; `createKeymapManager` is not referenced anywhere. Re-verified: 0 tsc errors,
`npx vite build` succeeds (14.51s). This was corrected during my own rewrite before the coordinator's
message arrived; the report is confirmation.

## Deferred / not done (and why)

- **Global hotkey dispatch** — depends on the integrator wiring `attach()` at boot (see above); not my file.
- **Live core-plugin enable/disable** of already-mounted surfaces — MODULES.md exposes no feature-registry
  for runtime tear-down; toggles persist correctly (W5g-style boot gating honored), full teardown is a
  W6 integration concern. Documented in-UI.
- **Community theme/plugin browser, Sync/Publish panes** — P2/out of v1 scope; the UI says so honestly.
- **Spellcheck / vim behavior** — settings persist; editor-engine wiring is W3b's (spellcheck flagged as
  placeholder per mandate).

## Integrator requests

1. **Wire the keymap at boot** (already W5f/W6 territory, flagging for completeness): call
   `getKeymapManager(app).attach()` (returns detach) in `app-init.ts` so custom hotkeys dispatch globally.
   My tab needs nothing else.
2. No new deps, no `core/types.ts` changes, no shared-file edits were required.

## Verification

- **Typecheck:** 0 errors in my files; **0 errors project-wide**.
- **Tests:** my suite 16/16 green (accent HSL math incl. round-trip; snippet load-ordering + toggle;
  both core-plugins.json shapes; app.json + appearance.json round-trip **preserving unknown foreign keys**;
  defaults). Full suite **321/321** green.
- **Build:** `npx vite build --outDir .tmp-dist-w5e --emptyOutDir` succeeds.
- **Browser (demo vault, in-memory):** opened settings (all 6 tabs); accent picker recolored live
  (`--accent-h` 254→131, saved `#37b24d`); scheme light↔dark live; font size 16→17px live; **created a CSS
  snippet + toggled it** → `<style data-fable-snippet>` injected and its `!important` override beat the
  accent token (proving load-order cascade); Editor toggles reconfigured the live CM6 editor
  (`.cm-lineNumbers` appeared, `.is-readable-line-width` toggled); Hotkeys rebind captured a combo, updated
  the chip, and wrote `hotkeys.json` (`{"app:open-settings":[{"modifiers":[],"key":"F9"}]}`).
- **Screenshots:** `.build/w5e-settings.png` (Appearance), `.build/w5e-settings-editor.png` (Editor).
- **Note:** browser QA was noisy because several sibling Fable dev servers + a canvas harness shared the
  automation browser and HMR-reloaded my src on every sibling file write; each claim above was captured on
  a stable page.
