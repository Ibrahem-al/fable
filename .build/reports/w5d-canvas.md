# W5d — Canvas (JSON Canvas 1.0 board)

**Status:** complete. 0 tsc errors in owned files · 22/22 canvas vitest green (+ the scaffold's canvas round-trip in `core.test.ts` still green) · full `vite build` green · browser-verified against the real `Fable Board.canvas` fixture (screenshot: `.build/w5d-canvas.png`).

**Owner surface:** `app/src/features/canvas/**` only. No edits to `core/types.ts`, integrator files, or any sibling module. No new deps. No `npm install`.

## Owned files

| File | Role |
|---|---|
| `canvas-format.ts` | JSON Canvas 1.0 parse/serialize (scaffold DONE — left byte-identical; extended only by USING it). Round-trip law: unknown keys preserved at every level, 2-space + trailing newline, array order = z-order. |
| `board.ts` | PURE, unit-tested engine: geometry (`nodeRect`/`rectsIntersect`/`nodesBBox`), viewport transforms (`screenToBoard`/`zoomAbout`/`fitViewport`), z-ordered hit-testing (`hitTestNode`, cards beat groups), marquee, group membership (`groupMembers`/`movingSet`), edge side-resolution + curved bezier routing (`autoSides`/`resolveEdge`/`bezierPath`/`arrowPoints`), resize math (`applyResize`), `UndoStack`, order-preserving `cloneCanvas`, and order-preserving mutations (`moveNodes`/`resizeNode`/`setColor`/`add*`/`removeElements` (edge-cascade)/`patch*`/`duplicateNodes`) + node/edge factories. |
| `canvas-view.tsx` | The registered `canvas` view: pan/zoom world layer, selection, drag/resize/duplicate, edge-drag creation, text/label editing, color + selection toolbars, creation toolbar, help panel, debounced save, live external-change reflection, undo/redo. |
| `cards.tsx` | Node renderers: text (markdown via `app.renderer`), file (embed via `app.renderer` + open-on-click header), link (URL card, no iframe), group (labeled container); 8 resize handles + 4 edge ports (counter-scaled). |
| `edges.tsx` | SVG edge overlay (curved paths, arrowheads honoring `fromEnd`/`toEnd` defaults, fat hit-path, pending edge) + HTML edge labels (double-click to edit). |
| `index.ts` | Registers the `canvas` view + `canvas:new-file` command; imports `canvas.css`. |
| `canvas.css` | All styles; consumes only `styles/tokens.css` vars (incl. `--canvas-color-1..6`). |
| `__tests__/board.test.ts` | 22 unit tests: round-trip incl. unknown keys, move-only-x/y diff, geometry/hit-testing, marquee, groups, edge sides+routing, resize, mutations, `UndoStack`. |

## Implemented (per MODULES.md §W5d + digest-ui §7)

- **Registered `.canvas` view** — workspace routes `.canvas` → `canvas` (state `{file}`); board renders, never raw JSON. `parseCanvas`/`serializeCanvas` are the only I/O.
- **Nodes:** text = markdown through the shared reading renderer (`app.renderer`); file = the vault file embedded read-only via `![[path#subpath]]` (so notes transclude — subpath sections included — and images/media resolve) with a header that opens the file (modifier matrix → new tab/split); link = a static URL card (hostname title + clickable link, no live iframe); group = labeled container drawn behind its members.
- **Edges:** explicit or auto-resolved side anchors, curved cubic-bezier routing leaving each side perpendicular, arrowheads honoring the spec ends defaults (`from` none / `to` arrow), editable labels; a fat invisible hit-path makes them clickable.
- **Pan/zoom:** space+drag, middle-drag, wheel-pan (shift = horizontal); ctrl/cmd-wheel + space-wheel zoom about the cursor; zoom in/out/fit controls; zoom-to-fit (Shift+1) and zoom-to-selection (Shift+2); auto-fit on first open.
- **Selection:** click, shift-click toggle, rubber-band marquee (cards by intersection, groups when fully enclosed); edges click/shift-click.
- **Move/resize/z-order:** drag moves the selection; **a group drag carries its member cards**; shift locks an axis; 8 resize handles on a single selection; nodes paint in array order (draw order per spec).
- **Create:** double-click empty canvas → text node (opens its editor); toolbar for text / web (link) / group; **drag a note (or folder) from the File Explorer → file card(s)** via the `text/plain` path the explorer sets (folder → one card per contained file); edge-drag onto empty canvas → a new connected text card.
- **Edit in place:** double-click a text card → editor; double-click a group label / edge line → inline editor. **Text-card editor is a plain textarea with markdown re-rendered on blur** — no CM6 seam is exposed to features (MODULES gives features only `app.renderer`/`app.getActiveEditor`, neither of which mounts an editable CM6 into an arbitrary element), so per the mandate's fallback I used a textarea (Esc cancels, Cmd/Ctrl+Enter commits, plain Enter = newline).
- **Colors:** selection toolbar with the 6 presets (`--canvas-color-N`) + a native custom picker + clear, applied to nodes and edges.
- **Delete / duplicate / undo-redo:** Delete/Backspace (edges touching a deleted node cascade away); Alt+drag or Ctrl/Cmd+D duplicate (interior edges cloned with fresh ids); in-memory snapshot `UndoStack` (Ctrl/Cmd+Z / Shift+Z / Y), one entry per gesture.
- **Save:** debounced (600 ms) `serializeCanvas` → `vault.modify`, guarded so our own write echoing back through `modify` is ignored. Mutations spread existing objects, so **unknown fields survive and a move touches only x/y**.
- **Live external change:** subscribes to `vault.on('modify')` for the canvas file and re-parses when the change wasn't ours; file cards also re-render when their embedded note changes.
- **`canvas:new-file`:** creates `Untitled.canvas` (numeric-suffix dedupe) next to the active file (else root) with a valid empty `{nodes:[],edges:[]}` document and opens it — valid in real Obsidian.
- **Help:** `?` control lists the full shortcut set.

## Deferred (and why)

- **Web (`link`) cards are static, not live iframes** — explicitly allowed ("no live iframe required"); most sites block framing and it's a web-build/CSP concern. `Ctrl/Cmd+click`/click opens the URL in a new browser tab.
- **File card via a picker button** — the toolbar creates text/link/group; file cards come from File-Explorer drag (the sanctioned drop contract) or edge-drop. A modal file picker is deferred to avoid new modal infra; drag covers the primary flow.
- **Group background image (`background`/`backgroundStyle`)** — P2 in the spec; the fields are preserved on round-trip but not rendered.
- **`Convert to file` / `Swap file` / `Add web page` context-menu items** — right-click currently suppresses the browser menu; a full canvas context menu is a nice-to-have deferred to W6. All the underlying ops exist as toolbar/keyboard actions.
- **Aspect-ratio-locked resize (Shift) & snapping toggle (Space)** — resize honors a min size; proportional lock/snapping are polish, deferred.

## Integrator requests

**None.** The frozen contract was sufficient: the `canvas` view id + `canvas:new-file` command id are already wired; the File-Explorer `text/plain` drag payload and `--canvas-color-N` tokens already exist; `app.renderer` covers text + file rendering. No new types, tokens, icons, or deps.

Minor future-nice-to-haves (not blocking, no action needed now): a workspace way to pass the right-clicked folder into `canvas:new-file` (today it lands next to the active file/root), and — if canvas ever needs a true in-place CM6 editor — a renderer/editor factory feature could mount one (the textarea is a faithful stand-in until then).

## Verification

- **Unit (node vitest):** `board.test.ts` 22/22 — round-trip preserves unknown keys + exact key order; a move produces a diff of only `"x"`/`"y"`; hit-testing yields cards over groups; `autoSides`/`resolveEdge` anchor on borders; `UndoStack` undo/redo + redo-branch-clear; `duplicateNodes` clones interior edges with fresh ids. The scaffold's `core.test.ts` canvas round-trip stays green.
- **Type/build:** 0 tsc errors in owned files; full `npx vite build` green (my modules bundle into `index-*.js`).
- **Browser (real components + real `FableMarkdownRenderer` + `MemoryVaultAdapter`, actual `Fable Board.canvas`):**
  - Renders **exactly 5 nodes (group + text + 2 file + link) and 2 edges**, correct preset colors (idea=purple/6, kickoff=green/4, spec=cyan/5), group contains the cards, the `#Decisions` subpath card renders only that section, edge labels "starts at"/"decided in" show.
  - **Round-trip law confirmed live:** dragging the text card wrote back a `.canvas` whose diff was **only the `x` and `y` lines**; edges + the other 4 nodes stayed byte-identical; `text`/`color` preserved; trailing newline intact.
  - **Undo** restored the moved card's `x` to `-340`; **edge-drag** from the link card's right port onto a file card created `{fromNode:card-spec, fromSide:right, toNode:card-core, toSide:left}` with a generated id and a rendered arrowhead.
  - Screenshot: `.build/w5d-canvas.png`.
