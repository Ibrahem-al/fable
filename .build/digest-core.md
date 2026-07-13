# Fable Core Data Model — Build-Ready Digest

> Source: distilled from `OBSIDIAN_SPECIFICATION.md` §2 (Vault & file-system model), §3 (Obsidian Flavored Markdown), §4 (Internal linking & link graph), §5 (Tags & Properties), §8.7 (search/metadata cache), §13 (Bases), Appendices A/B.
> Scope: the substrate + derived-index layers. Canvas (`.canvas`), editor UI modes, workspace/panes, search UI, graph rendering, plugin API, and theming are OTHER readers' territory and are referenced here only where they touch file formats.
> **Compatibility mandate:** Every syntax and on-disk format below is a *REQUIRED EXTERNAL FORMAT fact*. Fable must read/write these byte-compatibly so real Obsidian vaults open unchanged and Fable-authored vaults open in real Obsidian. Matching an external format is NOT a tech-stack decision — do not "improve" these.
> **Prime invariant:** The user's files are the source of truth; the app is a lens. The metadata index is *derived* and disposable — it MUST NOT be the authoritative store of content. Reject any design that makes the app own the data, breaks offline use, or uses a closed format as source of truth.

---

## 1. Vault Model

### 1.1 What a vault is
- A **vault** is an ordinary local folder, including all subfolders. Official definition: "a folder on your file system which contains your notes, attachments, and the configuration folder with Obsidian-specific settings."
- **No database of record for content.** The file system is the source of truth. A folder becomes a vault when Obsidian is pointed at it; Obsidian then creates a `.obsidian/` subfolder inside it.
- Notes are **UTF-8 plain-text Markdown** files with `.md` extension. No proprietary wrapper, binary, or DB. A note is human-readable/editable outside the app.
- The file-explorer hierarchy mirrors the OS directory tree exactly. Creating a folder creates a real directory. Nesting is unlimited (subject to OS path limits). Notes and attachments MAY be mixed freely in any folder. No max vault size other than disk.

### 1.2 External-edit reflection (REQUIRED behavior)
- Edits/additions/renames/moves/deletions performed by **other applications** (text editor, OS file manager, sync service) MUST be detected via file-system watching and reflected in UI + metadata index automatically, **without a restart**. ("Obsidian automatically refreshes the vault to reflect outside changes.")
- **Caveat:** external file operations do NOT trigger internal-link auto-update (see §3.6), because Obsidian did not initiate the rename.

### 1.3 Recognized (openable) file formats — REQUIRED
Files of other types still appear in the vault and can be linked/embedded, but open externally or are treated as generic attachments.

| Category | Extensions |
|---|---|
| Markdown (notes) | `.md` |
| Bases (database views) | `.base` |
| JSON Canvas | `.canvas` |
| Images | `.avif`, `.bmp`, `.gif`, `.jpeg`, `.jpg`, `.png`, `.svg`, `.webp` |
| Audio | `.flac`, `.m4a`, `.mp3`, `.ogg`, `.wav`, `.webm`, `.3gp` |
| Video | `.mkv`, `.mov`, `.mp4`, `.ogv`, `.webm` |
| PDF | `.pdf` |

- `.webm` intentionally appears in BOTH audio and video lists. Media playback depends on device codecs.
- Community plugins MAY register additional openable formats; the clone SHOULD expose an equivalent registration mechanism.

### 1.4 Attachments & the attachment-location setting
Attachments (any non-`.md` file) are stored as plain files inside the vault. On paste/drag, Obsidian copies the file into the vault and inserts a link/embed. Destination controlled per-vault by **Settings → Files and links → Default location for new attachments** (names verbatim):

| Option | Behavior |
|---|---|
| Vault folder | Adds attachment to the vault root. |
| In the folder specified below | All new attachments go to one specified folder (path field appears). |
| Same folder as current file | Attachment goes to the same folder as the note. |
| In subfolder under current folder | Attachment goes to a named subfolder next to the note (subfolder-name field, e.g. `assets`). |

- If the target (sub)folder does not exist, Obsidian creates it on demand.
- Default on a fresh vault = vault root ("Vault folder"). *Which option is preselected is UNVERIFIED.*
- Pasted-image auto-filename + de-duplication occurs; commonly observed template `Pasted image YYYYMMDDHHMMSS.png` — **exact template UNVERIFIED**.

### 1.5 The `.obsidian/` config folder — REQUIRED
- Per-vault preferences live in `.obsidian/` at the vault root (hidden by default). Two vaults have independent settings. Copying `.obsidian/` into another vault root replicates configuration (officially documented transfer method).
- The folder name is overridable via **Settings → Files and links → Override config folder** (value MUST begin with a dot, e.g. `.obsidian-awesome`). Caveats: old-folder settings do NOT transfer to the new name, and the prior folder remains in the vault.
- Config files are **JSON**. **Only `workspace.json` is officially confirmed by name.** All other filenames are widely observed on disk but NOT exhaustively enumerated in official docs — treat them as *observed, not a stable contract*.

| Path | Role | Confidence |
|---|---|---|
| `app.json` | Core editor/behavior prefs (attachment path, spellcheck, readable line length, tab size, default view mode). Only non-default values written. | observed |
| `appearance.json` | Theme selection, base color scheme, fonts, zoom, enabled CSS snippets list. | observed |
| `core-plugins.json` | Enabled/disabled state of built-in core plugins. Newer versions: object `id → boolean`; older: array of enabled ids. | observed |
| `core-plugins-migration.json` | Migration record when legacy array form → object form. | UNVERIFIED |
| `community-plugins.json` | Array of enabled community-plugin ids, e.g. `["dataview","templater-obsidian"]`. | observed |
| `hotkeys.json` | Custom shortcuts: command id → array of key combos. `{}` when none. | observed |
| `graph.json` | Saved Graph-view settings (filters, groups, display, forces, colors). | observed |
| `workspace.json` | Current window/pane layout: open tabs, splits, sidebar state, active file. Rewritten frequently. | **CONFIRMED** |
| `workspace-mobile.json` | Mobile equivalent of `workspace.json` (mobile keeps separate layout). | observed |
| `workspaces.json` | Named saved layouts from Workspaces core plugin (distinct from `workspace.json`). Present only if used. | observed |
| `bookmarks.json` | Saved bookmarks (files, folders, searches, headings/blocks). Present when Bookmarks plugin used. | observed |
| `types.json` | Property → type mappings for Properties (see §4.6). Present only once a type is manually assigned. | observed |
| `command-palette.json`, `daily-notes.json`, `templates.json`, `zk-prefixer.json`, … | Per-core-plugin settings, each named after the plugin. Present only with non-default settings. | observed |

Subfolders inside `.obsidian/`:

| Subfolder | Contents |
|---|---|
| `snippets/` | User CSS snippet files (`*.css`); enabled ones recorded in `appearance.json`. |
| `themes/<Theme Name>/` | Installed community themes; each contains `theme.css` + `manifest.json`. |
| `plugins/<plugin-id>/` | Installed community plugins, one folder per plugin. |

`hotkeys.json` example — note `Mod` = Cmd on macOS, Ctrl on Windows/Linux:
```json
{
  "editor:toggle-bold": [ { "modifiers": ["Mod"], "key": "B" } ],
  "app:go-back":        [ { "modifiers": ["Alt"], "key": "ArrowLeft" } ]
}
```

Community-plugin folder `.obsidian/plugins/<plugin-id>/` (REQUIRED layout — full plugin API is another reader's scope; here for the on-disk shape only): `manifest.json` (required), `main.js` (required), `styles.css` (optional), `data.json` (optional, plugin-written settings).

### 1.6 Multiple vaults & the global vault list
- Obsidian manages many vaults; **only one vault open per window**. Vault switcher (bottom-left Vault profile icon → Manage Vaults…, or "Open another vault" command) supports: Create new vault, Open folder as vault, switch, Rename/Move/Remove-from-list. **Remove from list** only unlists — files stay on disk.
- The **global list of known vaults** and cross-vault app settings live *outside* any vault, in an app-config directory (confirmed locations):

| OS | Directory |
|---|---|
| Windows | `%APPDATA%\Obsidian\` (i.e. `…\AppData\Roaming\Obsidian\`) |
| macOS | `/Users/<username>/Library/Application Support/obsidian` |
| Linux | `$XDG_CONFIG_HOME/obsidian/` or `~/.config/obsidian/` |

- Vault list widely observed as `obsidian.json` (**filename UNVERIFIED**), holding a `vaults` object keyed by generated vault id, each entry with absolute `path`, timestamp `ts`, and `open` bool (**per-entry keys UNVERIFIED**):
```json
{ "vaults": { "1a2b3c4d5e6f7g8h": { "path": "/Users/name/Documents/MyVault", "ts": 1690000000000, "open": true } } }
```
- Obsidian also uses **IndexedDB** to hold sync connection state and to persist the metadata cache between sessions (see §6).

### 1.7 File operations & side-effects

| Operation | Behavior |
|---|---|
| Create note | Writes a new UTF-8 `.md`. New notes default to an "Untitled" name; filename = note title. |
| Create folder | Creates a real directory. |
| Rename note | Renames file on disk. MUST update internal links pointing to it when "Automatically update internal links" is enabled; index refreshed. |
| Move note/folder | Moves file/dir; internal links updated per same setting. Relative attachment links MAY be adjusted per settings. |
| Delete note/folder | Per the "Deleted files" option (below). |

### 1.8 Trash / deleted-files handling
**Settings → Files and links → Deleted files** (confirmed options):

| Option | Behavior |
|---|---|
| Move to system trash | OS recycle bin/trash. **Documented default.** |
| Move to Obsidian trash (`.trash`) | Move into a hidden `.trash/` folder at vault root. |
| Permanently delete | Delete immediately, unrecoverable. |

- `.trash/` is a normal in-vault folder → included in sync/backup. Restoring recreates the original relative path (creating intermediate folders).
- **Platform-sensitive:** "Move to system trash" is reported to be ignored / fall back on some platforms/versions (Windows, Android, historically Linux). Treat OS-trash support as platform- and version-sensitive.

### 1.9 New-vault default files
- A brand-new vault is seeded with the fresh `.obsidian/` folder and a starter/welcome note (intro text + help links). Opening an *existing* folder as a vault does NOT add a welcome note; it only creates `.obsidian/`.
- **UNVERIFIED:** exact current filename/content of the welcome note (historically `Welcome.md`), version-sensitive.

---

## 2. Markdown Syntax Inventory (Obsidian Flavored Markdown)

OFM = **CommonMark + a subset of GFM + Obsidian extensions**. The editor/renderer MUST support all CommonMark block/inline constructs, the GFM additions Obsidian adopts (strikethrough, task lists, pipe tables, autolinks), and the extensions below. All formatting is derived from markup at load time — **never** from stored rich-text state. Two surfaces MUST agree except where noted: **Live Preview** (source with inline rendering) and **Reading view** (fully rendered).

### 2.1 Complete construct table

| Construct | Exact syntax | Rendering behavior | Edge cases / gotchas |
|---|---|---|---|
| Paragraph | 1+ consecutive non-blank lines, blank-line separated | In Reading view, runs of adjacent blank space/lines collapse to a single space | Preserve extra spacing with `&nbsp;` or `<br>` |
| Soft line break (default) | single `Enter` | **Strict line breaks OFF (default):** a single source newline renders as a visible line break | Behavior flips with the setting (below) |
| Hard line break | two trailing spaces + `Enter`, OR `Shift+Enter` | Produces `<br>` | — |
| *Strict line breaks* setting (Editor, default **OFF**) | — | When **ON**: single `Enter` merges lines into one paragraph (space); 2+ trailing spaces + `Enter` → `<br>`; blank line → new `<p>` | Per-vault Editor setting; changes single-newline handling globally |
| Heading (ATX) | 1–6 `#` at line start + **space** + text | `<h1>`–`<h6>` | **Space after `#` is REQUIRED.** `#Heading` (no space) is NOT a heading — it is plain text AND parses as a **tag**. Closing `#` runs (`## H ##`) permitted |
| Heading (Setext) | text then `===` (h1) or `---` (h2) underline | Valid CommonMark, MUST parse | ATX is the documented form. Leading `---` at file TOP delimits frontmatter, not a Setext h2/rule |
| Italic | `*text*` or `_text_` | `<em>` | Intraword `_`/`__` do NOT trigger emphasis (CommonMark); intraword `*`/`**` DO |
| Bold | `**text**` or `__text__` | `<strong>` | — |
| Bold+Italic | `***text***` / `___text___` / mixed `**_text_**` | nested strong+em | Emphasis nests, e.g. `**bold with _italic_**` |
| Strikethrough (GFM) | `~~text~~` | `<del>` | — |
| Highlight (**Obsidian ext**) | `==text==` | `<mark>` | Not standard Markdown |
| Escape emphasis | `\*\*text\*\*` | literal `**text**` | See Escaping row |
| Blockquote | each line prefixed `>` (space after optional); nest by stacking `>` | `<blockquote>` | CommonMark lazy continuation applies. First line `[!type]` → callout |
| Callout (**Obsidian ext**) | blockquote whose first line begins `> [!type] Optional title` | Titled, icon+colored admonition | See §2.2 for full rules |
| Inline code | `` `code` `` | `<code>` | Literal backtick: wrap in a longer run, e.g. ``` `` a`b `` ``` |
| Fenced code block | 3+ backticks ` ``` ` or 3+ tildes `~~~`, close with ≥ same run; optional language id after opener | `<pre><code>`, Prism-style highlighting per language token | **Nesting:** OUTER fence MUST use MORE fence chars than inner (4 vs 3), or mix chars. Unknown language → plain monospace |
| Indented code block | 4-space / 1-tab indent | `<pre><code>` | CommonMark-valid |
| Special code renderers | language token `mermaid` (also `base` → Bases) | Render as diagram/object, not highlighted text | See §2.3 / Bases §7 |
| Unordered list | line starts `-`, `*`, or `+` + space | `<ul>` | Marker types may mix across levels |
| Ordered list | number + `.` or `)` + space (`1.` / `1)`) | `<ol>`; first item's number sets start value, rest renumbered on render | Escape period `1\. Text` to avoid forming a list |
| Nested list | indent child (Tab/spaces) | nested list | Multiple levels allowed |
| Tight vs loose | no blank line between items = tight; blank line = loose | loose adds paragraph spacing | — |
| Task list (GFM + ext) | `- [ ]` incomplete, `- [x]` done | rendered checkboxes | **Custom statuses:** any single char, `- [/]`, `- [-]`, `- [>]`, `- [?]` render as distinct states (theme-styled). Bracket MUST hold **exactly one** char. `[x]`/`[X]` = done; any other char = non-done custom state. Common theme conventions: `/`=in-progress, `>`=forwarded, `-`=cancelled |
| Table (GFM pipe) | header row, delimiter row of hyphens, body rows | `<table>` | Delimiter row REQUIRED (`-- | --`). Alignment via colons: `:--` left, `:--:` center, `--:` right. Outer pipes optional; source need not align. **Escape literal pipe `\|`** — REQUIRED inside wikilink aliases `[[Note\|Display]]` and sized embeds `![[img.png\|200]]`. Cells allow inline formatting only, NOT block elements |
| Horizontal rule | 3+ of `-`, `*`, or `_` on own line; spaces allowed (`- - -`) | `<hr>` | `---` at file TOP = frontmatter, not rule |
| Footnote — referenced (**ext**) | marker `[^label]` + definition `[^label]: text` elsewhere | Collected & renumbered at bottom in Reading view | Labels may be numbers or words; named footnotes still render as sequential numbers |
| Footnote — inline (**ext**) | `^[Inline text]` in-place, caret OUTSIDE brackets | Rendered at bottom | **Renders ONLY in Reading view, NOT Live Preview** |
| Inline math (**ext**) | `$e^{2i\pi}=1$` | MathJax/LaTeX | UNVERIFIED: exact rule distinguishing inline `$` math from literal currency `$` (digit-adjacency / no-whitespace-after-`$`) — tokenizer edge case, confirm against live build |
| Block/display math (**ext**) | `$$ … $$` (own lines conventional) | MathJax display block | Supports LaTeX environments (`\begin{align}`, `vmatrix`, Greek, etc.) |
| Mermaid diagram (**ext**) | fenced block language `mermaid` | Rendered diagram (flowchart, sequence, class, state, gantt…) | **Internal links inside diagrams:** assign nodes the `internal-link` CSS class (`class A,B internal-link;`); Obsidian resolves them as internal links. Quote node names with special chars: `class "⨳ special character" internal-link` |
| Comment (**ext**) | `%% ... %%` (inline or multi-line) | Visible in editing view; **hidden in Reading view AND exports/PDF** | — |
| Raw HTML | inline/block HTML per CommonMark | Passed through | Unsafe content sanitized/stripped (`<script>`, arbitrary `<iframe>` src, inline event handlers). Safe tags + `style` generally honored. Markdown inside a raw HTML block is NOT reparsed. Behavior differs slightly between editing/Reading views |
| Escaping | `\` before a significant char: `\*` `\_` `\#` `` \` `` `\|` `\~` `\[` `\]` | literal char | `\*\*not bold\*\*` → literal `**not bold**`; `1\.` prevents ordered list |
| Block identifier (**ext**) | append ` ^id` (see §2.4) | Anchor for links/embeds | Allowed chars: Latin letters, numbers, dashes. Auto-gen ids ~6 alphanumeric (not a guaranteed constant) |
| Emoji | Unicode typed/pasted directly | Renders as-is | Shortcodes like `:smile:` NOT universally auto-converted; conversion via emoji picker |

### 2.2 Callouts (full rules — Obsidian extension)
Syntax: a blockquote whose first line begins `[!type]`:
```md
> [!info] Optional custom title
> Body line 1.
> Body line 2.
```
- **Type identifier `[!type]` is case-insensitive.**
- **Default title:** with no custom text, title = type name in Title Case (`info` → "Info").
- **Foldable:** append `+` (expanded by default) or `-` (collapsed by default) directly after `]`, e.g. `> [!tip]-`. No suffix = non-foldable, always open.
- **Custom title:** any text after `[!type]` on line 1. Callout MAY be title-only (no body).
- **Body:** each subsequent `>` line may hold ANY Markdown (lists, code, math, images, nested callouts).
- **Nesting:** add an extra `>` per level (`> > [!warning]`).
- **Unknown/unsupported types** fall back to the `note` appearance unless a theme/CSS snippet defines them.
- **Custom callouts (REQUIRED interface):** defined in CSS keyed on the `data-callout` attribute (holds the lowercased type string). Two CSS custom properties: `--callout-color` (three space-separated RGB channel values 0–255) and `--callout-icon` (a Lucide icon ID or inline SVG).

Built-in types + aliases (all case-insensitive): `note`; `abstract`(=`summary`,`tldr`); `info`; `todo`; `tip`(=`hint`,`important`); `success`(=`check`,`done`); `question`(=`help`,`faq`); `warning`(=`caution`,`attention`); `failure`(=`fail`,`missing`); `danger`(=`error`); `bug`; `example`; `quote`(=`cite`).

### 2.3 Block identifiers `^id` (Obsidian extension)
Attaches a stable anchor to a block for linking/embedding (link semantics in §3).
- **Paragraph:** append ` ^id` at the END of the last line, preceded by a space: `Some text. ^37066d`.
- **List item:** append after item text: `- List item ^37006f`.
- **Structured block (blockquote, callout, table, multi-line):** place `^id` on its own line immediately after the block, with a blank line before and after.
- **Allowed chars:** Latin letters, numbers, dashes (`^quote-of-the-day`).
- **Referencing:** `[[Note#^id]]` links; `![[Note#^id]]` embeds.

### 2.4 Syntax classification (for prioritization)
- **CommonMark:** paragraphs, ATX/Setext headings, `*`/`_` emphasis, blockquotes, inline & fenced code, lists, horizontal rules, backslash escapes, raw HTML, `[text](url)` links.
- **GFM additions:** `~~strikethrough~~`, `- [ ]` task lists, pipe tables with alignment, autolinks.
- **Obsidian extensions:** `==highlight==`, callouts `> [!type]`, wikilinks `[[ ]]`, embeds `![[ ]]`, `#tags`, block IDs `^id`, `%%comments%%`, inline footnotes `^[…]`, LaTeX math `$…$`/`$$…$$`, `mermaid` blocks, custom checkbox statuses, YAML "properties".

### 2.5 Syntax pointers to linking/metadata (semantics in §3–§5)

| Construct | Syntax |
|---|---|
| Internal wikilink | `[[Note name]]`, alias `[[Note name\|Display]]`, heading `[[Note#Heading]]`, block `[[Note#^id]]` |
| Markdown link (internal) | `[Display](Note%20name.md)` |
| External link | `[Display](https://example.com)`; bare autolink `<https://example.com>`; escape URL spaces as `%20` or wrap `< >` |
| Obsidian URI link | `[Display](obsidian://open?vault=VaultName&file=Note.md)` |
| Embed/transclusion | `![[Note]]`, `![[image.png]]`, sized `![[image.png\|100]]` / `![[image.png\|100x80]]` |
| External image (with sizing) | `![alt](url.jpg)`, width `![alt\|100](url)`, w×h `![alt\|100x145](url)` — size token INSIDE the alt brackets |
| Tag | `#tag`, nested `#parent/child` |
| Frontmatter/properties | leading `---` … `---` block at file top |

---

## 3. Linking System

Links are Obsidian's defining first-class feature. All link/embed data is derived live from the metadata cache (§6). All syntaxes below are REQUIRED external facts.

### 3.1 Link formats (both MUST be recognized on read)

| Format | Syntax | Notes |
|---|---|---|
| Wikilink (default output) | `[[Three laws of motion]]` | Most compact; Obsidian's default |
| Wikilink w/ extension | `[[Three laws of motion.md]]` | `.md` optional; **REQUIRED for non-Markdown files**, e.g. `[[Figure 1.png]]` |
| Markdown link | `[Three laws of motion](Three%20laws%20of%20motion)` | Destination MUST be URL-encoded (spaces → `%20`); `.md` optional |
| Path inside vault | `[[folder/subfolder/My note]]` | — |

- **Setting `Settings → Files and links → Use [[Wikilinks]]`:** enabled (default) → generates wikilinks; disabled → generates Markdown links. `[[` autocomplete works either way and emits the selected format. **Reading always accepts BOTH formats regardless of the setting.**
- **Forbidden characters in a wikilink target/display** (per docs, "may not work as a link"): `#`, `|`, `^`, `:`, `%%`, `[[`, `]]`. These MUST NOT appear literally in a wikilink target/display.

### 3.2 Display text / aliases
```md
[[Internal links|custom display text]]   → renders "custom display text"
[[Example#Details|Section name]]         → aliased link to a heading
[Custom name](Example.md)                → markdown equivalent
```
- **Pipe escaping in tables:** a wikilink alias in a table cell MUST escape the pipe `[[Note\|Alias]]`, else the pipe is parsed as a column break.
- **Frontmatter aliases (REQUIRED format):** declare persistent alternate names via the `aliases` YAML list:
```yaml
---
aliases:
  - Doggo
  - Woofer
---
```
- Alias autocomplete suggestions show a **curved-arrow icon**. Selecting an alias generates `[[Note Name|alias]]` (canonical target + alias display), **NOT `[[alias]]`** — preserves interoperability.
- Aliases participate in unlinked-mention detection and are surfaced by the Quick Switcher.

### 3.3 Links to headings & subheadings

| Target | Syntax |
|---|---|
| Heading in another note | `[[About Obsidian#Links are first-class citizens]]` |
| Heading in current note | `[[#Preview a linked file]]` |
| Subheading (heading path) | `[[Help and support#Questions and advice#Report bugs and request features]]` |
| Vault-wide header search while typing | `[[## header]]` (double-hash triggers vault-wide header search) |

Heading text after `#` is matched against the target's heading text.

### 3.4 Block references (REQUIRED)
- **Define an anchor** (see §2.3 for placement rules per block kind). Human-readable ids: Latin letters, numbers, dashes (`^quote-of-the-day`).
- **Auto-generated ids:** when created via the linking UI (type `[[Note#^` and pick a block), Obsidian appends a short random alphanumeric id to a block that has none — e.g. `^37066d`, `^b15695` (examples are 6 chars; **exact length UNVERIFIED as a guaranteed constant**).
- **Link to a block:** `[[2023-01-01#^37066d]]` or `[[Note#^quote-of-the-day]]`.
- **Vault-wide block search while typing:** `[[^^` (e.g. `[[^^block]]`).
- Block references are Obsidian-specific, not standard Markdown.

### 3.5 Embeds / transclusion (REQUIRED)
Prefix any internal link with `!` to embed (transclude) the target's rendered content inline. Embedded content updates when the source changes.

| Target | Syntax |
|---|---|
| Entire note | `![[Internal links]]` |
| A heading section | `![[Internal links#Heading name]]` |
| A specific block | `![[Internal links#^b15695]]` |
| A list by block id | `![[My note#^my-list-id]]` (first tag the list with `^my-list-id`) |
| Canvas file | `![[My canvas.canvas]]` (displays shapes only, not card text) |

**Images** — optional pipe value sets pixel size:

| Syntax | Effect |
|---|---|
| `![[Engelbart.jpg]]` | Native size |
| `![[Engelbart.jpg\|100]]` | Width 100px, height proportional |
| `![[Engelbart.jpg\|100x145]]` | 100×145 px |
| `![250](https://example.com/image.jpg)` | External image (Markdown form), width 250px |

- **External Markdown images** set size via the alt-text position, NOT a pipe: `![width](url)` or `![widthxheight](url)`, e.g. `![100x145](https://example.com/image.jpg)`.

**PDFs:**

| Syntax | Effect |
|---|---|
| `![[Document.pdf]]` | Embed whole PDF |
| `![[Document.pdf#page=3]]` | Open at page 3 |
| `![[Document.pdf#height=400]]` | Constrain embed to 400px tall |

- **Audio/video** embed with a player. On **desktop**, drag-drop of a supported file into a note auto-inserts an embed link.

### 3.6 Link resolution rules
**Setting `Settings → Files and links → New link format`** controls the path written when generating a link:

| Option | Behavior |
|---|---|
| Shortest path when possible (default) | Uses just the note name when unique; falls back to a longer path only when ambiguous. Note: `[[file]]` still resolves anywhere in the vault by name |
| Relative path to file | Path relative to current note's folder (`../notes/My note`); `[[file]]` = file in the current file's folder |
| Absolute path in vault | Full path from vault root; `[[file]]` = file at vault root |

**Matching rules:**
- Note-name matching is effectively **case-insensitive** (`[[my note]]` → `My Note.md`). *(Observed; not verbatim in cited docs.)*
- With Shortest-path, if two notes share a base name, Obsidian disambiguates by writing a longer path.
- `.md` optional for Markdown notes; **non-Markdown targets require the extension.**

**Unresolved ("ghost") links:** a link whose target doesn't exist renders in a distinct muted style. **Clicking it CREATES the target note** (at the location implied by New link format / default new-note location) and opens it. Unresolved links are still tracked in the metadata cache and appear in Graph view as placeholder nodes.

### 3.7 Automatic link updating
**Setting `Settings → Files and links → Automatically update internal links`** (default ON; when OFF, Obsidian prompts instead of silently updating).
- On **rename or move within Obsidian**, every link AND embed pointing to the file MUST be rewritten across the vault. Applies to both wikilink- and Markdown-format links.
- **Renaming a heading does NOT auto-update `#heading` links** — only file rename/move is covered.
- External (non-Obsidian) renames do NOT trigger this.

### 3.8 Backlinks & Outgoing links (core plugin — derived views)
**Backlinks pane** (incoming references to the active note):
- **Linked mentions** — notes containing an actual `[[link]]` or embed to the active note.
- **Unlinked mentions** — notes where the active note's **name or one of its aliases appears as raw text** but unlinked. Each offers a **Link** action; linking an alias mention produces `[[Note|alias]]`.
- Files matching the vault's **Excluded files** patterns do NOT appear under Unlinked mentions.
- Display options: Collapse results, Show more context, Change sort order, Show search filter.
- Commands: `Backlinks: Show backlinks`, `Backlinks: Open backlinks for the current note`, `Backlinks: Toggle backlinks in document` (appends panel to bottom of note). Setting "Backlink in document" auto-toggles in-document backlinks on open.

**Outgoing Links pane** (references FROM the active note, right sidebar):
- **Links** — all links (resolved + unresolved). **Links inside code blocks do NOT appear** here.
- **Unlinked mentions** — text matching another note's name/alias not yet linked. You CAN create a link from an unlinked mention inside a code block. Excluded files omitted. Ambiguous name: hover the button to reveal full path.

---

## 4. Properties / Frontmatter (YAML metadata)

### 4.1 The frontmatter block (REQUIRED)
Stored as a **YAML frontmatter block** that MUST be the very first content in the file, delimited by a line of exactly `---` above and below:
```yaml
---
title: A New Hope
year: 1977
tags:
  - sci-fi
  - classic
---
```
- Opening `---` MUST be the **first line** (no blank lines/content before it).
- Each property is `name: value` — name separated from value by a **colon followed by a space**.
- Property **names MUST be unique** within a note.
- If the block is absent/malformed, the note simply has no properties.
- **JSON frontmatter normalization (REQUIRED):** frontmatter may be authored as a JSON object (e.g. `{"tags":["journal"],"publish":false}`); Obsidian reads it and **saves it back as YAML**. The clone SHOULD accept JSON-shaped frontmatter and re-serialize as YAML.

### 4.2 Property types (REQUIRED) — SEVEN user-facing types
Each maps to an internal token stored in `.obsidian/types.json`:

| UI type | Internal token | YAML storage | Notes |
|---|---|---|---|
| Text | `text` | single-line string | No Markdown rendering. Supports URLs & internal links (links MUST be quoted). Hashtags in a Text property do **NOT** create tags |
| List | `multitext` | hyphen-prefixed items | Values may be text, numbers, internal links |
| Number | `number` | bare int/decimal (`1977`, `3.14`) | Must be a **literal** number, not an expression; enables arithmetic/sort in Bases. Quoted numeric strings → text |
| Checkbox | `checkbox` | `true`/`false` | Interactive checkbox in Live Preview |
| Date | `date` | `YYYY-MM-DD` | Displayed per OS date format; links to daily notes when Daily notes enabled |
| Date & time | `datetime` | `YYYY-MM-DDTHH:MM:SS` | Displayed per OS date/time format |
| Tags | `tags` | list of tag names | Special type used **exclusively** by the `tags` property; cannot be assigned to other names |

> Note the count discrepancy in the source spec: §2.6 lists **six** user-facing types (excluding Tags as a "type"); §5.2.3 lists **seven** by counting the special `Tags` type. Fable should implement all seven internal tokens plus `aliases`. The `aliases` property uses its own reserved token `aliases` (a constrained list); it presents as a List in the UI but stores with the `aliases` token.

Valid `types.json` token values: `text`, `multitext`, `number`, `checkbox`, `date`, `datetime`, `tags`, `aliases`.

Example note:
```yaml
---
title: A New Hope                 # text
cast:                             # multitext (List)
  - Mark Hamill
  - Harrison Ford
year: 1977                        # number
favorite: true                    # checkbox
release: 1977-05-25               # date
screening: 2020-08-21T10:30:00    # datetime
---
```

### 4.3 Type coercion, limitations
- A property's type is a **vault-wide** attribute keyed by property **name**. Once a name has a type, ALL properties with that name across the vault use it.
- Value not matching declared type → Obsidian stores raw YAML and may flag/coerce in the editor.
- `multitext` accepts text/numbers/internal links; a single scalar under a list-typed name = one-item list.
- **Nested properties (mappings within a value) are NOT supported** — only flat `name → scalar/list`.
- **Markdown within property values is NOT supported** (intentional — properties are small atomic values).
- **Bulk-editing** properties across many notes is NOT built-in.

### 4.4 Internal links inside properties (REQUIRED)
`[[wikilinks]]` are supported in Text and List properties but MUST be **quoted** so YAML doesn't misparse brackets:
```yaml
---
link: "[[Episode IV]]"
related:
  - "[[The Empire Strikes Back]]"
  - "[[Return of the Jedi]]"
---
```
Links declared this way are **indexed as real links** (appear in backlinks, Graph, metadata cache), unlike plain-text values.

### 4.5 `.obsidian/types.json` — property-type registry (REQUIRED)
Single top-level `"types"` object mapping property name → internal token. Only **manually-assigned** names are listed; unlisted properties have type **inferred** from values.
```json
{
  "types": {
    "aliases": "aliases",
    "cssclasses": "multitext",
    "tags": "tags",
    "created": "date",
    "rating": "number",
    "author": "multitext",
    "screening": "datetime",
    "favorite": "checkbox",
    "source": "text"
  }
}
```
**UNVERIFIED:** exact internal type-string values are inferred from observed files, not confirmed against official docs. The *user-facing* type names ARE confirmed.

### 4.6 Reserved / recognized keys (REQUIRED)

| Property | Internal token | Effect |
|---|---|---|
| `tags` | `tags` | Adds the note to those tags (union with inline `#tags`); feeds Tags view + `tag:` search |
| `aliases` | `aliases` | Alternative note names; `[[wikilink]]` autocomplete + Quick Switcher resolve by any alias |
| `cssclasses` | `multitext` | Applies listed CSS class names to the note's rendered view for per-note styling |

- **Deprecated singular legacy keys** (still read for back-compat; replaced by plurals as of Obsidian 1.9+): `tag` → `tags`, `alias` → `aliases`, `cssclass` → `cssclasses`.
- **Obsidian Publish additionally recognizes:** `publish` (whether published), `permalink` (URL slug), `description` (preview text), `image` / `cover` (social-preview graphic).

### 4.7 Properties editor UI vs raw source
By default Obsidian renders frontmatter as a structured **Properties editor** (typed rows) rather than raw YAML. **Settings → Editor → Properties in document:**

| Mode | Behavior |
|---|---|
| Visible (default) | Structured properties UI at the top of the note |
| Hidden | Properties hidden in note; edited via Properties sidebar |
| Source | Properties shown as plain-text YAML |

The file **always stores YAML** regardless of display mode. Editing hotkeys (desktop; Cmd on macOS, Ctrl elsewhere): Add file property `Cmd/Ctrl+;`; Delete property `Cmd/Ctrl+Backspace`; Focus/exit field `Escape`; Move to editor `Alt+Down`. A block can be started by typing `---` at the file start.

### 4.8 How properties feed the system
- **Metadata cache:** all properties (name, typed value, links, tags) parsed into a per-file index consumed by core features + exposed to plugins.
- **Search:** properties queryable via Search (name/value filters), plus `tag:`.
- **Bases:** `.base` files read properties as columns; typed values enable typed ops.
- **Templates:** where a template's frontmatter meets a note that already has properties, sets are **combined** (not wholesale-replaced). *(Exact merge/conflict semantics UNVERIFIED.)*

---

## 5. Tags

### 5.1 Inline tag syntax (REQUIRED)
- A tag = `#` immediately followed by a keyword: `#meeting`. `#` and keyword MUST be **contiguous** (no space). Inline tags may appear anywhere in the note body.
- **Disambiguation from headings:** `# Heading` (`#` + space at line start) is a heading; `#tag` (no space) is a tag. To be parsed as a tag, `#` MUST be at line start or preceded by whitespace.

### 5.2 Allowed characters (REQUIRED)
May contain: letters `A–Z`/`a–z`, numbers `0–9`, underscore `_`, hyphen `-`, forward slash `/` (nesting), and Unicode characters incl. emoji.

**Rules/restrictions (REQUIRED):**
- **Must contain at least one non-numerical character.** `#1984` is INVALID (not a tag); `#y1984` is VALID.
- **No blank spaces.** Multi-word tags MUST use `#camelCase`, `#PascalCase`, `#snake_case`, or `#kebab-case`.
- Any char not in the allowed set **terminates** the tag (tag ends at first disallowed char).

### 5.3 Case behavior (REQUIRED)
Tags are **case-insensitive** for matching/search (`#tag` = `#TAG`). For **display**, a tag shows with the casing it was **first created** with. Fold case for equality/search; retain first-seen casing for display/autocomplete.

### 5.4 Nested tags (REQUIRED)
Use `/` for hierarchy: `#inbox/to-read`, `#inbox/processing`. Each `/`-segment = one level.
- Tags view groups nested tags under parent as a collapsible tree.
- **Searching a parent matches all descendants:** `tag:inbox` matches `#inbox`, `#inbox/to-read`, `#inbox/processing`.
- In Bases, a parent-tag query matches nested children.

### 5.5 Tags in frontmatter / the `tags` property (REQUIRED)
In frontmatter the leading `#` is **omitted**. Documented form is a YAML list:
```yaml
---
tags:
  - recipe
  - cooking
  - project/alpha
---
```
Obsidian also accepts and normalizes these equivalent forms:
```yaml
tags: recipe cooking          # space-separated
tags: [recipe, cooking]       # YAML flow sequence
tags: recipe                  # single scalar (one-item list)
```
- Legacy singular key `tag` is deprecated but still read.
- **A note's effective tag set = the UNION of its inline `#tags` and its `tags` property.** Both are equal members of the same tag namespace, both appear in the Tags view, both satisfy `tag:` search. Neither is subordinate.

### 5.6 Tags view, search, rename
- **Tags view** (core plugin, command "Tags: Show tags", sidebar tab): lists every tag with an occurrence **count**; nested tags as collapsible hierarchy; clicking a tag opens Search filtered to it; supports sorting by name and by frequency.
- **Search:** operator `tag:#meeting` (the `#` may be omitted → `tag:meeting`). Parent queries are hierarchy-inclusive.
- **Rename/refactor:** Obsidian supports renaming a tag across the vault, updating occurrences in place. *(Exact command/menu label UNVERIFIED.)*

---

## 6. Metadata Cache (derived index)

Obsidian derives an **in-memory metadata cache** from files on disk — a projection of the file system, **not an authoritative store** — rebuilt/updated as files change. Official docs: a cache that "tracks file information" powering Graph, Outline, Backlinks, search, and link autocompletion.

**Per-note tracked data (at least):**
- **Links** — outgoing internal links (`[[wikilinks]]` + Markdown links) and, by inversion, backlinks / unlinked mentions.
- **Embeds** — embedded files/notes (`![[...]]`).
- **Tags** — inline `#tags` + `tags` frontmatter values (same namespace).
- **Headings** — text + levels (outline, heading links, autocomplete).
- **Blocks / block IDs** — `^blockid` for block references.
- **Frontmatter / properties** — parsed YAML key/values + inferred/assigned types.
- **List items / tasks** — task items with checkbox state.
- **Sections** — (per §8.7) structural sections.

**Behavioral requirements:**
- Resolved links, unresolved links, and embeds are tracked **separately** so the graph can render existing notes, ghost nodes, and attachments distinctly.
- Views read reactively: editing/creating/renaming/deleting any note re-parses the affected files and refreshes resolved/unresolved link sets + mention lists **without manual reload**, including on **external edits**.
- The cache backs search operators (`tag:`, `[property...]`, `task*:`, `section:`, `block:`, `line:`), the Quick switcher's name/alias matching, backlinks, the graph, and embedded queries — keeping them all consistent.
- Excluded files (Settings → Files and links → Excluded files) are down-ranked in the switcher and omitted from search results.
- Obsidian **persists the cache between sessions via IndexedDB** for fast startup; that persisted cache is disposable and always reconstructable from files. The clone MUST keep the index consistent with live FS changes. (How the clone persists/rebuilds internally is an implementation choice.)

---

## 7. Bases (.base database views) — REQUIRED external format

A **Base** is a live, no-code database view over a set of notes. Core plugin, introduced in **Obsidian 1.9.0** (early-access 2025-05-21; general in 1.9.10). Each qualifying note = a **row**; each property + item of file metadata = a potential **column/field**.

**A Base stores NO note data** — it is a saved query + display config that reads frontmatter + file metadata live and renders as table/cards/list/map. Editing a cell writes the value **back into the note's frontmatter property** (through the same property-writing path as §4).

**Behavioral requirements:** re-evaluate filters/formulas/sort/grouping against current metadata whenever notes change; persist cell edits to YAML frontmatter; base filter primitives (tag/link/folder/property membership) MUST return the same result set as the equivalent global Search operators.

**Data sources per row:** `note.` (or bare name, or `note["name"]`) = frontmatter properties; `file.` = filesystem metadata; `formula.` = computed formulas.

### 7.1 The `.base` file (REQUIRED format)
Plain-text **YAML**. Same YAML may be **embedded in a note** in a fenced block with info-string `base`:
````markdown
```base
views:
  - type: table
    name: Embedded view
```
````
- Standalone `.base` files open in a dedicated Bases view. Embedded ` ```base ` blocks render inline in Reading view, Live Preview, and Canvas.
- Empty `.base` files and empty ` ```base ` blocks are valid → MUST render a blank, editable base.

**Top-level YAML keys:**

| Key | Purpose |
|---|---|
| `filters` | Global filter (boolean tree) applied to EVERY view |
| `formulas` | Named computed properties available to all views as `formula.<name>` |
| `properties` | Per-property display config (e.g. `displayName`) |
| `summaries` | Named custom aggregation expressions usable as column footers |
| `views` | Ordered list of view definitions (rendered, selectable tabs) |

Full example:
```yaml
filters:
  and:
    - file.hasTag("book")
    - price > 0
    - or:
        - file.hasLink("Textbook")
        - file.inFolder("Reading")
    - not:
        - status == "archived"
formulas:
  formatted_price: 'if(price, price.toFixed(2) + " dollars")'
  ppu: "(price / age).toFixed(2)"
properties:
  status:
    displayName: Status
  formula.formatted_price:
    displayName: Price
  file.ext:
    displayName: Extension
summaries:
  customAverage: 'values.mean().round(3)'
views:
  - type: table
    name: My table
    limit: 10
    filters:
      and:
        - 'status != "done"'
    order:
      - file.name
      - note.age
      - formula.formatted_price
    sort:
      - property: note.age
        direction: DESC
    groupBy:
      property: note.author
      direction: ASC
    summaries:
      formula.ppu: Average
  - type: cards
    name: Gallery
    order:
      - file.name
      - note.cover
```

### 7.2 Filters
Recursive boolean tree using keys `and`, `or`, `not`, whose values are lists of filter-statement strings or nested boolean objects. **Two scopes AND-combined:** top-level `filters:` (global, every view) + a view's own `filters:` (concatenated with global via AND).
- Comparison operators: `==`, `!=`, `>`, `<`, `>=`, `<=`. Boolean: `!`, `&&`, `||`.
- Membership functions (see §7.5): `file.hasTag("x")`, `file.hasLink("Note")`, `file.inFolder("Folder")`, `file.hasProperty("due")`, `tags.contains("book")`. Any truthy expression keeps the row.
- Structured analogues of Search operators: `file.hasTag` ↔ `tag:`, `file.inFolder` ↔ `path:`/`file:`, link functions ↔ `[[link]]`/backlink operators.

### 7.3 Views
`views:` is an **ordered list**; each entry = one view (a selectable tab). Four official view types: `table` (rows=files, columns=properties, editable cells), `list` (bulleted/numbered), `cards` (grid, gallery, cover image per card), `map` (pins). Plugins may add renderer names.

**Common view keys:**

| Key | Type | Meaning |
|---|---|---|
| `type` | string | View renderer (required) |
| `name` | string | Display name / tab label |
| `limit` | number | Max rows shown |
| `filters` | boolean tree | View-scoped filter (AND with global) |
| `order` | list of property refs | Which columns to show AND their left-to-right order. Absent from `order` = hidden in that view |
| `sort` | list of `{property, direction}` | Multi-key sort; `direction` = `ASC`/`DESC`; list order = priority |
| `groupBy` | `{property, direction}` | Group rows under headers by property; `ASC`/`DESC` |
| `summaries` | map `property: SummaryName` | Aggregation in each column footer |

`order:` selects visible columns + sequence; `sort:` controls row ordering — **independent keys.** Cards view supports a per-card cover image (internal `[[image.png]]`, external URL, or hex color). *(Exact YAML keys for per-card image settings + column width/display-type/wrapping are UNVERIFIED.)*

### 7.4 Formulas & summaries
- **Formulas** (`formulas:`) = named expressions, each a virtual read-only column `formula.<name>`. Expressions are **always stored as strings in YAML**; output type derives from underlying data. Reference fields by bare name / `note.<name>` / `note["<name>"]` / `file.<field>` / `formula.<name>`.
- **Operators:** arithmetic `+ - * / %` + grouping `()`; comparison `== != > < >= <=`; boolean `! && ||`; date/duration math (`date + "1M"`, `now() - "1 week"`, `file.mtime > now() - "7d"`). Duration units: `y`/`year(s)`, `M`/`month(s)`, `w`/`week(s)`, `d`/`day(s)`, `h`/`hour(s)`, `m`/`minute(s)`, `s`/`second(s)`; also `duration()`.
- **Value types:** strings (single/double quotes), numbers, booleans (unquoted), dates (`date("2025-01-01 12:00:00")`, `today()`, `now()`), lists (`list()` / arrays, `[index]`), objects (dot/bracket), links (frontmatter wikilinks auto-recognized, or `link("filename","display")`), files.
- **Summaries** = column-footer aggregations mapped via `summaries: { <propertyRef>: <SummaryName> }`. Built-ins: Numeric → Average, Min, Max, Sum, Range, Median, Stddev; Date → Earliest, Latest, Range; Boolean → Checked, Unchecked; Any → Empty, Filled, Unique. Custom summaries under top-level `summaries:`; keyword `values` = list of that column's values across the result set.

### 7.5 Functions reference
**Global functions:** `escapeHTML`, `date`, `duration`, `file`, `html`, `icon`, `if(condition, trueResult, falseResult?)`, `image`, `link(path, display?)`, `list`, `max`, `min`, `now()`, `number`, `today()`, `random()`.

**Type methods:**

| Type | Methods |
|---|---|
| Any | `isTruthy()`, `isType(type)`, `toString()` |
| String | `contains(v)`, `containsAll(...)`, `containsAny(...)`, `startsWith(q)`, `endsWith(q)`, `isEmpty()`, `lower()`, `title()`, `trim()`, `replace(pat, repl)`, `repeat(n)`, `reverse()`, `slice(start, end?)`, `split(sep, n?)` |
| Number | `abs()`, `ceil()`, `floor()`, `round(digits)`, `toFixed(precision)`, `isEmpty()` |
| Date | `date()`, `format(fmt)`, `time()`, `relative()`, `isEmpty()` |
| List | `contains(v)`, `containsAll(...)`, `containsAny(...)`, `filter(bool)`, `flat()`, `join(sep)`, `map(expr)`, `reduce(expr, acc)`, `reverse()`, `slice(start, end?)`, `sort()`, `unique()`, `isEmpty()` |
| Link | `asFile()`, `linksTo(file)` |
| File | `asLink(display?)`, `hasLink(otherFile)`, `hasProperty(name)`, `hasTag(...)`, `inFolder(folder)` |
| Object | `keys()`, `values()`, `isEmpty()` |
| Regexp | `matches(value)` |

**`file.` properties on every row:** `file.name` (with ext), `file.basename` (no ext), `file.path` (vault-relative), `file.folder`, `file.ext`, `file.size` (bytes), `file.ctime`, `file.mtime`, `file.tags` (frontmatter+inline), `file.links`, `file.embeds`, `file.backlinks` (perf-heavy), `file.properties` (object).

### 7.6 The `this` context object
`this` resolves to a file depending on where the base is rendered: standalone `.base` → the base file itself; embedded in a note/Canvas → the embedding file; rendered in a sidebar → the active file in the main content area. Enables backlinks-style queries, e.g. `file.hasLink(this.file)`.

### 7.7 Per-property config
Top-level `properties:` map keyed by property ref (`status`, `formula.formatted_price`, `file.ext`, …). Documented sub-key: `displayName` (column-header label only; filters/formulas still reference the raw name). Column visibility/order controlled per-view by `order:`.

---

## 8. P0 / P1 / P2 Scoping Table (v1 replica)

Rationale anchor (from spec §0.5): a minimum clone that *feels* like Obsidian = folder of `.md` + OFM flavor + `[[wikilinks]]` + backlinks + edit/read modes + panes + search. P0 = must-have for a credible replica; P1 = important; P2 = defer.

| Feature | Priority | Rationale |
|---|---|---|
| Vault = plain folder of `.md`; FS is source of truth | **P0** | Foundational invariant |
| External-edit reflection (FS watching, no restart) | **P0** | Core to "files are truth"; breaks trust if missing |
| UTF-8 `.md` read/write, folder tree mirrors OS | **P0** | Substrate |
| `.obsidian/` config folder + `workspace.json` | **P0** | Needed to persist state; must not pollute vault root |
| `app.json`/`appearance.json`/`core-plugins.json`/`community-plugins.json`/`hotkeys.json` | P1 | Interop nice-to-have; only `workspace.json` officially named |
| `graph.json`, `bookmarks.json`, `workspaces.json`, per-plugin settings files | P2 | Feature-gated on other subsystems |
| Attachment-location setting (4 options) + auto-copy on paste/drag | P1 | Expected authoring flow; default = vault root suffices for P0 |
| Recognized file-type registry (images/audio/video/pdf/.canvas/.base) | P1 | P0 for images; media/PDF can follow |
| Trash / Deleted-files (3 options; system-trash default) | P1 | Safe delete matters; `.trash/` fallback simple |
| Multiple vaults + global vault list (`obsidian.json`) | P1 | One-vault-per-window is P0; switcher can follow |
| **OFM: headings, bold/italic/strike, lists, blockquotes, inline+fenced code, HR, tables** | **P0** | The Markdown flavor; core reading/writing |
| **OFM: `==highlight==`** | **P0** | Cheap, signature Obsidian extension |
| **OFM: task lists `- [ ]`/`- [x]`** | **P0** | Ubiquitous |
| OFM: custom checkbox statuses (`[/]`,`[>]`…) | P2 | Theme-dependent nicety |
| OFM: callouts `> [!type]` + built-in types | P1 | High-visibility feature; large syntax surface |
| OFM: custom callouts via `--callout-color`/`--callout-icon` | P2 | Depends on theming subsystem |
| OFM: math `$…$`/`$$…$$` (MathJax) | P1 | Important for many users; heavy dependency |
| OFM: `mermaid` diagrams | P2 | Heavy dependency; niche |
| OFM: footnotes (referenced + inline) | P1 | Referenced common; inline (Reading-only) less so |
| OFM: `%%comments%%` | P1 | Simple; expected |
| OFM: block identifiers `^id` | P1 | Prereq for block refs/embeds |
| OFM: raw HTML passthrough + sanitization | P1 | Security-sensitive; needed for fidelity |
| OFM: emoji, escaping, Strict-line-breaks setting | P1 | Small but affects fidelity |
| **Linking: wikilinks `[[Note]]` + Markdown links (read both)** | **P0** | Defining feature |
| **Linking: aliases via `\|`, frontmatter `aliases`** | **P0** | Core linking ergonomics |
| **Linking: unresolved (ghost) links + click-to-create** | **P0** | Expected behavior; feeds graph |
| Linking: heading links `#`, subheading paths | P1 | Common |
| Linking: block references `#^id` | P1 | Power-user; needs block index |
| Linking: New-link-format setting (shortest/relative/absolute) | P1 | Shortest-path default is P0 behavior; options can follow |
| **Linking: auto-update links on rename/move** | **P0** | Data-integrity expectation |
| **Embeds `![[...]]` (notes + images)** | P1 | Images near-P0; note transclusion P1 |
| Embeds: PDF (`#page=`,`#height=`), audio/video players, canvas | P2 | Media-dependent |
| **Backlinks pane (linked + unlinked mentions)** | **P0** | Half of "feels like Obsidian" per §0.5 |
| Outgoing links pane | P1 | Inverse view; less critical |
| **Tags: inline `#tag`, allowed-char rules, case-fold** | **P0** | Core metadata |
| **Tags: nested `#a/b` + hierarchy-inclusive search** | **P0** | Widely used |
| Tags: `tags` frontmatter property + union semantics | **P0** | Same namespace as inline |
| Tags: Tags view (counts, tree), tag rename | P1 | Convenience surfaces |
| **Properties: `---` YAML frontmatter block, `name: value`** | **P0** | Core metadata substrate |
| **Properties: 7 types + inference** | P1 | Store raw YAML is P0; typed editor P1 |
| Properties: `.obsidian/types.json` registry | P1 | Only for manually-assigned types |
| Properties: quoted internal links indexed as real links | P1 | Feeds graph/backlinks |
| Properties: reserved keys `tags`/`aliases`/`cssclasses` (+ legacy singulars) | **P0** | `tags`/`aliases` are P0; `cssclasses` P1 |
| Properties: Publish keys (`publish`/`permalink`/…) | P2 | Publish is out of core scope |
| Properties: structured editor UI + display modes + hotkeys | P1 | Source mode is P0; structured UI P1 |
| Properties: JSON-frontmatter normalization | P2 | Rare authoring path |
| **Metadata cache: links/backlinks/tags/headings/blocks/props/tasks index** | **P0** | Powers everything above; disposable, FS-derived |
| Metadata cache: IndexedDB persistence between sessions | P1 | Perf optimization; rebuild-from-files is P0 |
| **Bases (`.base` YAML): read/render table view** | P2 | Newer, still-evolving; not part of "feels like Obsidian" core |
| Bases: cards/list/map views, formulas, summaries, functions | P2 | Large evolving surface; defer |

**P0 shortlist:** vault-as-folder + FS-is-truth; external-edit reflection; `.md` read/write; `.obsidian/workspace.json`; core OFM (headings, emphasis, lists, code, tables, blockquotes, HR) + `==highlight==` + tasks; wikilinks + Markdown-link reading + aliases; unresolved/ghost links with click-to-create; auto-update links on rename/move; backlinks (linked + unlinked mentions); inline + nested tags with case-folding + `tags` property union; `---` YAML frontmatter with `tags`/`aliases` reserved keys; and the derived metadata cache (links/backlinks/tags/headings/blocks/properties) reconstructable from files.

---

## 9. UNVERIFIED Items (carried from spec, within this scope)

These are leads to re-confirm against live official sources, NOT settled facts. The clone should treat only officially-documented files/formats as a stable contract.

1. **`.obsidian/` filenames beyond `workspace.json`** — only `workspace.json` is officially confirmed by name. `app.json`, `appearance.json`, `core-plugins.json`, `community-plugins.json`, `hotkeys.json`, `graph.json`, `types.json`, `bookmarks.json`, per-plugin files are community-observed, not officially enumerated.
2. **`core-plugins-migration.json` and `workspace-mobile.json`** — presence inferred from real vaults, UNVERIFIED in docs.
3. **Global vault-list file** — widely observed as `obsidian.json`; exact filename UNVERIFIED. Per-entry keys (`path`, `ts`, `open`) inferred, UNVERIFIED.
4. **Attachment default-option preselection** — which of the 4 attachment-location options is preselected on a fresh vault is UNVERIFIED (observed default = vault root).
5. **Pasted-image filename template** — commonly `Pasted image YYYYMMDDHHMMSS.png`; exact template + de-dup suffix scheme UNVERIFIED.
6. **`types.json` internal type-string values** — `text`, `multitext`, `number`, `checkbox`, `date`, `datetime`, `tags`, `aliases` are inferred from observed files, NOT confirmed against docs. User-facing type *names* ARE confirmed. (Also note the six-vs-seven user-facing-type count discrepancy between spec §2.6 and §5.2.3 — implement all internal tokens.)
7. **New-vault welcome note** — exact current filename/content version-sensitive, UNVERIFIED (historically `Welcome.md`).
8. **Inline `$` math vs literal currency `$`** — exact tokenizer rule (digit-adjacency / no-whitespace-after-`$`) not in current official pages; confirm against a live build.
9. **Auto-generated block-id length** — examples are 6 alphanumeric chars; exact length is NOT a documented guaranteed constant.
10. **Case-insensitive note-name matching** — observed behavior, not stated verbatim in cited help pages.
11. **Tag rename command/menu label** — exists but exact label UNVERIFIED.
12. **Template ↔ frontmatter merge semantics** — property sets are "combined," but exact merge/conflict rules UNVERIFIED.
13. **Bases per-card image settings + column width/display-type/wrapping YAML keys** — UNVERIFIED. Bases (§7 overall) is a newer, still-evolving core feature (introduced 1.9.0); `.base` YAML and function set may change between versions — re-verify against `obsidian.md/help/bases`.

> Cross-cutting caveat (Appendix B): community-observed `.obsidian` internals should NOT be relied on as a stable contract; prefer the officially-documented files. Bases syntax is version-volatile. Privacy/pricing/ecosystem-count items exist in the spec but fall outside this core-data-model scope.
