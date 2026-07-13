# Digest — Ecosystem (Core Plugins · Plugin API · Theming/CSS · Settings · Services)

**Source:** `OBSIDIAN_SPECIFICATION.md` §11, §12, §14, §15, §16 (+ §2.3–2.5, §4.8–4.10, §6.4–6.6, §7.11–7.12, §5.2, Appendix A/B).
**Scope of this digest:** the extensibility, customization, settings, and commercial surfaces of Obsidian, digested into a build-ready reference for Fable v1.
**Priority key:** P0 = required for a credible v1 local-vault replica · P1 = important, ships shortly after core · P2 = advanced / niche / out-of-v1-scope. Ratings are aligned to `ORCHESTRATION.md`'s stated scope philosophy so the fleet stays consistent.

> Note on "REQUIRED EXTERNAL FORMAT": any on-disk filename, JSON shape, manifest field, CSS class, or property name below is a **compatibility contract** — Fable must match it byte-for-byte to read/write real Obsidian vaults. These are not tech-stack choices. JS API *names* are only a hard interface if binary plugin compatibility is a goal; otherwise treat §14 as a capability contract.

---

## 1. Core Plugins Inventory

Obsidian ships **30 core plugins** (first-party, bundled, individually toggleable at **Settings → Core plugins**; cannot be uninstalled or updated separately — only enabled/disabled). Disabling a plugin removes its commands, ribbon icons, sidebar/tab views, and editor behavior; re-enabling restores them.

### 1.1 Persistence contract (REQUIRED EXTERNAL FORMAT)

- Enabled set stored in `<vault>/.obsidian/core-plugins.json`. **Two shapes exist** — Fable MUST read both:
  - **Legacy:** JSON array of enabled internal ids only, e.g. `["file-explorer","global-search","switcher","graph","backlink",...]`.
  - **Current (prefer when writing):** JSON object map `{"<id>": true|false, ...}`.
- Per-plugin settings live in dedicated files in `.obsidian/`: `graph.json`, `daily-notes.json`, `templates.json`, `bookmarks.json`, `workspaces.json`, `zk-prefixer.json`, `command-palette.json`, etc. (present only when non-default). File Recovery snapshots are **not** in the vault (see below).
- **Confirmed internal ids** (for `core-plugins.json` compat): `file-explorer`, `global-search`, `switcher`, `graph`, `backlink`, `canvas`, `outgoing-link`, `tag-pane`, `page-preview`, `templates`, `note-composer`, `command-palette`, `editor-status` (word count/status-bar), `bookmarks`, `outline`, `word-count`, `slides`, `file-recovery`. **Inferred/UNVERIFIED ids:** `daily-notes`, `zk-prefixer`, `random`, `audio-recorder`, `workspaces`, `properties`, `footnote`, `sync`, `publish`, `webviewer`, `markdown-importer`/`format-importer`, `bases`, `slash-command`.
- The exact default enabled/disabled split is **not officially published** ("some are disabled by default"). The Default column below is observed/UNVERIFIED and version-sensitive — make it configurable.

### 1.2 Core-plugin catalog (with v1 priority)

| # | Plugin (id) | Default | Purpose | Key behaviors | Settings | v1 |
|---|---|---|---|---|---|---|
| 1 | File explorer (`file-explorer`) | On | Vault folder/file tree in left sidebar | Create/rename/move (drag-drop)/delete; right-click context menu; sort by name/mtime/ctime asc/desc; shows notes + known attachments | (layout state only; no dedicated file) | **P0** |
| 2 | Search (`global-search`) | On | Full-text vault search, left sidebar | Boolean AND(default)/OR/`-`neg/`()`group/`"phrase"`/`/regex/`/`[prop:op]`; typed operators (`file: path: content: match-case: ignore-case: tag: line: block: section: task: task-todo: task-done:`); embeddable as query block; bookmarkable | Explain search term; Collapse results; Show more context; sort order | **P0** |
| 3 | Quick switcher (`switcher`) | On | Modal fuzzy jump to notes (`Ctrl/Cmd+O`) | Fuzzy filename match; create note if no match; open link/heading | Restrict to existing files; enable attachment search | **P0** |
| 4 | Graph view (`graph`) | On | Whole-vault node/edge visualization (+ Local graph, right sidebar) | Nodes=notes, edges=links; node size ∝ inbound refs; Local graph depth slider | 4 groups: Filters (tags/attachments/existing-only/orphans/search), Groups (color by query), Display (arrows/text-fade/node-size/link-thickness/animate), Forces (center/repel/link/link-distance). Persists `graph.json` | **P0** |
| 5 | Backlinks (`backlink`) | On | Incoming references to active note | **Linked mentions** (actual links) vs **Unlinked mentions** (raw title/alias text → convertible to link, yields `[[Note\|alias]]`); Excluded files hidden from unlinked; sidebar or appended in-note | Backlink in document (auto in-doc); Collapse results; Show more context; sort; Show search filter | **P0** |
| 6 | Outgoing links (`outgoing-link`) | On | References **from** active note, right sidebar | Links (resolved+unresolved; code-block links excluded); Unlinked mentions (code-block mentions still linkable); Excluded files omitted | (display options) | **P1** |
| 7 | Tags view (`tag-pane`) | On | All vault tags + counts, right sidebar | Click → `tag:` search; nested `parent/child` | — | **P0** |
| 8 | Page preview (`page-preview`) | On | Hover popover preview of linked note | Previews on hover across editor/reading/File explorer/Search/Backlinks; while editing requires `Ctrl/Cmd`+hover; option to require modifier everywhere | Require-modifier toggle; per-source toggles (labels UNVERIFIED) | **P1** |
| 9 | Note composer (`note-composer`) | Off | Split/merge notes with **automatic link updates** | *Merge with another file* (Enter=append, Shift+Enter=prepend, Cmd/Ctrl+Enter=new note); *Extract current selection* → new/existing note | Ask before merging; template; extracted-link behavior (link/embed/nothing). Vars `{{content}} {{fromTitle}} {{newTitle}} {{date:FORMAT}}` | **P2** |
| 10 | Templates (`templates`) | Off | Insert reusable snippet at cursor w/ variable substitution | *Insert template* (fuzzy chooser), *Insert current date*, *Insert current time*. Vars `{{title}} {{date}} {{time}}` + inline `{{date:FMT}}` override; unknown vars untouched | Template folder location; Date format (`YYYY-MM-DD`); Time format (`HH:mm`) | **P1** |
| 11 | Unique note creator (`zk-prefixer`) | Off | Zettelkasten timestamp-id note | Default id `YYYYMMDDHHmm` → `202401010945.md`; collision → next available timestamp; ribbon + command | New file name format; New file location; Template file location (last two labels UNVERIFIED) | **P2** |
| 12 | Daily notes (`daily-notes`) | On | Create/open one note per calendar day | *Open today's* (`daily-notes:goto`, also ribbon "Open today's daily note", Lucide `calendar`): opens if exists (no re-template), else creates+templates; *Open previous/next* (goto-prev/next; unreliable with foldered formats); date-typed properties render as links to daily note | Date format (`YYYY-MM-DD`, `/` nests subfolders); New file location; Template file location. Persists `daily-notes.json`. (**No** core "open on startup" toggle) | **P1** |
| 13 | Command palette (`command-palette`) | On | Modal of all commands (`Ctrl/Cmd+P`) | Fuzzy search; shows hotkeys; Enter executes; pin frequent commands | Pinned commands (New pinned command / unpin) | **P0** |
| 14 | Slash commands (`slash-command`) | On | In-editor `/` menu at cursor | Type `/` → inline command menu (headings, callouts, templates…); continue typing to filter | — | **P2** |
| 15 | Bookmarks (`bookmarks`) | On | Quick-access shortcuts (replaces "Starred") | Bookmark files/folders/searches/graphs/headings/blocks/links/urls; rename; organize into drag-drop groups; Bookmarks tab | Persists `bookmarks.json` (`items[]` with `type` file/folder/search/graph/heading/block/url/group — exact key set UNVERIFIED). Old Starred used `starred.json` | **P1** |
| 16 | Outline (`outline`) | On | TOC from active note headings, right sidebar | Click heading → scroll | — | **P1** |
| 17 | Word count (`word-count`/`editor-status`) | On | Status-bar word/char count | Shows selection counts when selecting | — | **P2** (trivial to build) |
| 18 | Properties view (`properties`) | On | Active-note frontmatter properties + vault-wide "All properties" | Editing writes YAML frontmatter | — | **P0** |
| 19 | Footnotes view (`footnote`) | On | List of footnotes in active note, right sidebar | — | — | **P2** |
| 20 | Canvas (`canvas`) | On | Infinite spatial canvas → `.canvas` JSON | Text cards, embedded files, groups, typed edges (full detail in spec §10) | — | **P1** |
| 21 | Bases (`bases`) | On | Database views (table/cards/list) over note properties | Query/filter/sort by properties → `.base` files; introduced v1.9; **newest, evolving** | per-view/per-column config | **P2** |
| 22 | Slides (`slides`) | Off | Presentation from a note | Slides split by `---` on its own line (blank line before/after); nav arrows/keys/Space; Esc exits; renders standard Markdown | — | **P2** |
| 23 | Random note (`random`) | Off | Open a random vault note | — | — | **P2** |
| 24 | Audio recorder (`audio-recorder`) | Off | Record mic audio → embed in active note | Ribbon "Start/stop recording" (Lucide `mic`); on stop saves attachment + embeds `![[…]]` at note end; removing embed ≠ deleting file; desktop **and** mobile | **No** documented settings; output extension/codec **UNVERIFIED** | **P2** |
| 25 | Workspaces (`workspaces`) | Off | Save/restore whole app layouts | Save (name; same name overwrites), Load, Delete; ribbon/command "Manage workspace layouts" | Persists `workspaces.json` (observed) | **P2** |
| 26 | File recovery (`file-recovery`) | On | Local content snapshots / version history | Auto-snapshots `.md` + `.canvas` only; restore via version-history modal; snapshots stored **outside vault** in global config keyed by absolute path → **device-local, never sync** | Snapshot interval (min 5 min); Snapshot history retention (7 days) | **P1** |
| 27 | Format converter (`format-importer`) | Off | One-time bulk import/modernize | Roam `#tag`/`#[[tag]]`→`[[tag]]`, `^^hl^^`→`==hl==`, `{{[[TODO]]}}`→`[ ]`; Bear `::hl::`→`==hl==`; Zettelkasten `[[UID]]`→`[[UID Name]]`; property updates (aliases→list, tags→list, `cssclass`→`cssclasses`, v1.9.3+); ribbon/command, Start conversion | select conversions to run | **P2** |
| 28 | Web viewer (`webviewer`) | Off (desktop only) | In-app browser tabs | Reader mode (Readability); Save page to vault; ad-blocking on by default (EasyList); **not** a primary-browser replacement; plugins have full cookie access; **desktop only** | Save destination folder (Settings → Web viewer) | **P2** |
| 29 | Sync (`sync`) | Off | Client for paid Obsidian Sync service | E2E-encrypted multi-device sync (see §5) | Sync settings once remote vault connected | **P2 / OUT** |
| 30 | Publish (`publish`) | Off | Client for paid Obsidian Publish service | *Publish changes* interface to push selected notes (see §5) | — | **P2 / OUT** |

**v1 P0 core-plugin set:** File explorer · Search · Quick switcher · Command palette · Backlinks · Tags view · Graph view · Properties view. (Plus the non-plugin P0s: live-preview editor, wikilinks+autocomplete, themes/settings/hotkeys.)

---

## 2. Community Plugin API Surface (§14)

Two extension classes: **core plugins** (above; toggled, not installed) and **community plugins** (third-party code installed into the vault — the public extensibility surface). This is the compatibility target if Fable ever wants to run real Obsidian plugins; for "equivalent extensibility" treat it as a capability contract.

### 2.1 On-disk layout (REQUIRED EXTERNAL FORMAT) — **P1 to design for, P2 to fully ship**

```
<vault>/.obsidian/plugins/<plugin-id>/
├── manifest.json   (REQUIRED — metadata)
├── main.js         (REQUIRED — CommonJS bundle; default export = plugin class)
├── styles.css      (OPTIONAL — injected on load)
└── data.json       (OPTIONAL — persisted settings)
```

- Config dir is normally `.obsidian` but **user-configurable** — resolve the plugins folder relative to the configured config dir, don't hard-code.
- Folder name conventionally == `id`, but authoritative id is `manifest.json.id`.
- `main.js` must be a single self-contained bundle (all deps bundled), loaded as CommonJS, **default export is the plugin class**.
- Enabled ids listed in `<vault>/.obsidian/community-plugins.json` (JSON **array** of id strings). Folder present but id absent = installed-but-disabled.

### 2.2 `manifest.json` schema (REQUIRED EXTERNAL FORMAT)

| Field | Type | Req | Rules |
|---|---|---|---|
| `id` | string | Yes | Unique; **only lowercase letters + hyphens**; MUST NOT contain `obsidian`; MUST NOT end with `plugin`. |
| `name` | string | Yes | Display name. |
| `version` | string | Yes | SemVer exactly `x.y.z`; on distribution == GitHub release tag (bare, **not** `v`-prefixed). |
| `minAppVersion` | string | Yes | Minimum app version to load. |
| `description` | string | Yes | Short description. |
| `author` | string | Yes | Author name. |
| `isDesktopOnly` | boolean | Yes | `true` if it uses Node/Electron APIs (won't load on mobile). |
| `authorUrl` | string | No | Author site. |
| `fundingUrl` | string \| object | No | URL or `{label: url}` map; drives the funding "heart" affordance. |

(Loader MUST enforce the hard `id` rules; name-policy rules — English/Basic Latin, no emoji, no gratuitous "Obsidian"/"Plugin" — are review-time policy. Themes reuse the common subset: `name, version, minAppVersion, author, authorUrl, fundingUrl`.)

### 2.3 Lifecycle (capability contract) — P2

Entry class extends `Plugin` (which extends a `Component` lifecycle base). Members (names confirmed against the TS API):

- **Properties:** `app` (root `App` handle), `manifest` (`PluginManifest`).
- **Overrides:** `onload()` (register everything here; may be async), `onunload()` (release non-auto-registered resources), `onUserEnable()` (first-enable setup only), `onExternalSettingsChange()` (optional; fires when `data.json` changes on disk, e.g. via Sync).
- **Data:** `loadData()` → parsed `data.json` (or null); `saveData(data)` → writes it.
- **Register pattern (auto-teardown on unload):** `register(cb)`, `registerEvent(ref)`, `registerDomEvent(el,type,cb)`, `registerInterval(id)`, `addChild(component)`. **Rule:** anything acquired via a `register*`/`add*` method is auto-torn-down on unload; anything else must be released manually in `onunload()`.
- **Commands:** `addCommand(cmd)` / `removeCommand(id)`.

### 2.4 Host capabilities the API exposes (hang off `app.*` or plugin registration) — P2 detail

- **Vault** (`app.vault`): `read`/`cachedRead`/`readBinary`; `create`/`createBinary`/`createFolder`; `modify`; `process(file, fn)` (atomic RMW, preferred); `rename`; `delete`/`trash`; `getFileByPath`/`getAbstractFileByPath`; `getFiles`/`getMarkdownFiles`; low-level `vault.adapter`; events `vault.on("create"|"modify"|"delete"|"rename")`. Objects: `TFile` (`path/name/basename/extension/stat`), `TFolder`, base `TAbstractFile`.
- **Workspace** (`app.workspace`): `getLeaf/getLeftLeaf/getRightLeaf`; `leaf.openFile`/`openLinkText`; `leaf.setViewState({type,state})`; `getLeavesOfType`; `iterateAllLeaves`; `leaf.detach`; `getActiveFile`/`activeEditor`/`getActiveViewOfType`; `revealLeaf`; events `file-open`/`active-leaf-change`/`layout-change`/`onLayoutReady`. **Custom views:** `registerView(type, (leaf)=>new MyView(leaf))`, view subclasses `ItemView`/`View` (`getViewType/getDisplayText/getIcon/onOpen/onClose`, build UI in `contentEl`). Don't hold long-lived view refs; query via `getLeavesOfType`. **Deferred views** (v1.7.2+): leaf views start as lightweight placeholders — `instanceof`-check `leaf.view` before use; `await leaf.loadIfDeferred()` to force construction (guard with `requireApiVersion('1.7.2')`).
- **Metadata cache** (`app.metadataCache`): `getFileCache(file)`→`CachedMetadata`; `getCache(path)`; `resolvedLinks` (`{[src]:{[dest]:count}}`); `unresolvedLinks`; `getFirstLinkpathDest`; `getBacklinksForFile`; events `changed`/`resolved`/`deleted`. `CachedMetadata` exposes `frontmatter, links, embeds, tags, headings, blocks, sections, listItems` (each with source offsets).
- **Commands** (`plugin.addCommand`): fields `id`, `name`, optional `hotkeys[]`, and exactly one callback form — `callback` / `checkCallback(checking)` / `editorCallback(editor,ctx)` / `editorCheckCallback`. Modifiers: `"Mod"` (Cmd/Ctrl), `"Ctrl"`, `"Meta"`, `"Alt"`, `"Shift"`.
- **UI surfaces:** `addRibbonIcon(icon,title,cb)`; `addStatusBarItem()`; `addSettingTab(new T(app,this))` (extends `PluginSettingTab`, rows built via `Setting` builder); context menus via `Menu` + `workspace.on("file-menu"|"editor-menu")`; `new Notice(msg,timeout?)`; dialogs `Modal`/`SuggestModal`/`FuzzySuggestModal`; `registerEditorSuggest(...)`. Icons = Lucide names; `addIcon(name,svg)` for custom.
- **Editor extensions (Live Preview):** `registerEditorExtension([...])` — **"an Obsidian editor extension is the same thing as a CodeMirror 6 extension"** (ViewPlugin, StateField, decorations, widgets, facets). Equivalent capability = "host lets extensions add live decorations/widgets/state to the editing surface, applied incrementally as the doc changes."
- **Markdown post-processors (Reading view):** `registerMarkdownPostProcessor(fn, sortOrder?)`; `registerMarkdownCodeBlockProcessor(lang, fn)`. Context: `MarkdownPostProcessorContext` (`sourcePath`, `frontmatter`, `getSectionInfo`). (Editor extensions change Live Preview; post-processors change Reading view.)
- **Programmatic render:** `MarkdownRenderer.render(app, md, el, sourcePath, component)` (older `renderMarkdown` deprecated).
- **CORS-free HTTP:** `requestUrl(request)` — fetch-like, routed through host (no CORS). Params `url`(req)/`method`/`headers`/`body`/`contentType`/`throw`; returns `RequestUrlResponse` (`status/headers/text/json/arrayBuffer`). Exact param set + `throw` default **UNVERIFIED**.
- **Persistence:** `loadData`/`saveData` ↔ `.obsidian/plugins/<id>/data.json`.

### 2.5 Distribution & security (§14.4) — informs Fable's marketplace story (P2)

- Registry = GitHub repo `obsidianmd/obsidian-releases`, master list `community-plugins.json` (entries `id/name/author/description/repo`). Submission: public repo w/ valid manifest on HEAD → GitHub release tagged == version (bare) attaching `manifest.json`+`main.js`(+`styles.css`) as assets → PR to the list → automated validation + human review. Thereafter users update directly from the plugin's GitHub releases in-app.
- In-app flow: Settings → Community plugins → Browse → Install → Enable; Installed plugins have per-plugin gear/hotkeys/heart(funding, if set)/trash/toggle.
- **Restricted Mode** (formerly Safe Mode): community plugins **disabled by default**; user must explicitly turn off Restricted Mode; host shows a third-party-code trust warning. **Fable MUST default to restricted and require informed opt-in before running any third-party code.**
- Updates are **manual** (Check for updates → Update all/individually).
- Beta channel = **BRAT** community plugin (paste GitHub repo path; fetches release assets into `.obsidian/plugins/<id>/`).

### 2.6 Platform capability differences (§14.5)

| Aspect | Desktop | Mobile (iOS/Android) |
|---|---|---|
| Runtime | Full + Node.js/Electron/OS APIs | Browser sandbox: no Node, no direct FS, no child_process, no native OS |
| File access | Node `fs` + Vault API | Vault API / `vault.adapter` only |
| `isDesktopOnly:true` | Loads | **Hidden/does not load** |
| Networking | `requestUrl` + Node | `requestUrl` only |

Plugins touching Node/Electron/OS **must** set `isDesktopOnly:true`; host must refuse to load them on mobile. Platform detection: `Platform.isMobile/isDesktop/isDesktopApp/isIosApp/isAndroidApp`.

---

## 3. Theming, Appearance & CSS System (§15)

**Foundational rule:** Obsidian's entire presentation is CSS-driven. Themes and snippets are **pure CSS, no scripting** — anything needing logic must be a plugin. The stable customization API is the **documented CSS custom properties ("design tokens")**, NOT internal selectors/DOM structure (those aren't a stable API). Fable MUST expose an equivalent token contract, light/dark scoping, folder-based theme + snippet formats, and the `cssclasses` property.

### 3.1 Light/dark scoping (REQUIRED EXTERNAL FORMAT) — **P0**

- App root always carries exactly one of `.theme-light` / `.theme-dark` (from Base color scheme). `Adapt to system` switches it live on OS preference change.
- Tokens are defined at root and **overridden per mode** by scoping to those classes; components consume `var(--token)`, never hard-coded colors. Overriding one variable re-colors everything referencing it ("eliminates complex CSS selectors"). Cascade resolves overrides: snippets/themes beat defaults; later equal-specificity rules win.

```css
.theme-dark  { --background-primary:#18004F; --background-secondary:#220070; }
.theme-light { --background-primary:#ECE4FF; --background-secondary:#D9C9FF; }
.some-panel  { background-color: var(--background-secondary); }
```

### 3.2 CSS-variable contract (REQUIRED) — **P0 for the token set, P1 for full breadth**

Hundreds of variables, organized into **six confirmed categories** (Fable must mirror these groupings; names below are the design-token API):

| Category | Sub-groups (confirmed) | Example tokens |
|---|---|---|
| **Foundations** | Borders, Colors, Cursor, Icons, Layers, Radiuses, Spacing, Typography | `--background-primary/-secondary`, `--text-normal/-muted/-faint/-accent`, `--interactive-accent`, `--radius-s/m/l`, `--size-4-2` |
| **Components** | Button, Checkbox, Color input, Dialog, Dragging, Indentation guides, Modal, Multi-select, Navigation, Popover, Slider, Tabs, Text input, Toggle | `--interactive-normal/-hover`, `--modal-background`, `--tab-background-active`, `--toggle-thumb-color` |
| **Editor** | Block, Blockquote, Callout, Code, Embed, File, Footnote, Headings, Horizontal rule, Inline title, Link, List, Properties, Table, Tag | `--h1-color/-size`, `--code-background`, `--blockquote-border-color`, `--callout-border-width`, `--list-indent`, `--table-border-color`, `--tag-background` |
| **Plugins** | Canvas, File explorer, Graph, Search | `--canvas-background`, `--nav-item-color`, `--graph-line`, `--search-result-background` |
| **Window** | Divider, Ribbon, Scrollbar, Status bar, Window frame, Workspace | `--divider-color`, `--ribbon-background`, `--scrollbar-thumb-bg`, `--status-bar-background`, `--titlebar-background` |
| **Obsidian Publish** | Site fonts/header/navigation/components/sidebars/pages | `--publish-*` (out of v1 scope) |

Naming convention: `--<domain>-<role>[-<variant>]`. **Accent color** is exposed as HSL components `--accent-h/-s/-l`, composed into `--interactive-accent` and related, so the user's chosen accent flows everywhere. Plugins should build UI from these same tokens to auto-match the theme.

### 3.3 Theme package format (REQUIRED EXTERNAL FORMAT) — **P1**

```
.obsidian/themes/<Theme Name>/
  manifest.json   (name,version,minAppVersion,author,authorUrl?,fundingUrl?)
  theme.css       (the stylesheet, CSS only, applied globally when active)
```

- **Theme folder name MUST exactly equal `manifest.json.name`.** Name **cannot** be changed after community submission and **may not contain the word "Theme"**. `minAppVersion` gates install/enable.
- Distribution: Settings → Appearance → Themes → Manage (community browser) → Install and use (downloads folder into `.obsidian/themes/`, applies immediately). Stop using this theme → reverts to built-in default. Switching re-applies live, no restart. A well-formed theme styles **both** `.theme-light` and `.theme-dark`.

### 3.4 CSS snippets (REQUIRED EXTERNAL FORMAT) — **P1**

- Individual `.css` files in `.obsidian/snippets/`. Desktop: Settings → Appearance → CSS snippets → **Open snippets folder** → add file → **Reload snippets** → toggle on. Multiple can stack with theme + defaults.
- **Hot reload:** enabled snippet changes apply on save (no restart); sometimes need command **"Reload app without saving"**. Adding/removing files needs **Reload snippets** to refresh the list.
- Mobile: no "Open snippets folder" button — user places files manually via file manager, then Reload snippets.
- Enabled snippets + active theme recorded in `appearance.json` (keys ~ `enabledCssSnippets`, `cssTheme` — exact names UNVERIFIED).

### 3.5 `cssclasses` property (REQUIRED EXTERNAL FORMAT) — **P1**

Frontmatter list property adding CSS class names to a note's view container (both editing + reading views), so a snippet/theme can target opt-in notes only.

```yaml
---
cssclasses:
  - red-border
  - wide
---
```
```css
.red-border img { border-color:#ff0000; border-style:solid; }
```

Legacy singular `cssclass` may still be recognized for back-compat; current documented name is plural **`cssclasses`** (list type). The Format converter migrates `cssclass`→`cssclasses`.

---

## 4. Settings Inventory (every tab worth replicating)

Settings persist to `.obsidian/*.json` (per vault). Main tabs below; per-plugin tabs appear under Core/Community plugins. `app.json` holds Editor + Files-and-links prefs (only non-defaults written); `appearance.json` holds Appearance; `hotkeys.json` holds hotkey overrides.

### 4.1 Editor (`Settings → Editor`) → `app.json` — **P0**

| Setting | Options / default | v1 |
|---|---|---|
| Default view for new tabs | Editing / Reading — default Editing | P0 |
| Default editing mode | Live Preview / Source — default Live Preview | P0 |
| Properties in document | Visible(default) / Hidden / Source | P0 |
| Readable line length | toggle, default on | P0 |
| Auto-pair brackets | default on | P0 |
| Auto-pair Markdown syntax | default on | P0 |
| Smart lists | default on | P0 |
| Fold heading | default on | P1 |
| Fold indent | default on | P1 |
| Show line numbers | default UNVERIFIED (~off) | P1 |
| Show indentation guides | default UNVERIFIED (~on) | P1 |
| Indent using tabs | default on (else spaces) | P1 |
| Tab indent size | default ~4 (label/default UNVERIFIED) | P1 |
| Convert pasted HTML to Markdown | default on | P1 |
| Spellcheck + Spellcheck languages | default on | P1 |
| Strict line breaks | default off | P1 |
| Right-to-left (RTL) | default off | P2 |
| Vim key bindings | default off | P2 |
| Always focus new tabs | default on (built-in; note: "Always open in new tab" is a community plugin, NOT core) | P1 |

*(UNVERIFIED labels: "Always focus new tabs" default, a distinct "Show editing mode in status bar" toggle.)*

### 4.2 Files and links (`Settings → Files and links`) → `app.json` — **P0**

| Setting | Options / default | v1 |
|---|---|---|
| Default location for new attachments | Vault folder / In the folder specified below / Same folder as current file / In subfolder under current folder (creates folder on demand) | P0 |
| Use `[[Wikilinks]]` | on(default)=wikilinks, off=Markdown links; reading accepts both regardless | P0 |
| New link format | (shortest path / relative / absolute — path Obsidian writes) | P0 |
| Automatically update internal links | default on; off = prompt instead | P0 |
| Deleted files | 3 options: (system trash / .trash / permanent) — controls in-app delete behavior | P0 |
| Excluded files | patterns; matches are down-ranked in switcher, omitted from search/graph/unlinked-mentions | P1 |
| Override config folder | must start with a dot (e.g. `.obsidian-awesome`); settings don't transfer, old folder remains | P2 |

### 4.3 Appearance (`Settings → Appearance`) → `appearance.json` — **P0**

| Setting | Options / default | v1 |
|---|---|---|
| Base color scheme | Adapt to system(default) / Light / Dark → applies `.theme-light`/`.theme-dark` | P0 |
| Accent color | color picker; default Obsidian purple/violet (hex UNVERIFIED) → `--accent-h/s/l` | P0 |
| Themes (+ Manage) | dropdown of installed + default; Manage = community browser | P1 |
| Interface font / Text font / Monospace font | font lists; empty = system defaults | P1 |
| Font size | numeric px; default ~16 (UNVERIFIED) | P1 |
| Quick font size adjustment | Ctrl/Cmd+wheel over note | P2 |
| Readable line length | toggle, default on | P0 |
| Show inline title | toggle, default on | P1 |
| Show tab title bar | toggle, default on | P1 |
| Ribbon menu | configure/toggle | P1 |
| Translucent window | toggle; platform-dependent (macOS ok; Windows varies — UNVERIFIED) | P2 |
| Zoom level (Advanced) | numeric; Zoom in/out commands (Ctrl/Cmd +/-) | P1 |
| CSS snippets | per-snippet toggles + Open snippets folder + Reload snippets | P1 |

*(Mobile: reduced panel — color scheme, theme, fonts, font size, snippets w/ Reload only; no Open snippets folder / translucency / app-icon.)*

### 4.4 Hotkeys (`Settings → Hotkeys`) → `hotkeys.json` — **P0**

- Maps command id → array of `{modifiers:[...], key:"..."}`. `{}` when none customized. Every command is remappable; macOS substitutes Cmd for Ctrl. Modifiers `"Mod"/"Ctrl"/"Meta"/"Alt"/"Shift"`.
```json
{ "editor:toggle-bold":[{"modifiers":["Mod"],"key":"B"}],
  "app:go-back":[{"modifiers":["Alt"],"key":"ArrowLeft"}] }
```

### 4.5 Core plugins (`Settings → Core plugins`) → `core-plugins.json` — **P0**

Per-plugin on/off toggle + gear → options pane (per §1 above). Plugins with no settings show only the toggle.

### 4.6 Community plugins (`Settings → Community plugins`) → `community-plugins.json` — **P2**

Restricted Mode toggle (off by default); Browse/Install/Enable; Installed plugins list w/ gear/hotkeys/heart/trash/toggle; Check for updates → Update all.

### 4.7 Per-plugin settings tabs (under Core/Community)

Templates · Daily notes · Unique note creator · Graph view · Page preview · Backlinks · Note composer · Search · File recovery · Web viewer · Sync · Publish — options enumerated in §1 table above. **P0** for the P0 plugins' panes; **P1/P2** follow their plugin's rating.

### 4.8 About — **P2**

Version/app info, update checks (details thin in spec).

---

## 5. Services & Platform Notes (§16) — **OUT of v1 scope; capture for honest marketing**

> All prices verified against `obsidian.md/*` as of **July 2026** and are **volatile — re-verify before shipping any pricing copy.**

### 5.1 Licensing & pricing model (REQUIRED PRODUCT FACTS)

- **App is free.** No account to download/install/use. **No ads, no telemetry.** No features gated behind login. Account needed ONLY for paid add-ons (Sync, Publish) + optional support licenses (Catalyst, Commercial).
- **Commercial use is free** (since Feb 2025 "Obsidian is free for work"). Commercial license is now optional support only.
- **Data ownership:** notes = plain-text Markdown in a user-controlled folder ("vault"); no service/account to read/edit.
- **Source model:** core app is **proprietary/closed-source**; developer docs, plugin/theme **API TypeScript typings**, and the **JSON Canvas** spec (`jsoncanvas.org`) are published openly.

| Item | Type | Price |
|---|---|---|
| Obsidian app | Free | $0 (no account, no telemetry) |
| Commercial license | Optional, per user/yr | $50/user/yr (not required for business) |
| Catalyst — Insider / Supporter / VIP | One-time | $25 / $50 / $100 (early beta access; VIP/Supporter get Discord; **no extra app features**) |
| Sync — Standard | Sub, per user | $4/mo annual, $5/mo monthly |
| Sync — Plus | Sub, per user | $8/mo annual, $10/mo monthly |
| Publish | Sub, per site | $8/mo annual, $10/mo monthly (7-day refund) |
| Education/nonprofit | Discount | 40% off Sync & Publish |

### 5.2 Obsidian Sync (paid add-on)

E2E-encrypted multi-device vault sync; **separable from local files** (vault fully usable without it; layers on top of existing Markdown folder). Behaviors: **AES-256** client-side encryption (optional separate password → provider can't decrypt); version history + deleted-file recovery + snapshots + activity log (retention by tier); works offline + auto-merge on reconnect; **selective sync** — excluded folders, per-type toggles (Images `bmp,png,jpg,jpeg,gif,svg,webp` · Audio `mp3,wav,m4a,3gp,flac,ogg,oga,opus` · Video `mp4,webm,ogv,mov,mkv` · PDFs), and independent config-sync toggles (editor/file/link prefs, appearance & themes, plugin status, hotkeys); conflict handling preserves both versions; cross-platform incl. headless.

| | Standard | Plus |
|---|---|---|
| Synced vaults | 1 | 10 |
| Storage | 1 GB | 10 GB (→100 GB) |
| Max file size | 5 MB | 200 MB |
| Version history | 1 month | 12 months |

### 5.3 Obsidian Publish (paid add-on)

Publishes **selected** notes to a hosted site (unpublished stay private); **priced per site**. Features: selective publish (desktop/mobile); configurable navigation/file tree; automatic backlinks; interactive graph; full-text search; hover previews; stacked pages; customizable page metadata (SEO); themes w/ **custom CSS + JavaScript**; custom logo/site name; custom domain; password protection; auto SEO (cites 100% Lighthouse a11y); optional analytics (Google/Plausible/Fathom); responsive; up to **4 GB**/site; priority email support; 7-day refund.

### 5.4 Web Clipper (free, open-source browser extension)

Saves web pages/selections into a vault as **Markdown**. Browsers: Chromium (Chrome/Brave/Arc/Orion…), Firefox (+mobile), Safari (macOS/iOS/iPadOS), Edge. Features: full-page/selection/highlights clip; Reader mode; save to chosen vault/folder locally; per-website **Templates** (Variables, Filters, Template logic — conditionals/loops/set-var) populating content + YAML properties; optional NL **Interpreter** (may call external model); no data collection.

### 5.5 Platforms & config locations (REQUIRED INTERFACE FACTS)

- Ships desktop (Windows/macOS/Linux) + mobile (iOS/iPadOS/Android). Desktop exposes OS/FS/native to plugins; mobile is a sandboxed browser-style env (`isDesktopOnly:true` hides plugins; reduced UI but retains core editing/linking/graph/canvas + compatible plugins).
- **Per-vault:** hidden `.obsidian/` folder — `app.json`, `appearance.json`, `core-plugins.json`, `community-plugins.json`, `hotkeys.json`, `graph.json`, `workspace.json`/`workspace-mobile.json`, `types.json`, plus `plugins/`, `themes/`, `snippets/`. Config-folder name is user-configurable (default `.obsidian`).
- **App-level** vault registry `obsidian.json` lives outside any vault: Windows `%APPDATA%\obsidian` (`C:\Users\<user>\AppData\Roaming\obsidian`), macOS `~/Library/Application Support/obsidian`, Linux `~/.config/obsidian`; mobile uses the app's sandbox container.

### 5.6 Ecosystem, company, values (for marketing copy)

- Directory: **~2,000+ plugins** / hundreds of themes / **100M+** cumulative downloads (approximate, version-sensitive; Appendix B cites ~5,610 plugins / ~619 themes — figures drift, re-verify). Channels: `forum.obsidian.md`, official Discord, `obsidian.md/help`, `docs.obsidian.md`.
- Company: small independent team (~7 people; **takes no outside investment**, "supported by our users, not investors"). Founders **Shida Li** (@licat, CTO) + **Erica Xu** (@silver, COO), ex-Dynalist; **Steph Ango** (@kepano) CEO.
- Stated values (verified wording): **Yours · Durable · Private · Malleable · Independent**.
- Differentiation: **local-first plain Markdown files** (no server/account) vs cloud/account block-DB peers (Notion, Roam); closer to Logseq/Anytype but a document/WYSIWYM editor over flat human-readable files, trading built-in real-time cloud collab (offered only via paid Sync/Publish) for durability & ownership.

### 5.7 URI scheme (`obsidian://`)

Spec coverage is **minimal** — only one form appears: an Obsidian URI link
`[Display](obsidian://open?vault=VaultName&file=Note.md)` (§3.19/§4).
No other `obsidian://` actions (e.g. `new`, `search`, `hook-get-address`) are specified. **UNVERIFIED / underspecified** — treat the full URI action surface as an open item to research from `help.obsidian.md/Concepts/Obsidian+URI` if Fable implements deep-linking; for v1, `obsidian://open?vault=&file=` is the only spec-backed form.

---

## 6. UNVERIFIED / Open Items in This Scope

Flagged so Fable doesn't assert them as fact and can re-verify before relying on them:

1. **Core-plugin default enabled/disabled split** — not officially published ("some disabled by default"); the Default column is observed/UNVERIFIED and version-sensitive → make configurable.
2. **Inferred internal plugin ids** — `daily-notes`, `zk-prefixer`, `random`, `audio-recorder`, `workspaces`, `properties`, `footnote`, `sync`, `publish`, `webviewer`, `format-importer`, `bases`, `slash-command` are mapping-inferred; only the 18 confirmed ids (§1.1) are solid.
3. **On-disk filenames** — only `workspace.json` is officially named; `bookmarks.json`, `workspaces.json`, `daily-notes.json`, `templates.json`, `zk-prefixer.json`, `graph.json`, `core-plugins-migration.json`, `workspace-mobile.json` are observed conventions.
4. **`bookmarks.json` `type` key set** (file/folder/search/graph/heading/block/url/group) — exact set UNVERIFIED.
5. **Audio recorder** — output extension/container/codec/bitrate + save location undocumented (prior "`.webm`" claim refuted); no configurable settings documented.
6. **Unique note creator** — "New file location" and "Format" setting **labels** not on the help page (behavior confirmed, labels UNVERIFIED).
7. **Page preview** — exact per-source toggle labels UNVERIFIED.
8. **Daily notes previous/next** — unreliable/missing with foldered date formats in some builds (version-sensitive). No core "open on startup" toggle (prior draft's claim removed).
9. **Appearance** — accent default hex, Font size default (~16px), Windows translucency behavior, and some label wording UNVERIFIED.
10. **`appearance.json` keys** — `enabledCssSnippets` / `cssTheme` present but exact names UNVERIFIED.
11. **`requestUrl`** — exact `RequestUrlParam`/`RequestUrlResponse` field set + `throw` default only partially confirmable.
12. **`cssclass` (singular)** — may still be recognized for back-compat; current documented name is plural `cssclasses`.
13. **Editor toggles** — several defaults (Show line numbers, indentation guides, Tab indent size, "Always focus new tabs") + a possible "Show editing mode in status bar" toggle UNVERIFIED.
14. **Prices / ecosystem counts** — volatile (July 2026 snapshot); re-verify at `obsidian.md/pricing` and the directory before shipping copy.
15. **`obsidian://` URI** — only `open?vault=&file=` is spec-backed; the broader URI action surface is unspecified.
16. **Bases (§13)** — newest, evolving core feature; `.base` YAML + functions may change between versions.
