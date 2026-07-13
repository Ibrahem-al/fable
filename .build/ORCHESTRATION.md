# Fable — Build Orchestration Plan

**Product:** "Fable" — a ground-up replica of Obsidian (obsidian.md), file-format-compatible with real Obsidian vaults, built from `OBSIDIAN_SPECIFICATION.md`. Stack may differ from Obsidian's (Electron) where it improves performance/usability.

**Method:** Orchestrator (Fable 5) manages subagents only. Default builder model: Opus (max thinking). Lighter tasks: Sonnet 5 (max thinking). Fable 5 reserved for highest-leverage steps (architecture, final integration triage).

## Repo layout (updated by W2 architect — scaffold is live and verified)

```
obsidian_fable/
  OBSIDIAN_SPECIFICATION.md   # source of truth (do not modify)
  .build/                     # fleet coordination artifacts (this dir)
    ORCHESTRATION.md          # this file
    digest-core.md            # spec digest: vault/markdown/links/properties/tags/cache
    digest-ui.md              # spec digest: workspace/editor modes/search/graph/canvas/hotkeys
    digest-ecosystem.md       # spec digest: core plugins/plugin API/theming/settings/services
    docs-content-inventory.md # docs-site TOC proposal
    environment.md            # toolchain probe results
    ARCHITECTURE.md           # stack decisions + system design (architect, DONE)
    MODULES.md                # module/file ownership + interfaces (architect, DONE)
    scaffold-screenshot.png   # scaffold render proof (browser smoke)
    STATUS.md                 # orchestrator's live wave status
  app/                        # the product — npm run dev/build/test all green
    package.json              # EXACT-pinned deps (React 19, CM6, Vite 7, TS 5.9 strict)
    index.html  vite.config.ts  tsconfig.json
    demo-vault/               # ~11 interlinked OFM notes + .canvas + svg + .obsidian/app.json
                              #   bundled via raw-glob into the in-memory adapter (QA fixtures)
    src/
      main.tsx  app-init.ts   # INTEGRATOR-owned composition root (boot order documented)
      core/                   # W3a — types.ts contract, adapters (memory DONE/fsa/tauri stubs),
                              #   vault store, ofm-scan, metadata cache, settings/config stores
      editor/                 # W3b — CM6 setup (mounted), live-preview + ofm-language stubs,
                              #   markdown-it reading renderer, autocomplete stub
      workspace/              # W3c — layout tree store (workspace.json shape), persistence,
                              #   shell components (ribbon/sidebars/tabs/file-explorer/status)
      features/               # W5 fleet: search/ graph/ panes/ canvas/ settings-ui/ commands/ extras/
      ui/                     # INTEGRATOR-owned shared primitives (app-context, icon, stub-view)
      styles/                 # INTEGRATOR-owned tokens.css (theming contract) + base.css
      demo/  platform/        # demo-vault loader (integrator) · desktop glue (W7)
    src-tauri/                # Tauri 2 desktop shell, CONFIG-ONLY (never compiled before W7)
  website/                    # marketing + docs + downloads static site (W8)
```

## Rules for all agents

1. **The spec digests in `.build/` are the requirements.** Read them, not the 37k-word spec, unless a digest is ambiguous on a detail you need (then Grep the spec directly).
2. **File-format compatibility is non-negotiable:** `[[wikilinks]]`, Obsidian Flavored Markdown, YAML frontmatter, `.canvas` JSON Canvas, `.obsidian/` config dir. A real Obsidian vault must open in Fable and vice versa.
3. **File ownership:** each build agent may only create/edit files listed as owned in `MODULES.md` (plus its own tests). Shared files (registries, route tables) are edited only by the integrator agent.
4. **Verify before returning:** run typecheck/build for the code you wrote; report honestly what passes and what doesn't.
5. Write plain, idiomatic code consistent with the scaffold's conventions. No placeholder stubs presented as done work.

## Waves

- **W1 — Spec digestion + env probe** (3× Opus readers, 1× Sonnet probe) — IN PROGRESS
- **W2 — Architecture** (1× Fable): stack decision, system design, module map, working scaffold (`app/` builds + runs empty shell)
- **W3 — Core build** (3× Opus, parallel with strict ownership): vault/FS + metadata-cache engine; CodeMirror editor stack; workspace shell UI
- **W4 — Integration checkpoint** (1× Opus): wire W3 outputs, fix build, smoke-run
- **W5 — Features** (parallel Opus fleet): search; graph view; backlinks/tags/outline panes; canvas; settings+theming; command palette/quick switcher/hotkeys; core-plugin extras (daily notes, templates)
- **W6 — Integration + QA loop** (Opus integrator + QA agents; Fable if triage gets hard): end-to-end runs, bug-fix cycles
- **W7 — Packaging** (Opus): desktop packaging + downloadable artifacts into `website/downloads/`
- **W8 — Website** (Opus with frontend-design/taste skills + Sonnet content agents): marketing landing, documentation site (from docs-content-inventory), download page
- **W9 — Final review** (adversarial review agents; orchestrator sign-off)

## Scope philosophy for v1

P0 = a credible, genuinely usable Obsidian replacement for local vaults: vault open/create, file explorer, live-preview editor, wikilinks + autocomplete, backlinks, tags, full-text search, quick switcher, command palette, graph view, properties, themes (light/dark/accent), settings, hotkeys.
P1 = canvas, daily notes, templates, outline, local graph, CSS snippets.
P2/out = sync/publish services, community plugin marketplace, mobile. The website must be honest about what's included.

## Architect's notes to the fleet (read before writing code)

The five things builders will most likely get wrong:

1. **Live Preview's reveal unit.** It is the *line* for inline marks and the *whole block* for block widgets (tables, math blocks, callouts, embeds) — never the whole document, never a single character, and both rendered widgets and raw text coexist in one CM6 buffer. Implement ONLY with CM6 decorations over `visibleRanges` (ARCHITECTURE.md §5 has the per-construct table); any contenteditable/DOM-mutation shortcut will be rejected. Widget `eq()`/caching mistakes = DOM thrash per keystroke.

2. **Editing files you don't own.** Ownership in MODULES.md is per-file and exclusive; shared registries are runtime objects (`app.views.register`, `app.commands.register`) called from YOUR files — there is no shared file you need to touch, ever. New deps, tokens, icons, or `core/types.ts` changes go through the integrator as a request in your report. Dependencies are EXACT-pinned; do not add or bump any.

3. **Inventing syntax/format behavior from memory of "how markdown works."** OFM has traps the digests spell out: `#Heading` without a space is a *tag*, not a heading; `#1984` is not a tag; `[[Note\|Alias]]` needs the escaped pipe inside tables; frontmatter `tags` and inline `#tags` are one namespace; `core-plugins.json` has TWO shapes; `.canvas`/workspace.json must round-trip **unknown keys unchanged**. Read tolerantly, write conservatively (2-space JSON), and treat `app/demo-vault/` as your conformance fixtures — Live Preview and Reading view must agree on every note in it.

4. **Path and platform sins.** All paths are vault-relative, `/`-separated, case-PRESERVING with case-INSENSITIVE resolution (Windows!). Use `core/paths.ts` for all path math. Never import Node or `@tauri-apps/*` statically anywhere in `src/` — the app must run as a pure web build (`npm run dev`); desktop is an additive layer behind dynamic import (only `src/platform/` + `src-tauri/` may know the OS exists).

5. **Breaking the event-driven data flow.** FS events → Vault → MetadataCache → views; derived state is disposable and rebuilt from files. Don't poll, don't cache file content outside `vault.cachedRead`, don't recompute indexes wholesale on each change (the cache patches incrementally), and don't touch the keystroke path with parsing work — the editor saves on a 400ms debounce and the cache reacts to `modify` events. Subscribe via `on(...)=>unsubscribe` and clean up in effect teardown (StrictMode double-mount will expose leaks).

Verification bar for every builder: `npm run typecheck && npm run build && npm test` green from `app/`, plus your module's "verify standalone" note in MODULES.md, honestly reported.
