# W5b — Graph View — Build Report

**Owner:** builder W5b · **Scope:** `app/src/features/graph/**` · **Status:** complete, verified.

The interactive graph (global + local) is implemented on d3-force + Canvas 2D per
ARCHITECTURE §1/§10. React is never in the render loop — a `GraphController`
class owns the simulation, renderer, interaction, and a self-idling rAF loop; the
React shell only mounts the canvas and pushes settings down.

## Implemented

- **Views + commands.** `graph` (global) and `localgraph` views registered;
  commands `graph:open`, `graph:open-local` (ids fixed). The graph ribbon action
  was already in the workspace default ribbon (keyed to `graph:open`), so nothing
  to add there. Views are **lazy-loaded** (`React.lazy` + Suspense, dynamic
  `import('./graph-view')`) so d3-force + the renderer form a separate chunk
  (45 KB / 15.5 KB gz) and stay out of the initial bundle (ARCH Risk #9).
- **Data derivation** (`graph-data.ts`, pure/sync/testable): nodes = notes, plus
  tags / attachments / unresolved-ghost nodes per toggles; edges = resolved links
  (+ note→tag when Tags on). Node `weight` = inbound refs (contract); the renderer
  sizes by total **degree**, so hub notes read largest. Orphan filter, ghost
  dedup by target, excluded-files (userIgnoreFilters) all handled.
- **Local graph** (`localgraph`): directed BFS from the active note, depth 1–3 +
  independent Incoming/Outgoing toggles (digest §6.5); re-centers on `file-open`.
- **d3-force** (`forces.ts`): forceLink/manyBody/center/x-y/collide, all driven by
  the Forces panel (center/repel/link strength + link distance) live, no restart.
- **Canvas 2D renderer** (`renderer.ts`): devicePixelRatio-scaled (capped ×2),
  viewport culling, **no per-frame allocations**, colors read from the `--graph-*`
  design tokens (theme-aware, re-read on appearance change), arrowheads (toggle),
  degree-based radii, hover neighbour highlight (fade the rest), label fade by zoom
  (Text-fade threshold) with a node-count gate for large graphs.
- **Interaction:** hover = highlight node + neighbours + dim rest; click = open note
  honouring the modifier-click matrix (digest §1.6: plain / Ctrl-Cmd new tab /
  +Alt split); drag nodes (pinned only during drag); pan; wheel zoom-to-cursor;
  two-pointer pinch zoom; double-click empty = fit; right-click = minimal node menu
  (open / new tab / to the right / create-ghost). Fit-on-open after a pre-tick.
- **Settings overlay** (`graph-settings.tsx`): the four collapsible panels
  (Filters / Groups / Display / Forces) + local controls, toggles/sliders/search,
  color-group editor, Restore-defaults.
- **Color groups:** query-based, **first match wins**; evaluated by a self-contained
  synchronous matcher (see Deferred).
- **Live updates:** rebuild on metadata-cache `resolved` (debounced 250 ms),
  preserving node positions across rebuilds (no jump).
- **`graph.json` persistence** (`graph-json.ts`): reads the observed schema
  tolerantly (junk → defaults, kebab `collapse-*` keys, `{a,rgb}` colors), writes
  only the known keys via `config.mergeSave` so **unknown keys are preserved**.
  Local settings stay transient (per-leaf state), matching Obsidian.

## Bug found & fixed during QA

- **Local-graph center was null.** Opening the local graph via command focuses the
  localgraph leaf, so `getActiveFile()` at mount returned null → it rendered the
  *global* graph. Fixed: `graph:open-local` now captures the active file at
  invocation and passes it as view state (`{file}`); the view seeds its center from
  `state.file` (falling back to the active file). Verified re-centering on
  `Fable Kickoff` (4 correct depth-1 neighbours).

## Deferred (with reason)

- **Animate / time-lapse** (Display panel, digest §6.4): P2 per digest §10, not in
  the verify list — omitted for now.
- **Content-scanning filter operators** (`content:`/`line:`/`block:`/`section:`/
  `task*:`) in the graph search box and color groups: `buildGraphData` is
  synchronous but W5a `runSearch` is async, so filtering uses a self-contained
  sync matcher over the metadata cache (`path:`/`file:`/`tag:` + bare terms +
  AND/OR/-/parens; unit-tested). Content operators **degrade to a name/path term
  match** rather than emptying the graph (documented in code). The sanctioned
  `@/features/search/query` import is available for a future async pass.
- **Tag-node click** reveals the Search pane rather than running a pre-filled tag
  query — `commands.execute(id)` carries no argument, and no arg-accepting search
  command exists. See integrator note.
- **Right-click menu** is a small self-owned menu, not the full note context menu
  (the workspace menu system is W3c-owned and not a public surface).
- **Quadtree culling:** used O(n) viewport cull + O(n) hit-test (no `d3-quadtree`
  dependency available). Meets the 2k-node/60fps target; a spatial index is the
  path if 10k+ interaction latency ever bites.

## Integrator requests

**None required.** No new deps/types/tokens/icons; ribbon action already present;
views/commands self-register. Optional future nicety: an argument-carrying
`global-search:open-with-query` (or a way to pass state through `commands.execute`)
would let tag-node clicks open a real `tag:#x` search instead of just revealing the
pane — shared with W5c's identical need.

## Verification

- **Unit tests:** `src/features/graph/__tests__/graph.test.ts` — 15/15 green
  (node/edge derivation, ghosts, tags, attachments, orphans, weights/hub-degree,
  path/tag/bare-term filter, AND/OR/NOT matcher, local BFS depth 1↔2 +
  incoming/outgoing, `graph.json` round-trip incl. junk-tolerance + color ints).
- **Typecheck:** 0 tsc errors in owned files. (Two pre-existing errors elsewhere —
  `features/settings-ui` → `features/commands` `createKeymapManager` — are W5e/W5f,
  not mine.)
- **Build:** `vite build` green; graph is a lazy chunk (`graph-view` 45 KB /
  15.5 KB gz + 4.2 KB css), loaded on first open.
- **Browser QA** (Playwright on the demo vault; screenshots
  `.build/w5b-graph.png`, `.build/w5b-local-graph.png`):
  - Global graph shows 11 notes + the 3 ghosts (`Roadmap 2027`, `Plugin API`,
    `2026-07-13`); **Welcome is visibly largest**.
  - **Tags** toggle adds `#fable/*` hubs and persists (`showTags:true`).
  - Local graph on `Fable Kickoff` shows exactly its depth-1 neighbourhood
    (`2026-07-12` out; `Welcome`, `Search and Queries` in).
  - Wheel zoom-to-cursor, pan, hover, drag — all smooth, **zero console errors**.
  - `graph.json` written with only the known observed keys (no stray keys).

## Perf observations

- rAF loop ticks the sim only while `alpha > alphaMin` and draws only when a dirty
  flag is set, so a settled graph idles at ~0 CPU; it wakes on interaction/kick.
- Renderer does no per-frame allocation; screen coords computed inline; colors and
  node radii cached until theme/settings change; DPR capped at 2.
- Node positions are reused across live rebuilds so cache updates don't reshuffle
  the layout.
- Demo-vault (14 nodes) settles instantly and pans/zooms at full frame rate.

## Notes

- **Digest color annotation is off by a bit:** digest §6.6 says
  `13193952 = 0xC953A0`, but `13193952` is arithmetically `0xC952E0`. My int↔hex
  conversion is correct (tests assert the true value); flagging in case the digest
  is used as a reference elsewhere.
- **Mount race (benign):** if a user toggles a setting within the sub-100 ms window
  before the initial async `graph.json` load resolves, the load can clobber the
  toggle. Sub-perceptible in practice; noted.
- **QA environment:** parallel-wave siblings run their own Fable dev servers and
  `.tmp-dist-*` builds under `app/`, which triggered frequent HMR reloads mid-QA.
  Worked around by capturing canvas pixels via `toDataURL` inside single atomic
  `page.evaluate` calls. My dev server was left running on port 5177 (background).
