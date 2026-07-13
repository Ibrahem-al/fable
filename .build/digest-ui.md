# Fable — UI / Editor / Views Build Digest

> Build-ready reference distilled from `OBSIDIAN_SPECIFICATION.md` §6–§10 (plus §2.8–2.11, §4.8–4.10, §11.1–11.4, §14.3 for context). This document is authoritative for implementation agents; you should not need to open the original spec. Captures **what the UI does**, not how to build it.
>
> **Confidence flags** used throughout: `CONFIRMED` = verified against official Obsidian docs; `OBSERVED` = seen in real vaults, not officially documented; `UNVERIFIED` = plausible but unconfirmed. Where a filename or file-format is called a **REQUIRED INTERFACE**, Fable must reproduce it byte-compatibly to read/write real vaults.

---

## 1. Workspace Anatomy

### 1.1 Region map (desktop)

Officially named regions (per Obsidian's Workspace help page): **ribbon**, **left sidebar**, **right sidebar**, central **tab groups**, **status bar**. From the outside in:

```
┌─┬──────────────────┬─────────────────────────────────────────┬──────────────────┐
│ │  LEFT SIDEBAR    │            CENTRAL AREA (main)           │  RIGHT SIDEBAR   │
│R│ ┌──────────────┐ │ ┌───────────────────┬─────────────────┐ │ ┌──────────────┐ │
│I│ │ tab icons    │ │ │ tab | tab | + | ⌄ │ tab | tab | +|⌄ │ │ │ tab icons    │ │
│B│ ├──────────────┤ │ ├───────────────────┼─────────────────┤ │ ├──────────────┤ │
│B│ │              │ │ │ VIEW HEADER       │ VIEW HEADER     │ │ │              │ │
│O│ │ File explorer│ │ │ title  ◀ ▶  ⋯ ⧉   │ title ◀ ▶ ⋯     │ │ │ Backlinks    │ │
│N│ │ Search       │ │ ├───────────────────┼─────────────────┤ │ │ Outline      │ │
│ │ │ Bookmarks    │ │ │                   │                 │ │ │ Outgoing     │ │
│(icons)│ Tags     │ │ │   editor / graph  │  editor / canvas│ │ │ Local graph  │ │
│ │ │              │ │ │   / canvas / pdf  │                 │ │ │ Tags         │ │
│ │ └──────────────┘ │ └───────────────────┴─────────────────┘ │ └──────────────┘ │
├─┴──────────────────┴─────────────────────────────────────────┴──────────────────┤
│ STATUS BAR:  word/char count · backlink count · cursor pos · sync · plugin items │
└──────────────────────────────────────────────────────────────────────────────────┘
  ▲ collapse handles at each sidebar's inner edge; sidebar widths drag-resizable
```

### 1.2 Region behaviors

| Region | Location | Contents / behavior |
|---|---|---|
| **Ribbon** | Vertical strip on the far-left edge | Clickable action icons for commands (open Quick switcher, Graph view, command palette, Create new canvas, Manage workspace layouts, etc.). Icons added/removed by enabling features/plugins. Uses Lucide icon set. Mobile: reached via the navigation-bar ribbon menu. |
| **Left sidebar** | Between ribbon and center; collapsible | Tab-group container for side panels (File explorer, Search, Bookmarks, Tags). Splittable into multiple tab groups. |
| **Central area (`main`)** | Center | One or more tab groups holding active views (Markdown editor, Graph, Canvas, PDF, etc.). Splittable vertically/horizontally, nested arbitrarily. |
| **Right sidebar** | Right edge; collapsible | Tab-group container for contextual panels (Backlinks, Outgoing links, Outline, Tags, Local graph). Splittable. |
| **View header** | Top of each tab/view | View title; back/forward nav; **More options** (⋯) menu; view-specific icons (edit/reading toggle, "Open linked view" ⧉). |
| **Tab bar** | Top of each tab group | Row of tabs + **New tab** (+) button + tab-group options (⌄) menu. |
| **Status bar** | Bottom-right | Contextual info: word/char count, backlink count, sync status, cursor position, plugin items. |

- Each sidebar toggles open/collapsed independently via (a) the collapse icon at the sidebar's inner edge, or (b) commands **"Toggle left sidebar"** / **"Toggle right sidebar"** (CONFIRMED command names). No default hotkey bound out of the box (UNVERIFIED for any specific default key).
- Sidebar widths are drag-resizable; width + collapsed state persist with the layout.

### 1.3 The Leaf / Pane / Split tree (data model — behavioral)

The workspace is a **tree of three node types**. Field names are OBSERVED/UNVERIFIED; the *behavior* (arbitrary nesting of splits, tab groups, single-view panes) is the requirement.

| Node type | Role | Observed key fields |
|---|---|---|
| `split` | Container dividing space along one axis | `direction`: `"horizontal"` \| `"vertical"`; `children[]` |
| `tabs` | A tab group holding a set of tabs | `children[]` (each a leaf); `currentTab` (active index) |
| `leaf` | A single **pane** hosting exactly one **view** | `state.type` (view-type id); `state.state` (view data, e.g. `file`, `mode`) |

**Terminology (official):** a **tab** = a single view; a **tab group** holds ≥1 tab; **splitting** a group creates an adjacent group; a **pane/leaf** is the atomic host of one view. Three top-level trees exist: `main` (central), `left` sidebar, `right` sidebar.

**View-type ids** (`state.type`): `markdown`, `graph`, `localgraph`, `canvas`, `search`, `backlink`, `outgoing-link`, `outline`, `file-explorer`, `tag`, `bookmarks`.

### 1.4 Layout persistence — REQUIRED INTERFACE (filenames) / OBSERVED (schema)

| File | Purpose | Status |
|---|---|---|
| `.obsidian/workspace.json` | Live **desktop** layout (central + sidebar trees, active tab, recently opened files). Restored on reopen. | Filename REQUIRED; schema OBSERVED |
| `.obsidian/workspace-mobile.json` | Equivalent **mobile** layout, stored separately so desktop/mobile don't clobber each other. | Filename REQUIRED; schema OBSERVED |
| `.obsidian/workspaces.json` | Named saved layouts from the Workspaces core plugin (§1.9). | OBSERVED (path not officially stated) |

Representative `workspace.json` shape (OBSERVED — reproduce round-trip behavior, not necessarily exact keys):

```json
{
  "main": {
    "id": "root", "type": "split", "direction": "vertical",
    "children": [
      { "id": "g1", "type": "tabs", "currentTab": 0,
        "children": [
          { "id": "leaf-1", "type": "leaf",
            "state": { "type": "markdown",
                       "state": { "file": "notes.md", "mode": "source" } } }
        ] }
    ]
  },
  "left":  { "id": "left-split",  "type": "split", "direction": "horizontal",
             "width": 250, "collapsed": false, "currentTab": 0, "children": [ /* tabs -> leaf(file-explorer|search|...) */ ] },
  "right": { "id": "right-split", "type": "split", "direction": "horizontal",
             "width": 300, "collapsed": false, "currentTab": 0, "children": [ /* tabs -> leaf(backlink|outline|...) */ ] },
  "active": "leaf-1",
  "lastOpenFiles": ["notes.md", "reference.md"]
}
```

**MUST-meet behaviors regardless of schema:**
- Sidebars persist **width** and **collapsed** state.
- A markdown view persists its `mode`: `"source"` (covers both Live Preview and Source editing modes) or `"preview"` (Reading). *(Note: `mode` alone does not distinguish Live Preview from Source; that sub-mode is tracked separately/observed.)*
- Closing and reopening a vault restores the exact prior layout, including which view was active.

### 1.5 Tabs — open / close / reopen / navigate

| Action | Win/Linux | macOS | Confirmed |
|---|---|---|---|
| New tab | `Ctrl+T` | `Cmd+T` | Yes |
| Reopen recently closed tab | `Ctrl+Shift+T` | `Cmd+Shift+T` | Yes |
| Next tab | `Ctrl+Tab` | `Ctrl+Tab` | Yes |
| Previous tab | `Ctrl+Shift+Tab` | `Ctrl+Shift+Tab` | Yes |
| Go to first tab | `Ctrl+1` | `Cmd+1` | Win/Linux Yes; macOS UNVERIFIED |
| Go to tab 2–8 | `Ctrl+2…8` | `Cmd+2…8` | Win/Linux Yes; macOS UNVERIFIED |
| Go to last tab | `Ctrl+9` | `Cmd+9` | Win/Linux Yes; macOS UNVERIFIED |
| Close current tab | `Ctrl+W` | `Cmd+W` | UNVERIFIED |

- Each tab maintains **its own navigation history stack**; the view header has back/forward controls and commands **"Navigate back"** / **"Navigate forward"**.

### 1.6 Opening links into panes (modifier matrix — CONFIRMED)

Clicking an internal link with no modifier navigates within the active tab. Modifiers change destination:

| Result | Win/Linux | macOS |
|---|---|---|
| Navigate in active tab | (none) | (none) |
| Open in new tab | `Ctrl`+click (`Ctrl+Shift`+click while in Source mode) | `Cmd`+click (`Cmd+Shift`+click while in Source mode) |
| Open in new tab group (split) | `Ctrl+Alt`+click | `Cmd+Option`+click |
| Open in new window (pop-out) | `Ctrl+Alt+Shift`+click | `Cmd+Option+Shift`+click |

- **CORRECTION:** There is **no built-in "Always open in new tab" setting** (that's a community plugin). The real built-in is **"Always focus new tabs"** (Settings → Editor, default **on**): when on, new tabs get focus; when off, modifier-click/background opens don't steal focus.

### 1.7 Splitting, moving, stacking, pinning

- **Split via menu:** right-click a tab → **"Split right"** / **"Split down"** (CONFIRMED) → new adjacent tab group.
- **Split by drag:** drag a tab toward a group edge (top/bottom/left/right); a highlighted drop zone shows a new split. Dropping on the tab bar reorders/moves within the group instead.
- **Resize:** hover the border between groups until highlighted, then drag. Splits nest arbitrarily.
- **Reorder tabs:** drag horizontally in the tab bar.
- **Move between groups/sidebars:** drag a tab into another group, into a sidebar, or from a sidebar to the center — sidebar panels and central views share the same pane model.
- **Stacked tabs — CORRECTION:** menu item is **"Stack notes"** (not "Stack tabs"), via the tab-group options (⌄) menu. Tabs render as overlapping vertical spines that slide open on selection. Toggle off to restore normal tabs.
- **Pin tab:** right-click tab → **"Pin"**. Links activated from a pinned tab open in a *separate* tab instead of replacing it. **"Unpin"** restores normal behavior.
- Other tab context-menu actions: close others, close tabs to the right, move tab to new window.

### 1.8 Linked views, pop-out windows, hover preview

- **Linked views:** a view can be *linked* to a note's tab so its content follows that tab and updates in sync. Open via view header **More options → "Open linked view"**. Available (CONFIRMED): **Local graph**, **Backlinks**, **Outline**. Distinct from standalone (unlinked) sidebar tabs.
- **Pop-out (detached) windows (desktop only):** drag a tab outside the main window to spawn a new OS-level window; drag into an existing pop-out to move it there. Command exists (label UNVERIFIED, e.g. "Move current tab to new window"). Pop-outs have their own tab groups and splits. **Not available on mobile.**
- **Hover Page Preview** (Page preview core plugin, on by default): popover preview of a linked note on hover (editor, File explorer, Search, Backlinks, etc.). Default: while editing note text, preview requires holding `Ctrl`/`Cmd`; a setting can require the modifier in **all** contexts.

### 1.9 Sidebar panels (core views) & saved workspaces

| Panel | Usual sidebar | Function |
|---|---|---|
| File explorer | Left | Browse/manage vault files & folders |
| Search | Left | Full-text vault search |
| Bookmarks | Left | Saved bookmarks (files, searches, headings, blocks) |
| Tags | Left/Right | Tag list with counts |
| Backlinks | Right | Notes linking to current note |
| Outgoing links | Right | Links out of current note |
| Outline | Right | Heading hierarchy of current note |
| Graph (local) | Right | Local graph centered on current note |

- Plugins create new **tabs** by default, not new tab groups. Selecting a tab's icon switches panels. Some actions auto-reveal a panel (e.g. selecting a tag opens the Tags panel).
- Split a sidebar into multiple tab groups by dragging a tab's icon **above/below** an existing group (multiple panels visible at once). Remove a group by closing all its tabs or dragging them out.
- **Saved Workspaces** (Workspaces core plugin, **off** by default): save/switch named layouts. Ribbon icon + command **"Manage workspace layouts"**. Save under a name; **updating = saving under the same name (overwrites)**. Load/delete from the manager. Storage `.obsidian/workspaces.json` (OBSERVED).

### 1.10 Mobile differences (CONFIRMED)

| Aspect | Mobile behavior |
|---|---|
| Sidebars | Collapsed by default; open by **swiping** from edge, tapping expand icon, or toggle commands. |
| Navigation bar | Bottom bar with **tab counter** (opens tab switcher) + **ribbon menu** entry. |
| Tabs | Managed via tab-counter/switcher, not a persistent tab bar. |
| Editor toolbar | Customizable toolbar above the on-screen keyboard exposing chosen commands. |
| Layout file | `.obsidian/workspace-mobile.json`. |
| Pop-out windows | Not available. |

Same underlying tree model; simplified chrome is presentation-only.

---

## 2. Editor Modes — Precise Semantics

**Vocabulary (MUST match Obsidian):** "**Views** toggle between reading and editing; **modes** control how Markdown displays during editing." → Two **views** (Reading, Editing); inside Editing, two **modes** (Live Preview, Source). This yields **three presentations**.

| Presentation | Type | Editable? | Markdown syntax visible? |
|---|---|---|---|
| **Reading view** | View | No (read-only) | No — fully rendered |
| **Editing → Live Preview** | View + mode | Yes | Hidden **except on the active line/selection** |
| **Editing → Source mode** | View + mode | Yes | Yes — all raw Markdown always shown |

- **Reading view:** fully rendered output (headings, bold, links resolved to titles, embeds expanded, images, callouts/math/code rendered); **no raw syntax**; read-only (cannot type). Rendering pipeline is post-processed and plugin-extensible.
- **Editing view:** always in exactly one editing mode:
  - **Live Preview** — "shows formatted text inline while hiding most Markdown syntax." Markup (`**`, `#`, `- [ ]`, `[[…]]`, embeds) replaced by rendered widgets, EXCEPT on the line(s) touched by cursor/selection, where raw source is revealed for editing.
  - **Source mode** — "displays all Markdown syntax exactly as written"; nothing rendered inline. Plain, syntax-highlighted text.

**REQUIRED FACT:** Reading view is a *distinct view*. Live Preview and Source are two *modes within* the editing view, NOT separate views.

### 2.1 Live Preview rules (exact behavior — THE trickiest part of the whole clone)

When editing in Live Preview, Fable MUST:

1. **Replace inline syntax with rendered widgets on every line that is NOT "active."** Examples: `**bold**` → bold text, asterisks hidden; `# Heading` → large heading, `# ` hidden; `[[Note|Alias]]` → clickable link labelled "Alias"; `- [ ] task` → rendered checkbox; `> [!note]` → callout box; `$…$`/`$$…$$` → rendered math; `![[image.png]]` and `![](url)` → embedded image/note inline; fenced code → highlighted code block; tables → rendered tables.
2. **Reveal raw source on the active line/selection.** When the cursor enters a span of formatted content (or a selection covers it), the underlying Markdown for that line/block becomes visible and editable. Moving the cursor away re-collapses it to the rendered widget. **This "reveal on cursor" is the defining difference between Live Preview and Reading view.**
3. **Render block-level embeds, images, callouts, and math inline** (matching Reading view output) while keeping surrounding text editable.

Source mode does none of this — it always shows literal characters (useful for editing frontmatter, complex tables, HTML, exact character control).

> **Builder trap:** the reveal unit is the **line/block containing the cursor or selection**, not the whole document and not a single character. Rendered widgets and raw text coexist in the same scrollable buffer; the cursor's position drives which spans are "source" vs "widget" on every cursor move and edit. This is the single hardest behavior to replicate faithfully. (Obsidian implements this on CodeMirror 6 via editor extensions/decorations — an interface fact for plugin compat, not a required engine choice.)

### 2.2 Mode/view switching — REQUIRED entry points

| Action | Mechanism |
|---|---|
| Toggle Reading ↔ Editing (current note) | Hotkey **`Ctrl/Cmd+E`**; command **"Toggle reading view"**; view-switcher icon (upper-right of note); interactive editing-mode item in the status bar |
| Switch Live Preview ↔ Source | Command **"Toggle Live Preview/Source mode"**; view-switcher icon; status-bar mode indicator |
| Open editing + reading side-by-side | Hold `Ctrl/Cmd` and click the view-switcher icon (opens a linked split showing both simultaneously) |

- `Ctrl/Cmd+E` is the primary confirmed shortcut. The view/mode toggle is **per-note (per-tab)**: switching one open note doesn't change others, and persists for that tab while it stays open.

### 2.3 Global defaults (Settings → Editor)

| Setting | Options | Default |
|---|---|---|
| **Default view for new tabs** | Editing view / Reading view | Editing view |
| **Default editing mode** | Live Preview / Source mode | Live Preview |

- Per-tab overrides (via any 2.2 toggle) persist for that tab's lifetime.
- UNVERIFIED labels/defaults: an "Always focus new tabs" toggle and "Show editing mode in status bar" toggle (may exist; exact labels/defaults unconfirmed).
- **Per-note override:** core does **NOT** expose a YAML key to force view/mode per note (`cssclasses` affects styling only). Reliable core mechanism = the manual per-tab toggle. A frontmatter override would be a labeled extension, not Obsidian-standard. (UNVERIFIED that any core key exists.)

### 2.4 Editor affordances Fable MUST replicate (Settings → Editor)

**Auto-pairing / typography**
- **Auto-pair brackets** (default on): typing `(` `[` `{` inserts the closing char; typing over a selection wraps it; typing the closing char when already next skips over it; backspacing an empty pair deletes both.
- **Auto-pair Markdown syntax** (default on): same wrap/skip for `*` `_` `` ` `` and quotes.

**Lists & checkboxes**
- **List continuation:** `Enter` at end of a list item → new item of same type (ordered lists auto-increment). `Enter` on an *empty* item ends the list (removes marker).
- **Smart lists** (default on): auto-manages indentation/placement/renumbering on add/remove/reorder.
- **Indent/outdent:** `Tab` indents/nests current or selected item(s); `Shift+Tab` outdents. Works on multi-line selections.
- **Soft line break in a list item:** `Shift+Enter` — line break without a new item or numbering disruption.
- **Checkbox toggle by click:** clicking a rendered checkbox toggles `- [ ]` ↔ `- [x]` in both Reading view and Live Preview, writing back to Markdown.

**Folding**
- **Fold heading** (on): fold content under a heading via the collapse icon.
- **Fold indent** (on): fold indented sections (lists).
- Fold/unfold by the collapse arrow on hover at the left of a heading/indented block; folded sections show a persistent arrow. Fold state persists per note. Commands (names UNVERIFIED): "Fold all headings and lists", "Unfold all…", "Fold more", "Fold less".

**Paste**
- **URL over a text selection** → wraps selection as `[selected text](pasted-url)`.
- **Rich text / HTML** → converted to Markdown when **"Convert pasted HTML to Markdown"** is on (default on).
- **Paste as plain text:** `Ctrl/Cmd+Shift+V`.
- **Paste/drag an image or file** → saved into the vault's attachment folder; an embed (`![[image.png]]` or `![](path)` per link settings) inserted at the cursor.

**Other**
- **Spellcheck** (on) + **Spellcheck languages**; misspellings underlined, right-click → corrections.
- **Readable line length** (on): constrains editor text column width.
- **Strict line breaks** (off): when on, a single newline is not a line break in reading view (CommonMark hard-break rules).
- **Show line numbers** (default UNVERIFIED, believed off); **Show indentation guides** (default UNVERIFIED, believed on); **Right-to-left (RTL)** (off); **Indent using tabs** (on; off → spaces); **Tab indent size** (believed 4, UNVERIFIED).
- **Properties in document:** show frontmatter as rendered properties panel / raw YAML / hidden.
- **Vim key bindings** (off): modal editing when enabled.

**Programmatic surface (interface fact):** the editor is **line/character-addressable** — positions as `{ line, ch }`, ranges as `{ from, to }` — exposed to plugins (get/replace/insert text, selections, cursor, transactions). This is a coordinate-shape compatibility fact, not an engine prescription.

---

## 3. File Explorer

Core plugin (`file-explorer`, on by default). Renders the vault's folder/file tree in the **left sidebar**.

### 3.1 Tree & display
- Shows Markdown notes plus known attachment/file types per vault settings (images, audio, video, PDF, `.canvas`, `.base`).
- Folders expand/collapse. No dedicated config file beyond app-level layout state.

### 3.2 CRUD operations
| Operation | Behavior / side-effects |
|---|---|
| **Create note** | Writes a new UTF-8 `.md` file; defaults to an "Untitled" name; filename = note title. |
| **Create folder** | Creates a real directory on disk. |
| **Rename note** | Renames the file on disk. MUST update internal links in other notes pointing to it when **"Automatically update internal links"** (Settings → Files and links) is on; metadata index refreshed. |
| **Move note/folder** | Moves file/dir on disk (drag-and-drop). Internal links updated per the same setting. Relative attachment links MAY be adjusted per settings. |
| **Delete note/folder** | Per the configured "Deleted files" option (§3.4). |

- **External file operations** (done by other apps) produce the same index/UI updates but do **NOT** trigger internal-link auto-update (Obsidian didn't initiate the rename).

### 3.3 Sort options
Sort by **name**, **modified time**, or **created time**; each **ascending or descending** (6 combinations, matching Search's sort dropdown menu labels).

### 3.4 Deleted-files handling (Settings → Files and links → Deleted files)
| Option | Behavior |
|---|---|
| **Move to system trash** | OS recycle bin/trash. **Documented default.** |
| **Move to Obsidian trash (`.trash`)** | Hidden `.trash` folder at vault root; it's a normal vault folder (synced/backed up). Restoring recreates the original relative path (creating intermediate folders). |
| **Permanently delete** | Immediate, unrecoverable. |
- Platform-sensitive: "Move to system trash" is reported to be ignored/fall back on some platforms/versions (Windows, Android, historically Linux).

### 3.5 Context menu & drag-drop
- **Right-click context menu** includes: create note, create folder, rename, delete, move, and **"New canvas"** (right-click a folder). Full item list not exhaustively enumerated in the spec — treat the above as the CONFIRMED core; plugins add items via the `file-menu` event.
- **Drag-and-drop:** move files/folders within the tree; drag a note onto a Canvas → creates a file card; drag a folder onto a Canvas → one card per contained file; drag a note into the editor → inserts a link/embed.

---

## 4. Search

Global Search is a core plugin (`global-search`, on by default). Open with **"Search: Search in all files"** (`Ctrl+Shift+F` / `Cmd+Shift+F`) or the left-sidebar search tab. Operates over the **metadata cache** (§9). Covers **note content AND Canvas content**; excluded-files patterns omitted.

**Case sensitivity:** case-**insensitive by default**. A **Match case** toggle (icon in the search bar) makes the whole query case-sensitive; `match-case:` / `ignore-case:` override per-term.

### 4.1 Terms, phrases, boolean grammar — REQUIRED
| Construct | Syntax | Meaning | Example |
|---|---|---|---|
| Plain terms | `word` | Each bare word must appear; multiple words **AND**-ed | `meeting work` |
| Exact phrase | `"..."` | Match quoted phrase literally | `"star wars"` |
| Escaped quote | `\"` | Literal quote inside a phrase | `"they said \"hi\""` |
| OR | `OR` | Either side matches | `meeting OR work` |
| NOT | `-` | Exclude the following term/group | `meeting -work` |
| Grouping | `( ... )` | Parenthesize sub-expressions | `meeting (work OR meetup) personal` |
| Negated group | `-( ... )` | Exclude a whole group | `meeting -(work meetup)` |

**Precedence:** whitespace = **AND**; `OR` combines the expressions on either side; `-` negates the immediately-following term or `(...)`; parentheses set explicit precedence and nest. Example: `meeting work OR meetup personal` = *(meeting AND work)* OR *(meetup AND personal)*.

### 4.2 Scoped operators — REQUIRED
Form `operator:argument`; argument may be a bare word, quoted phrase, regex, or parenthesized **nested query** (e.g. `task:(call OR email)`).

| Operator | Purpose | Example |
|---|---|---|
| `file:` | Text in the **file name** | `file:.jpg`, `file:202209` |
| `path:` | Text in the **file path** | `path:"Daily notes/2022-07"` |
| `content:` | **Content only** (excludes name/path) | `content:"happy cat"` |
| `match-case:` | Case-**sensitive** for this term | `match-case:HappyCat` |
| `ignore-case:` | Case-**insensitive** for this term | `ignore-case:ikea` |
| `tag:` | Match a **tag** (frontmatter or inline `#tag`); include `#`; ignores tags in code blocks | `tag:#work` |
| `line:(...)` | All terms on **the same line** | `line:(mix flour)` |
| `block:(...)` | All terms in **the same block** (parses Markdown; slower) | `block:(dog cat)` |
| `section:(...)` | All terms in **the same section** (under one heading) | `section:(dog cat)` |
| `task:` | Within a **task** line (any state) | `task:call` |
| `task-todo:` | Within an **incomplete** task `- [ ]` | `task-todo:call` |
| `task-done:` | Within a **completed** task `- [x]` | `task-done:call` |

**Properties search (square brackets) — REQUIRED:**
| Form | Meaning | Example |
|---|---|---|
| `[property]` | Has the property (any value) | `[aliases]` |
| `[property:value]` | Equals value | `[status:Draft]` |
| `[property:null]` | Present but empty | `[aliases:null]` |
| Value OR | Either value | `[status:Draft OR Published]` |
| Numeric compare | `<` / `>` on numeric values | `[duration:<5]`, `[duration:>5]` |

Property queries support sub-queries (parentheses, `OR`, exact match, regex). The bracket form is authoritative.

### 4.3 Regular expressions — REQUIRED
Wrap in forward slashes: `/pattern/`. **JavaScript-flavored** regex. Combinable with operators:
```
/\d{4}-\d{2}-\d{2}/          ISO-8601-style dates
path:/\d{4}-\d{2}-\d{2}/     dated paths
file:/^\d/                   file names starting with a digit
```
- UNVERIFIED: whether trailing JS flags (`/pattern/i`) are honored; case is instead controlled by the Match case toggle / `match-case:` / `ignore-case:`.

**Combined example:** `tag:#project (path:"Work/" OR path:"Clients/") -task-done: content:"due"`

### 4.4 Results UI — REQUIRED
- **Grouped by file:** each file group collapsible/expandable.
- **Context snippets:** each match shows surrounding text with the query highlighted. **"Show more context"** expands surrounding lines; **"Collapse results"** toggles context vs file-only rows.
- **Match count** shown in the pane.
- **Sort order** dropdown: `File name (A to Z)`, `File name (Z to A)`, `Modified time (new to old)`, `Modified time (old to new)`, `Created time (new to old)`, `Created time (old to new)`.
- **"Copy search results"** (three-dot menu) → a Markdown list of matching files/links.
- **"Explain search term"** (gear toggle) → renders a breakdown of how the query parsed (debugging precedence).
- Clicking a result opens the file and scrolls to the match.
- Results can be **bookmarked**.
- **Search history:** the spec does not document a dedicated history list for global search (treat as UNVERIFIED/absent in core). *(Command palette has recent-commands; Quick switcher shows recent notes — those are the confirmed "recency" surfaces.)*

### 4.5 Embedded search / query blocks — REQUIRED EXTERNAL FORMAT
A note can embed a **live** search rendered inline in Reading view (and Live Preview) via a fenced block with language `query`:
````markdown
```query
tag:#todo -task-done:
```
````
- Same grammar/operators as the global pane (phrases, boolean, all scoped operators, property brackets, regex, nested queries).
- Updates **live** as the vault changes.
- **Platform note:** Obsidian **Publish does NOT render** embedded search results.

### 4.6 In-note find & replace — REQUIRED
| Command | Default hotkey | Behavior |
|---|---|---|
| Search current file | `Ctrl+F` / `Cmd+F` | In-editor find bar scoped to the note; highlights matches; cycle with `Enter`/arrows. |
| Replace current file | `Ctrl+H` / `Cmd+H` | Find-and-replace in the note; "Replace" and "Replace all". |
- UNVERIFIED: macOS default for Replace varies by build. In-editor find supports case sensitivity and (where enabled) regex within the file.

---

## 5. Quick Switcher & Command Palette

### 5.1 Quick Switcher (`switcher` core plugin)
Modal overlay for opening notes by name. Open: **"Open quick switcher"**, `Ctrl+O` (`Cmd+O`); also ribbon / mobile plus icon.

| Action | Behavior |
|---|---|
| Type text | Fuzzy-match against each note's **name (basename)** and its **aliases** (`aliases` frontmatter). Prompt: "Type to search for a note by name or alias." |
| Empty query | Shows **most recently opened notes**. |
| `↑` / `↓` | Move highlight. |
| `Enter` | Open highlighted note. **If no note matches, `Enter` creates a new note with that name and opens it.** |
| `Shift+Enter` | **Force-create** a new note with the exact typed name, even when similarly-named notes exist. |
| `Ctrl+Enter` (`Cmd+Enter`) | Open the selected note in a **new tab**. |

- **Excluded files** (Settings → Files and links) are **deprioritized** (pushed to the bottom), not hidden.
- **Performance:** full ranking algorithm, but **switches to a simpler algorithm at ≥10,000 items** (version-sensitive threshold).
- **Heading/block jump — clarification:** the **core** switcher searches **files only** — it does NOT jump to a heading/block. Within-note heading navigation is via the Outline plugin and via `[[Note#Heading]]` / `[[Note#^blockId]]` autocompletion in links. `#`/`^` prefix heading-mode switching is a community "Switcher++" feature — treat as UNVERIFIED for the bundled plugin.
- Settings include restricting to existing files only and enabling attachment search.

### 5.2 Command Palette (`command-palette` core plugin)
Modal running any registered command (core or plugin) by fuzzy name. Open: **"Open command palette"**, `Ctrl+P` (`Cmd+P`).

- **Fuzzy matching:** partial letters/initials work — e.g. `scf` matches **S**ave **c**urrent **f**ile. `↑`/`↓` move, `Enter` runs.
- **Recent commands** (as of v1.8.3): recently used commands appear at the top when the query is empty. While filtering, fuzzy matching applies and shorter/closer names beat recency.
- **Pinned commands** (Settings → Command palette): **"New pinned command"** → choose a command → `Enter`. Pinned commands stay at the top permanently. Unpin via the cross icon.
- Each command shows its assigned hotkey. Any command may instead be bound to a global hotkey (Settings → Hotkeys).
- **Only commands valid in the active context are shown/executable.**

### 5.3 Slash commands (`slash-command` core plugin, on)
Typing `/` in the editor opens an inline command menu at the cursor for inserting/executing commands (headings, callouts, templates, etc.) without leaving the keyboard. Continue typing after `/` to filter.

---

## 6. Graph View (Global & Local)

Core plugin (`graph`, on by default; disableable at Settings → Core plugins → Graph view). Force-directed visualization of the vault's link graph. Two variants — **global** (whole vault) and **local** (neighborhood of the active note) — share the same engine, interaction model, and (nearly) the same settings panel.

> Official docs describe UI labels/behaviors but do **NOT** publish default numeric values and do **NOT** document the `graph.json` schema. §6.6 field names/examples are OBSERVED and labeled UNVERIFIED-AGAINST-OFFICIAL-DOCS. §9 (Graph) is the spec's only **Medium-confidence** section — treat finer details as fidelity-sensitive.

### 6.1 Data model
| Element | Meaning |
|---|---|
| **Node (circle)** | One note (Markdown file) by default. Optionally also **tags**, **attachments** (non-Markdown files), and **unresolved / "ghost" references** (a `[[wikilink]]` whose target doesn't exist yet). |
| **Edge (line)** | An internal link between two nodes. Directional (source → target); drawn with/without arrowhead. |
| **Orphan** | A note with no edges (no links in or out). Toggleable. |
| **Node radius** | Scales with the note's reference count (more references → larger), further scaled by the **Node size** multiplier. |

Built from the vault's resolved link index. Wikilinks, Markdown links, and embeds contribute edges; when **Tags** is on, tag nodes and their links appear. Unresolved references appear as ghost nodes unless **Existing files only** is on. Excluded-files-pattern files don't appear.

### 6.2 Opening
| Action | Effect |
|---|---|
| Ribbon **"Open graph view"** | Global graph. |
| Command **"Graph view: Open graph view"** | Global graph (new tab or focus existing). |
| Command **"Graph view: Open local graph"** | Local graph for the active note. |

Either view can be moved to sidebar/split like any leaf. Local graph re-centers on the active note as focus changes.

### 6.3 Interaction model (identical for both)
| Input | Behavior |
|---|---|
| Scroll wheel / `+` `-` keys | Zoom in/out. |
| Drag empty canvas / arrow keys | Pan (`Shift`+arrows accelerates). |
| Hover a node | Highlights it + directly-connected neighbors; non-neighbors dim. |
| Click a node | Opens the note (standard nav modifiers open new tab/split). |
| Drag a node | Repositions; simulation reflows. |
| Right-click a node | Context menu of note actions. |
| Settings/filter icon | Toggles the settings overlay (contains **Restore default settings**). |

Node **labels** fade in/out with zoom per the **Text fade threshold**; far zoom hides labels, zooming in reveals them.

### 6.4 Settings panel — four collapsible groups (state persisted)
**Filters**
| Control | Effect |
|---|---|
| **Search files** | Search-query text box (full Obsidian syntax: `path:`, `tag:`, `file:`, `line:`, `OR`, `-`, quotes). Only matching nodes show; empty = everything. |
| **Tags** | Show tag nodes. |
| **Attachments** | Show attachment (non-Markdown) nodes. |
| **Existing files only** | Hide unresolved/ghost references. |
| **Orphans** | Show/hide notes with no links. |

**Groups (color groups):** assign colors to nodes matching a query. **New group** → type query → pick color. Each group is a `{query, color}` pair; a node matching a group is painted that color. When a node matches multiple groups, one color takes precedence (exact rule UNVERIFIED — first vs last match).

**Display**
| Control | Effect |
|---|---|
| **Arrows** | Directional arrowheads (source → target). |
| **Text fade threshold** | Zoom at which labels fade in/out (can be negative). |
| **Node size** | Multiplier for all node radii. |
| **Link thickness** | Multiplier for edge widths. |
| **Animate** | Time-lapse: notes/attachments appear in chronological creation order (play/stop control). |

**Forces (physics)**
| Control | Effect |
|---|---|
| **Center force** | Pull toward center; higher = more compact/circular. |
| **Repel force** | Node push-apart strength; higher = more spread out. |
| **Link force** | Link tension (rubber-band); higher = tighter clusters. |
| **Link distance** | Target resting length of links. |

### 6.5 Local graph — additional controls
- **Depth** slider: hops from the active note. **1** = direct neighbors; **2** = + their neighbors; **N** = one more hop each level.
- **Incoming links** toggle: include notes linking *to* the active note (backlinks).
- **Outgoing links** toggle: include notes the active note links *out* to.
- **CORRECTION:** the controls are two separate **Incoming/Outgoing links** toggles (an earlier draft's combined "Neighbor links" is wrong).
- Re-centers on whichever note is active.

### 6.6 Persistence — `.obsidian/graph.json` (REQUIRED filename / OBSERVED schema, ILLUSTRATIVE values)
Global graph settings save here (single global preset). A clone wanting file-level compat SHOULD read/write it.

```json
{
  "collapse-filter": false,
  "search": "path:\"Projects\" -tag:#archive",
  "showTags": true,
  "showAttachments": false,
  "hideUnresolved": false,
  "showOrphans": true,
  "collapse-color-groups": true,
  "colorGroups": [ { "query": "tag:#idea", "color": { "a": 1, "rgb": 13193952 } } ],
  "collapse-display": false,
  "showArrow": false,
  "textFadeMultiplier": 0.2,
  "nodeSizeMultiplier": 0.817073170731707,
  "lineSizeMultiplier": 1,
  "collapse-forces": false,
  "centerStrength": 0.518713248970312,
  "repelStrength": 10,
  "linkStrength": 1,
  "linkDistance": 250,
  "scale": 0.1166089157945747,
  "close": true
}
```

Field reference (OBSERVED names): `collapse-filter`/`collapse-color-groups`/`collapse-display`/`collapse-forces` (bool, panel-group collapsed) · `search` (string filter) · `showTags`/`showAttachments`/`showOrphans` (bool) · `hideUnresolved` (bool = "Existing files only") · `colorGroups` (array of `{query, color:{a:0–1, rgb:24-bit decimal int}}`; e.g. `13193952` = `0xC953A0`) · `showArrow` (bool) · `textFadeMultiplier`/`nodeSizeMultiplier`/`lineSizeMultiplier`/`centerStrength`/`repelStrength`/`linkStrength`/`linkDistance` (numbers) · `scale` (persisted zoom) · `close` (bool, overlay closed).

**Persistence behaviors:**
- Running app prefers in-memory config over on-disk edits; manual `graph.json` edits apply reliably only after reload (UNVERIFIED).
- **Local graph settings are NOT in `graph.json`** — transient per-view state; a new local graph tends to start from defaults (UNVERIFIED).
- Core provides a **single global preset** (no multiple named presets). **Node positions are NOT persisted** — layout re-simulates on open (UNVERIFIED).

### 6.7 Performance & platform
- Live physics; cost scales with node/edge counts. Large vaults settle/pan slowly. Mitigate via the Search filter, hiding Attachments/Tags/Orphans, "Existing files only", or the local graph with small depth. Increase Repel force / Link distance to spread dense graphs.
- Available on desktop and mobile (same core behavior; touch gestures replace mouse/keyboard). `graph.json` format identical across platforms.

---

## 7. Canvas + JSON Canvas Format

Core plugin (`canvas`, on by default). Infinite, pannable/zoomable board for spatial arrangement of notes, media, web pages, free text, and connections. Each canvas = one `.canvas` file (open, MIT-licensed **JSON Canvas** format, jsoncanvas.org). Canvases are ordinary vault files → indexed, searched, linkable, embeddable (`![[My canvas.canvas]]`), synced like `.md`. Opening a `.canvas` MUST render the board, not raw JSON.

### 7.1 Creating
| Method | Action |
|---|---|
| Command palette | **"Canvas: Create new canvas"** |
| File Explorer | Right-click a folder → **"New canvas"** |
| Ribbon | **"Create new canvas"** icon |
Default name `Untitled.canvas` (numeric suffix on collision) in the default new-file location.

### 7.2 Node (card) kinds — map directly to the four JSON Canvas `type` values
1. **Text cards** (`type:"text"`) — free Markdown NOT referencing a vault file. Create by **double-clicking empty canvas** (quickest) or the blank-file icon in the bottom bar. Render Markdown/links/embeds/code like a note body. Right-click → **"Convert to file…"** promotes to a real note. **Text-only cards do NOT appear in Backlinks/graph** of referenced notes unless converted.
2. **File / note cards** (`type:"file"`) — embed of an existing vault file. Add by dragging a note from File Explorer (or outside), the document icon, or right-click. Dragging a **folder** adds each contained file as its own card. **Media** (image/audio/video/PDF) and unrecognized types are also `file` nodes, rendered inline. Right-click → **"Swap file"** repoints it. Optional `subpath` targets a heading/block.
3. **Link / web-page cards** (`type:"link"`) — embedded live web page. Add via right-click → **"Add web page"** + URL, or drag a URL from a browser. `Ctrl/Cmd+click` opens the URL in the system browser.
4. **Group nodes** (`type:"group"`) — labeled rectangle containing the cards within its bounds. Create empty via right-click → **"Create group"**, or select cards → right-click → **"Create group"** (wraps selection). Moving a group moves contained cards. Rename by double-clicking the label + `Enter`. Optional background image + fit style.

**Inline editing:** double-click a text/note card (or right-click → **"Edit"**) to edit inline; `Escape` or click-out exits. Note-card edits write through to the `.md`. For edges, right-click → **"Go to target"** / **"Go to source"**.

### 7.3 Manipulation & navigation (canvas hotkeys)
| Operation | Interaction |
|---|---|
| Select one card | Click |
| Marquee select | Drag a box over empty canvas |
| Add/remove from selection | `Shift+click` |
| Select all | `Ctrl/Cmd+A` |
| Move | Drag; `Shift+drag` locks to one axis |
| Duplicate | `Alt/Option+drag` |
| Resize | Drag edge/corner; `Shift+drag` preserves aspect ratio |
| Disable snapping | Hold `Space` while dragging/resizing |
| Delete | `Backspace`/`Delete` or right-click → **"Delete"** |
| Pan | `Space+drag`, middle-mouse drag, or scroll (`Shift+scroll` = horizontal) |
| Zoom | `Ctrl/Cmd+scroll` or `Space+scroll` |
| Zoom to fit all | `Shift+1` |
| Zoom to selection | `Shift+2` |

- A **`?` help icon** (top-right) MUST display the full canvas-shortcut list.
- Selecting cards shows a floating **selection controls** toolbar with **"Set color"** and (for edges) arrowhead-style + label controls.

### 7.4 Edges
Create by hovering a card edge until a filled circle appears, then dragging to a target card. Dragging to empty canvas + releasing creates a new connected card at the loose end. An edge attaches to a **specific side** (`top`/`right`/`bottom`/`left`). Edges carry:
- **Directional arrowheads** on either end (`arrow`/`none`); default: target (`to`) end = arrow, source (`from`) end = none. Both on = double-arrow; both off = plain line.
- **Optional label** (double-click the line).
- **Optional color** (same palette as cards).

Disconnect by hovering the line until endpoint circles appear, drag an endpoint off the card. Delete via right-click → **"Remove"** or `Backspace`/`Delete`. Reattach by dragging an endpoint to a different card.

### 7.5 Colors
Cards, groups, edges share one mechanism: select → selection controls → **"Set color"**. Palette = **6 numbered presets** + a **custom** picker. Presets stored as strings `"1"`–`"6"`; custom as hex (`"#FF5500"`).

| Value | Meaning | Value | Meaning |
|---|---|---|---|
| `"1"` | red | `"4"` | green |
| `"2"` | orange | `"5"` | cyan |
| `"3"` | yellow | `"6"` | purple |

Exact RGB left to app/theme by the spec; Fable SHOULD map to red/orange/yellow/green/cyan/purple.

### 7.6 REQUIRED EXTERNAL FORMAT — `.canvas` (JSON Canvas 1.0) schema
`.canvas` files MUST be valid JSON Canvas 1.0. Plain-text JSON, diff-friendly.

**Top-level** — two optional arrays: `{ "nodes": [], "edges": [] }`

**Generic node attributes (all types):**
| Field | Type | Req. | Notes |
|---|---|---|---|
| `id` | string | yes | Unique within file |
| `type` | string | yes | `text`\|`file`\|`link`\|`group` |
| `x` | integer | yes | X position, px |
| `y` | integer | yes | Y position, px |
| `width` | integer | yes | px |
| `height` | integer | yes | px |
| `color` | canvasColor | no | See below |

**Z-index / draw order:** nodes render in **array order — first node drawn below all others, last node drawn on top.**

**Type-specific fields:**
| type | Extra fields |
|---|---|
| `text` | `text` (string, **required**) — Markdown |
| `file` | `file` (string, **required**) — vault-relative path; `subpath` (string, optional) — heading/block ref beginning with `#` |
| `link` | `url` (string, **required**) |
| `group` | `label` (string, optional); `background` (string, optional) — image path; `backgroundStyle` (string, optional) — `cover`\|`ratio`\|`repeat` |

**Edge object:**
| Field | Type | Req. | Notes / default |
|---|---|---|---|
| `id` | string | yes | Unique within file |
| `fromNode` | string | yes | Source node `id` |
| `fromSide` | string | no | `top`\|`right`\|`bottom`\|`left` |
| `fromEnd` | string | no | `none`\|`arrow`; **default `none`** |
| `toNode` | string | yes | Target node `id` |
| `toSide` | string | no | `top`\|`right`\|`bottom`\|`left` |
| `toEnd` | string | no | `none`\|`arrow`; **default `arrow`** |
| `color` | canvasColor | no | See below |
| `label` | string | no | Edge caption |

**`canvasColor`:** either a hex string (`"#FF0000"`) OR a preset string `"1"`–`"6"`.

**Concrete example:**
```json
{
  "nodes": [
    { "id": "a1b2c3d4", "type": "text", "x": -260, "y": -120, "width": 250, "height": 120,
      "color": "4", "text": "# Project idea\nSpatial notes with **Canvas**." },
    { "id": "e5f6g7h8", "type": "file", "x": 120, "y": -120, "width": 400, "height": 300,
      "file": "Notes/Research.md", "subpath": "#Findings" },
    { "id": "i9j0k1l2", "type": "link", "x": 120, "y": 240, "width": 400, "height": 300,
      "url": "https://jsoncanvas.org" },
    { "id": "grp-001", "type": "group", "x": -300, "y": -180, "width": 900, "height": 760,
      "label": "Phase 1", "color": "#8844ff" }
  ],
  "edges": [
    { "id": "edge-1", "fromNode": "a1b2c3d4", "fromSide": "right",
      "toNode": "e5f6g7h8", "toSide": "left", "toEnd": "arrow", "color": "2", "label": "supports" }
  ]
}
```

**Interop:** MUST read/write §7.6 exactly (field names, allowed values, defaults, draw order). **Unknown/extra fields SHOULD be preserved on round-trip** (format is extensible). Board is desktop + mobile; web-page card rendering depends on platform's remote-embed ability.

---

## 8. Default Hotkey Table

All hotkeys are user-remappable (Settings → Hotkeys); bindings persist to `.obsidian/hotkeys.json` (REQUIRED filename). macOS substitutes `Cmd` for `Ctrl` unless noted. Plugin command objects carry an optional `hotkeys` array; modifier tokens are `"Mod"` (Cmd/Ctrl), `"Ctrl"`, `"Meta"`, `"Alt"`, `"Shift"`.

| Action | Win/Linux | macOS | Confidence |
|---|---|---|---|
| **Editor / views** | | | |
| Toggle reading ↔ editing view | `Ctrl+E` | `Cmd+E` | CONFIRMED |
| Toggle Live Preview ↔ Source | (via command/icon; no default key noted) | — | UNVERIFIED key |
| Open editing + reading side-by-side | `Ctrl`+click view-switcher icon | `Cmd`+click | CONFIRMED |
| Paste as plain text | `Ctrl+Shift+V` | `Cmd+Shift+V` | CONFIRMED |
| Indent / nest list item | `Tab` | `Tab` | CONFIRMED |
| Outdent list item | `Shift+Tab` | `Shift+Tab` | CONFIRMED |
| Soft line break in list item | `Shift+Enter` | `Shift+Enter` | CONFIRMED |
| **Tabs / navigation** | | | |
| New tab | `Ctrl+T` | `Cmd+T` | CONFIRMED |
| Reopen closed tab | `Ctrl+Shift+T` | `Cmd+Shift+T` | CONFIRMED |
| Next / previous tab | `Ctrl+Tab` / `Ctrl+Shift+Tab` | same | CONFIRMED |
| Go to tab 1–8 / last | `Ctrl+1…8` / `Ctrl+9` | `Cmd+1…8` / `Cmd+9` | Win/Linux CONFIRMED; macOS UNVERIFIED |
| Close current tab | `Ctrl+W` | `Cmd+W` | UNVERIFIED |
| Toggle left / right sidebar | (commands; no default key) | — | UNVERIFIED key |
| **Search / navigation modals** | | | |
| Open quick switcher | `Ctrl+O` | `Cmd+O` | CONFIRMED |
| Open command palette | `Ctrl+P` | `Cmd+P` | CONFIRMED |
| Search in all files | `Ctrl+Shift+F` | `Cmd+Shift+F` | CONFIRMED |
| Search current file (find) | `Ctrl+F` | `Cmd+F` | CONFIRMED |
| Replace current file | `Ctrl+H` | `Cmd+H` | CONFIRMED (macOS UNVERIFIED) |
| Quick switcher: open in new tab | `Ctrl+Enter` | `Cmd+Enter` | CONFIRMED |
| Quick switcher: force-create note | `Shift+Enter` | `Shift+Enter` | CONFIRMED |
| **Graph** | | | |
| Zoom / pan | scroll or `+`/`-` / drag or arrows (`Shift`=faster) | same | CONFIRMED |
| **Canvas** | | | |
| Select all | `Ctrl+A` | `Cmd+A` | CONFIRMED |
| Duplicate (drag) | `Alt+drag` | `Option+drag` | CONFIRMED |
| Lock axis (drag) | `Shift+drag` | same | CONFIRMED |
| Disable snapping | hold `Space` | same | CONFIRMED |
| Pan | `Space+drag` / middle-drag / scroll | same | CONFIRMED |
| Zoom | `Ctrl+scroll` / `Space+scroll` | `Cmd+scroll` | CONFIRMED |
| Zoom to fit all / selection | `Shift+1` / `Shift+2` | same | CONFIRMED |
| Delete card/edge | `Backspace`/`Delete` | same | CONFIRMED |

---

## 9. Metadata Cache (cross-cutting dependency)

Search, Quick switcher, Backlinks, Outgoing links, Graph, Outline, and embedded queries **all read from one in-memory metadata cache** — a projection of the filesystem (not authoritative), rebuilt/updated as files change (incl. external edits). Per file it tracks: **links** (outgoing, and by inversion backlinks/unlinked mentions), **embeds**, **tags** (inline + frontmatter), **headings**, **blocks** (`^blockid`), **frontmatter/properties** (+ inferred types), **list items / tasks** with checkbox state, **sections**.

Consequences: `tag:`, `[property…]`, `task*:`, `section:`, `block:`, `line:` resolve against this structured index (results reflect parsed structure, not plain text). Cache updates on change; new edits appear once reindexed. Excluded files are down-ranked in the switcher and omitted from search. Obsidian persists the cache client-side (IndexedDB) for fast startup; it's disposable/reconstructable. **Fable MUST keep the index consistent with live FS changes including external edits.**

**Backlinks pane** distinguishes **Linked mentions** (actual `[[…]]`/embeds) from **Unlinked mentions** (the note's name/alias as raw text, with a **Link** action to convert; aliased → `[[Note|alias]]`). Display options: Collapse results, Show more context, Change sort order, Show search filter. Commands: `Show backlinks`, `Open backlinks for the current note`, `Toggle backlinks in document`. **Outgoing links** pane = inverse (all links from the note, resolved + unresolved; links in code blocks excluded from the Links section).

---

## 10. P0 / P1 / P2 Scoping (v1 replica recommendation)

Priorities are my recommendation for a recognizable, usable v1 that reads/writes real vaults. **P0** = ship-blocking core identity; **P1** = defining features that make it "Obsidian"; **P2** = polish / advanced / compatibility niceties.

| Feature | Priority | Rationale |
|---|---|---|
| Workspace shell: ribbon, both sidebars (collapsible/resizable), central tab groups, view header, status bar | **P0** | The frame everything lives in. |
| Tabs: new/close/reopen, switch, per-tab history back/forward | **P0** | Baseline navigation. |
| Splits (split right/down), nested split tree | **P0** | Core to multi-pane workflows. |
| Layout persistence (`workspace.json` round-trip: width, collapsed, active, mode) | **P0** | Reopening MUST restore state. |
| Editor: Reading view + Source mode | **P0** | Two of three presentations; simplest to get right. |
| Editor: **Live Preview** (reveal-on-cursor) | **P0** | The signature editing experience; hardest — budget accordingly. |
| Mode/view toggles (`Ctrl/Cmd+E`, view-switcher icon, status-bar indicator) | **P0** | Users expect instant switching. |
| Editor affordances: auto-pair, list continuation, indent/outdent, checkbox click, paste image→attachment+embed | **P0** | Table-stakes authoring. |
| File explorer: tree, CRUD, drag-drop move, context menu, sort | **P0** | Primary file management. |
| Deleted-files handling (system trash / `.trash` / permanent) | **P0** | Data safety. |
| Search: plain/AND/OR/`-`/quotes/`()` + `tag:`/`path:`/`file:`/`content:`, grouped results w/ snippets, sort | **P0** | Core find. |
| Quick switcher: fuzzy name+alias, recent-on-empty, create-on-Enter | **P0** | Fastest nav path. |
| Command palette: fuzzy commands, run on Enter, show hotkey | **P0** | Keyboard-first control. |
| Backlinks + Outline panes | **P0** | Core linked-thought value. |
| Metadata cache consistent with live FS (incl. external edits) | **P0** | Underpins search/graph/backlinks. |
| Core default hotkeys (§8 CONFIRMED set) + remap UI (`hotkeys.json`) | **P0** | Muscle memory. |
| **Graph view** (global + local, filters, basic forces) | **P1** | Iconic but non-blocking for day-1 usability. |
| **Canvas + JSON Canvas read/write** (text/file/link/group nodes, edges, 6 colors) | **P1** | Signature feature; format compat is REQUIRED once shipped. |
| Full search operators: `line:`/`block:`/`section:`/`task*:`/`match-case`/`ignore-case`, property brackets, `/regex/` | **P1** | Power search; extends P0 engine. |
| Embedded `query` blocks (live) | **P1** | Depends on search engine. |
| Linked views, pinned tabs, "Always focus new tabs" | **P1** | Workflow refinement. |
| Pop-out windows (desktop) | **P1** | Multi-monitor; complex. |
| Hover page preview | **P1** | Expected but not core. |
| In-note find & replace (`Ctrl+F`/`Ctrl+H`) | **P1** | Editing convenience. |
| Folding, spellcheck, readable line length, slash commands | **P1** | Editor polish. |
| Sort options everywhere, "Copy/Explain search results" | **P1** | Refinement. |
| Saved workspaces plugin | **P2** | Niche. |
| Stacked tabs ("Stack notes") | **P2** | Niche display mode. |
| Graph: color groups, Animate time-lapse, physics fine-tuning, `graph.json` compat | **P2** | Advanced; graph is Medium-confidence in spec. |
| Canvas: web-page (`link`) cards, group background images | **P2** | Advanced/platform-dependent. |
| Vim key bindings | **P2** | Opt-in minority. |
| Mobile UI (swipe sidebars, nav bar, editor toolbar, `workspace-mobile.json`) | **P2** | Separate platform effort. |
| Per-term `match-case:`/`ignore-case:`, regex flag handling | **P2** | Edge refinement (regex flags UNVERIFIED). |

---

## 11. UNVERIFIED Items In Scope (double-check before relying)

**Editor (§2):**
- "Always focus new tabs" and "Show editing mode in status bar" toggle labels/defaults.
- Fold command names ("Fold all headings and lists", etc.).
- The version where paste-URL-over-selection became native (draft claimed v1.11).
- Defaults: "Show line numbers" (believed off), "Show indentation guides" (believed on), "Tab indent size" (believed 4).
- No confirmed core YAML key to force per-note view/mode (any such override = extension).
- `workspace.json` markdown `mode` field distinguishing Live Preview vs Source is not cleanly separable from the `"source"` value alone.

**Workspace (§1):**
- Internal schemas of `workspace.json` / `workspace-mobile.json` / `workspaces.json` (OBSERVED, not documented).
- No default hotkey for sidebar-toggle commands.
- `Ctrl+W` close-tab and macOS `Cmd+1…9` tab jumps (not shown on Tabs page).
- Pop-out "Move current tab to new window" exact command label.
- Page preview per-context toggle labels.
- Note-tab **More options → Open local graph / Open graph view** menu entries (plausible, unconfirmed).

**Search / switcher (§4–5):**
- Whether trailing JS regex flags (`/pat/i`) are honored by the search parser.
- macOS default for "Replace current file".
- The 10,000-item switcher-algorithm threshold is version-sensitive.
- `#`/`^` heading/block-mode switching in the *core* switcher (that's a community Switcher++ feature).
- No documented dedicated **search history** list in core global search.

**Graph (§6) — spec's only Medium-confidence section:**
- All `graph.json` field names (OBSERVED) and ALL numeric values (ILLUSTRATIVE, not documented defaults).
- Color-group precedence when a node matches multiple groups (first vs last match).
- Whether manual `graph.json` edits apply before app reload.
- Local-graph settings persistence (appears transient; starts from defaults).
- No multiple named graph presets in core; node positions not persisted (re-simulated on open).

**Canvas (§7):**
- Exact rendered RGB of the 6 color presets (left to app/theme by the JSON Canvas spec).

**File explorer (§3):**
- The full enumerated context-menu item list is not exhaustively documented in the spec (core items confirmed; assume plugins extend via `file-menu`).
- "Move to system trash" is platform/version-sensitive (may fall back on Windows/Android/Linux).

**Core-plugin defaults (§11 of spec):** the exact per-plugin enabled/disabled split is UNVERIFIED and version-sensitive; the "Default" column in the roster reflects commonly-observed state only.
