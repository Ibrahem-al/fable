# Obsidian — Functional Reconstruction Specification

> A complete, **implementation-neutral** specification of *what Obsidian does and how it behaves*, written so another agent can read it and rebuild a functional equivalent. It deliberately makes **no technology decisions**: programming language, UI framework, text‑editor engine, database, storage layer, sync implementation, and build tooling are all left entirely to the building agent.

**Document status:** v1.0 · compiled 2026‑07‑12 · describes Obsidian as documented on its official sources as of mid‑2026.
**Subject:** Obsidian (obsidian.md) — a local‑first, plain‑text Markdown knowledge base / personal‑knowledge‑management app.
**Provenance:** Synthesized from two multi‑agent research passes over Obsidian's official documentation (`obsidian.md`, `help.obsidian.md`/`obsidian.md/help`, `docs.obsidian.md`, `jsoncanvas.org`) and primary sources, with adversarial fact‑checking. See **Provenance & Confidence** below and **Appendix C — Sources**.

---

## 0. How to Read This Specification

### 0.1 Purpose & audience
The audience is an engineering agent (AI or human) tasked with **recreating Obsidian**. The goal is a faithful functional clone. Read this as a behavioral contract: it tells you what the product must do and what it must read/write, not how to implement it.

### 0.2 What this document is — and is not
- **It IS** a behavioral and data‑format specification: what the app does, how it responds to user actions, what it persists to disk, and the exact user‑facing syntax and file formats.
- **It is NOT** an architecture or technology plan. It names **no** required language, UI toolkit, editor engine, database, or framework. Where Obsidian's *actual* internals are mentioned (e.g., "Obsidian's editor is CodeMirror 6," "the metadata cache is persisted via IndexedDB," "desktop exposes Node/Electron APIs"), those appear **only as factual description of how Obsidian itself works** or as **interface facts** — never as instructions for how you must build the clone. **Choose your own stack.**

### 0.3 Conventions used throughout
- **MUST / MUST NOT / SHOULD / MAY** carry RFC‑2119‑style weight. *MUST* = required to behave like Obsidian; *SHOULD* = strongly recommended for fidelity; *MAY* = optional.
- **REQUIRED EXTERNAL INTERFACE / FORMAT fact** — an Obsidian‑defined, observable, on‑disk format or user‑facing syntax (the Markdown flavor, `[[wikilinks]]`, the `.canvas` JSON schema, the `.obsidian/*` config files, YAML frontmatter properties, the `.base` YAML, the plugin `manifest.json`, the search‑operator grammar, the theming CSS‑variable contract). To interoperate with real Obsidian vaults and be recognizably "Obsidian," the clone **MUST** match these exactly. Matching an externally‑defined format is **not** a tech‑stack decision.
- **UNVERIFIED** — a specific (usually an internal filename, field name, price, or count) that could not be confirmed against official documentation at compile time. Treat it as a strong lead to re‑confirm, not as settled fact.
- **Platform note** — flags where desktop and mobile behavior differ.

### 0.4 The layered mental model (the architectural backbone)
The whole product reduces to five layers; every later section falls out of this hierarchy and MUST respect it:

1. **Substrate layer (owned by the user):** a folder ("vault") of plain files — Markdown notes plus attachments. This is the durable source of truth. It is valid and usable independent of the app.
2. **Index/relationship layer (derived):** links, backlinks, tags, headings, blocks, and properties computed *from* the files. Regenerable; **MUST NOT** be the authoritative store of content.
3. **Interface layer (the "lens"):** editing, reading, search, graph, canvas, and command surfaces that present and manipulate the substrate.
4. **Extension layer:** plugins, themes, hotkeys, and settings that reshape layers 2–3 to the individual user.
5. **Optional network layer:** Sync and Publish — always additive, always end‑to‑end private (Sync) or deliberately public (Publish), never required for core use.

**The single generative invariant:** *the user's files are the source of truth; the app is a lens over them.* Any decision that makes the app (rather than the files) the owner of data, that breaks offline use, that hides notes behind a login, or that uses a closed format as the source of truth, contradicts Obsidian's foundational philosophy and **MUST be rejected.**

### 0.5 Suggested reading / build order
Build the foundations first — they constrain everything else:

1. **Substrate + index:** §1 Philosophy → §2 Vault & file model → §3 Markdown syntax → §4 Linking → §5 Tags & properties
2. **Interface:** §6 Editor modes → §7 Workspace/UI → §8 Navigation & search
3. **Features:** §9 Graph → §10 Canvas → §11 Core‑plugins catalog → §12 Templates & daily notes → §13 Bases
4. **Extensibility:** §14 Plugin API → §15 Theming
5. **Context + network:** §16 Services, platforms, licensing & ecosystem

A minimum viable clone that still *feels* like Obsidian = **§2 + §3 + §4 + §6 + basic §7 + §8** (a folder of Markdown files, the Obsidian Markdown flavor, `[[wikilinks]]` + backlinks, edit/read modes, a workspace with panes, and search). Everything else layers on top of that core.

### 0.6 Scope boundaries
Third‑party community plugins and themes are themselves out of scope (they are not Obsidian); this document instead specifies the **host capabilities** that make them possible (§14, §15). Exact pixel‑level visual styling is left to the implementer except where Obsidian's CSS‑variable *contract* is specified (§15).

---

## Provenance & Confidence — How This Spec Was Built

This specification was produced by two orchestrated multi‑agent research passes, both grounded in Obsidian's official sources:

- **Pass 1 — adversarial fact‑check (107 agents).** Decomposed the topic into five angles, fanned out web searches, fetched 25 sources, extracted 119 candidate claims, and subjected the top claims to **3‑vote adversarial verification** (a claim survived only if it was not refuted by ≥2 of 3 skeptical verifiers). This established the high‑confidence backbone below and, importantly, flagged its own coverage gaps.
- **Pass 2 — per‑subsystem documentation (32 agents).** One **Research & Draft → Verify & Finalize** pipeline per section: the draft agent documented a subsystem from official docs; a second agent independently re‑fetched the authoritative pages, corrected errors, deleted or `UNVERIFIED`‑tagged anything it could not confirm, and enforced the implementation‑neutral rule.

**Per‑section confidence:** every section finalized at **High** confidence except **§9 Graph View (Medium)**. Section‑local unknowns are tagged `UNVERIFIED` inline; cross‑cutting caveats are consolidated in **Appendix B**.

### Verified backbone (highest‑confidence, adversarially checked)
- **What it is / philosophy.** Obsidian is a local‑first, plain‑text Markdown knowledge base. Its doctrine is **"file over app"** (authored by CEO Steph Ango): user‑controlled files in open, readable formats outlast the apps that make them; notes are plain‑text Markdown on the user's device; links are first‑class citizens; open formats prevent lock‑in.
- **Origin / company.** Started **2020 by Erica Xu** (with co‑founder **Shida Li**) during COVID‑19 quarantine; the founders' prior project was the outliner **Dynalist** (the Dynalist→Obsidian lineage). First public beta **30 Mar 2020**; **v1.0.0 shipped 13 Oct 2022**. The company is **bootstrapped and 100% user‑funded — no venture capital.**
- **Editor.** The Markdown editor is built on **CodeMirror 6**, wrapped in Obsidian's own `Editor` abstraction; "an Obsidian editor extension is the same thing as a CodeMirror 6 extension." *(Stated here as a description of Obsidian's internals — not a build requirement; see §0.2.)*
- **Canvas.** A core plugin for infinite‑canvas note‑taking that saves **`.canvas` files in the open, MIT‑licensed JSON Canvas format** (`jsoncanvas.org`).
- **Links & graph.** Graph view is a core plugin visualizing the vault's links; **backlinks** (links from other notes to this one) power bidirectional linking; the Backlinks pane distinguishes **linked mentions** from **unlinked mentions**.
- **Ecosystem / extensibility.** A large community directory (**~5,610 plugins and ~619 themes** as of mid‑2026 — a volatile, upward‑drifting figure) of TypeScript plugins and CSS themes (hundreds of documented CSS variables), all gated behind **Restricted Mode**, which disables third‑party code by default.

### Two claims specifically refuted during verification — do not restate naively
1. **Privacy is more nuanced than "everything is end‑to‑end encrypted and inaccessible to the company."** *Correct framing:* local notes never leave the device by default; **Obsidian Sync** encrypts content end‑to‑end (the vendor cannot read it); **Obsidian Publish** intentionally serves selected notes as a **public** website (not E2E). State privacy precisely per‑service (see §16).
2. **Obsidian is not literally a "two‑person team."** Erica Xu and Shida Li are confirmed co‑founders, but the company is a **small team (reported ~7 people)**, not two.

---

## Table of Contents

**Part I — Foundations (substrate & index)**
1. Product Overview, Philosophy & Design Principles
2. Vault & File‑System Data Model
3. Obsidian Flavored Markdown — Full Syntax Specification
4. Internal Linking & the Link Graph
5. Tags & Properties (Frontmatter / Metadata)

**Part II — Interface**
6. Editor: Modes & Editing Behavior
7. Workspace, Panes, Tabs & Window UI
8. Navigation & Search

**Part III — Features**
9. Graph View (Global & Local)
10. Canvas & the JSON Canvas File Format
11. Core Plugins Catalog (Bundled Features)
12. Templates, Daily Notes & Capture Flows
13. Bases (Database Views over Notes)

**Part IV — Extensibility**
14. Extensibility: Plugin System & API Surface
15. Theming, Appearance & CSS Customization

**Part V — Services, platforms & context**
16. Services, Platforms, Licensing & Ecosystem

**Appendices**
- A. Consolidated Interface & Format Facts (the "hard interfaces" checklist)
- B. Confidence & Open‑Questions Log (what to double‑check)
- C. Sources

---

## 1. Product Overview, Philosophy & Design Principles

### 1.1 What Obsidian Is

Obsidian is a **local-first, plain-text knowledge base and note-taking application** that operates directly over a folder of files on the user's own device. Its official homepage headline is **"Sharpen your thinking."** and its official subheading is **"The free and flexible app for your private thoughts."** Every note is stored as an ordinary **Markdown text file** (`.md`) inside a user-chosen folder; Obsidian adds a linking layer, an editing/reading interface, search, visualization, and an extension system on top of those files, but never becomes the sole gatekeeper of the data.

The single most important mental model a clone MUST honor:

> **The vault is the user's files. The application is a lens (an editor/viewer) over those files — not their container.**

A **vault** is a designated folder on the local filesystem. Everything the user creates — notes, folders, attachments — lives as discrete files inside that folder using **open, human-readable formats**. Obsidian's own configuration for a vault lives in a hidden `.obsidian` subfolder within that same vault. If Obsidian were deleted, the user's notes would remain fully usable in any text editor, because they are just Markdown files in folders. This is the defining behavioral contract of the product and the primary thing that separates Obsidian from cloud/database note apps.

**REQUIRED EXTERNAL INTERFACE / FORMAT facts** a rebuild MUST reproduce (each is documented in detail in later sections):

| Property | Requirement |
|---|---|
| Storage substrate | A plain folder ("vault") on the local device filesystem |
| Note format | Plain-text Markdown files (`.md`), directly editable by any text editor |
| Attachments | Stored as ordinary files (images, PDFs, audio, video, etc.) inside the vault |
| Config location | A hidden `.obsidian` folder inside each vault holds that vault's settings |
| Offline operation | Fully functional with no internet connection; no account required to use the core app |
| Multiple vaults | The user may create and switch between many independent vaults |
| Data ownership | Data resides on the user's device; per the vendor manifesto, "your data is stored on your device, inaccessible to us" |

### 1.2 Who It Is For & Core Use Cases

Obsidian targets individuals who want durable, private, self-owned notes and who benefit from **linking ideas together** rather than filing them into rigid hierarchies. It spans casual note-takers through power users ("tools for thought" / personal-knowledge-management enthusiasts, researchers, writers, students, developers).

Representative use cases the product and its documentation foreground (illustrative, not a single verbatim official list):

- **Personal notes** and quick capture
- **Journaling** / daily notes
- **Knowledge bases** and building a "personal Wikipedia"
- **Project management** and task tracking
- **Research** and reference management
- **Brainstorming** and idea development
- **Digital gardens** and long-form writing

The headline capabilities the product foregrounds, with **verbatim official descriptions** (from obsidian.md homepage):

| Feature | Official description (verbatim) |
|---|---|
| Links | "Create connections between your notes. Link anything and everything — ideas, people, places, books, and beyond." |
| Graph | "Visualize the relationships between your notes. Find hidden patterns in your thinking through a visually engaging and interactive graph." |
| Canvas | "An infinite space to research, brainstorm, diagram, and lay out your ideas." |
| Plugins | "Build your ideal thinking space. With thousands of plugins and our open API, it's easy to tailor Obsidian to fit your personal workflow." |
| Sync (paid add-on) | "Access your notes on any device, secured with end-to-end encryption." |
| Publish (paid add-on) | "Turn your notes into an online wiki, knowledge base, documentation, or digital garden." |

### 1.3 Guiding Doctrines (Every Design Decision MUST Honor These)

These are principle-level doctrines drawn from Obsidian's official manifesto (obsidian.md/about) and the "File over app" philosophy authored by CEO Steph Ango and endorsed by Obsidian. The manifesto is organized around five named pillars — **Yours**, **Durable**, **Private**, **Malleable**, and **Independent** — quoted verbatim below. A faithful clone MUST treat these as invariants that constrain all later mechanics.

#### 1.3.1 "Yours" — free and user-owned
Manifesto: "everyone should have the tools to think clearly and organize ideas effectively... our tools are free for all to use." The core application MUST be usable without payment and without an account.

#### 1.3.2 Local-first & offline-first
Notes are stored on the user's own device. The application MUST be fully usable with no network connection and no login. Networked features (sync, publish, plugin/theme download, account) are strictly **optional add-ons layered on top**, never prerequisites for reading, writing, linking, or searching. Behavioral rule: **When offline, all core functionality MUST continue to work.**

#### 1.3.3 "Durable" / "File over app" — files outlast applications
Manifesto ("Durable"): "your data should be future-proof and easily accessible... we use simple, open file formats that prevent lock-in." The durability doctrine, from Steph Ango: "In the fullness of time, the files you create are more important than the tools you use to create them. Apps are ephemeral, but your files have a chance to last." And: "If you want to create digital artifacts that last, they must be files you can control, in formats that are easy to retrieve and read." Design consequences the clone MUST reflect:

- Data lives in **discrete files the user controls**, not in a proprietary database, server, or opaque blob.
- Formats are **open and readable** so notes stay usable across time. Ango's framing: "If you want your writing to still be readable on a computer from the 2060s or 2160s, it's important that your notes can be read on a computer from the 1960s."
- **No lock-in.** The app must not trap data behind a login, cloud service, or proprietary encoding. Ango: "Don't lock your data into a format you can't retrieve." A user must be able to walk away with a plain folder of files at any moment.

#### 1.3.4 Plain-text Markdown as the durable substrate
The clone MUST persist note content as plain-text Markdown on disk. Obsidian's own syntax extensions (wikilinks, callouts, embeds, etc.) are layered **within** that Markdown and are documented as required external-interface facts in later sections. The source of truth MUST NOT be a binary or database representation.

#### 1.3.5 Links as first-class citizens
Connection between ideas is a core primitive, not an afterthought. The product is built around **bidirectional linking** (`[[wikilinks]]`), backlinks, and graph visualization so users "create connections between your notes" and "visualize the relationships between your notes." The clone MUST treat links as a native, indexed relationship between notes — powering backlinks, unlinked mentions, link autocompletion, and the graph — rather than as inert text.

#### 1.3.6 "Private" — privacy & user-owned data
Manifesto ("Private"): "your thoughts and ideas belong to you and deserve complete privacy... your data is stored on your device, inaccessible to us." Local notes MUST never be transmitted off-device by default. Any optional cloud service (Sync) MUST use **end-to-end encryption** so the vendor cannot read content ("your data is protected with end-to-end encryption for maximum security"). The clone MUST default to zero transmission of note content and zero silent network transmission of note data.

#### 1.3.7 "Malleable" — deep extensibility & adaptability
Manifesto ("Malleable"): "tools should adapt to your way of thinking, not the other way around... highly customizable and extensible." This mandates: a plugin API, community plugins and themes, configurable hotkeys, toggleable core features, and a reconfigurable UI layout. Behavioral principle: **the app should be reshapeable to the user, not impose a fixed workflow.** Per Obsidian: with thousands of plugins and themes, "you can shape Obsidian to fit your way of thinking."

#### 1.3.8 "Independent" — funding & incentive alignment
Manifesto ("Independent"): "we are 100% supported by our users, not investors." The design ethos favors user agency over engagement-optimization or data monetization. (Exact commercial/licensing terms are covered in a later section and are not restated here.)

### 1.4 Non-Goals (What Obsidian Deliberately Is NOT)

A clone should preserve these deliberate stances at the principle level:

| Non-goal | Explanation |
|---|---|
| Not a cloud-database app | The source of truth is local files, not a hosted database. No mandatory server. |
| Not account-gated | No sign-up/login required to create, edit, read, or link notes. |
| Not a walled garden | No proprietary lock-in; data must be exportable simply by copying files. |
| Not a prescriptive workflow tool | It ships primitives (notes, links, folders, tags), not one enforced methodology. |
| Not primarily a real-time collaboration/multiplayer editor | It is fundamentally a single-user, personal knowledge tool; collaboration is not the core model. |
| Not dependent on being online | Connectivity is optional, never required for core use. |
| Content not readable by the vendor | Even in optional sync, end-to-end encryption keeps content private from the vendor. |

### 1.5 The Mental Model, Restated for Implementers

For the rebuilding agent, the entire product can be summarized as a layered model that MUST be respected:

1. **Substrate layer (owned by the user):** a folder of plain files — Markdown notes plus attachments. This is the durable truth. It exists and is valid independent of the app.
2. **Index/relationship layer (derived):** links, backlinks, tags, and metadata computed *from* the files. This is regenerable and MUST NOT be the authoritative store of content.
3. **Interface layer (the "lens"):** editing, reading, searching, graph, canvas, and command surfaces that present and manipulate the substrate.
4. **Extension layer:** plugins, themes, and settings that reshape layers 2–3 to the individual user.
5. **Optional network layer:** sync and publish — always additive, always end-to-end private, never required.

Any design decision in later sections MUST fall out of this hierarchy: if a proposed mechanic would make the app (rather than the files) the owner of the data, break offline use, hide data behind a login, or use a closed format as the source of truth, it violates Obsidian's foundational philosophy and MUST be rejected.

> **Platform note:** These doctrines hold identically on desktop (Windows, macOS, Linux) and mobile (iOS, iPadOS, Android). The vault-is-a-folder-of-files model, offline-first behavior, Markdown substrate, and privacy stance are cross-platform invariants; only surface conveniences (e.g., filesystem-access ergonomics) differ, and those differences are detailed in later platform-specific sections.


## 2. Vault & File-System Data Model

This section specifies Obsidian's on-disk data model: what a vault is, how notes and attachments live as ordinary files, the hidden `.obsidian` configuration directory and its contents, the global list of known vaults, file operations and their side-effects, trash handling, and the in-memory metadata index derived from files. Items labeled **REQUIRED EXTERNAL FORMAT** are Obsidian's own observable on-disk formats and user-facing syntax; a clone MUST match them byte-for-byte in structure to interoperate. Anything that could not be confirmed against official documentation is explicitly marked **UNVERIFIED**.

### 2.1 The vault concept

A **vault** is an ordinary folder on the local file system, including all of its subfolders. Official definition: "a folder on your file system which contains your notes, attachments, and the configuration folder with Obsidian-specific settings." There is no separate database of record for note content: **the file system is the source of truth.** A folder becomes a vault when Obsidian is pointed at it; Obsidian then creates a `.obsidian` configuration subfolder inside it.

Behavioral requirements:

- **External edits MUST be reflected.** Because files are the source of truth, edits, additions, renames, moves, and deletions performed by other applications (a text editor, the OS file manager, a sync service) MUST be detected via file-system watching and reflected in the UI and metadata index automatically, without requiring a restart. Official docs state Obsidian "automatically refreshes the vault to reflect outside changes."
- Notes are **UTF-8 plain-text Markdown** files with the `.md` extension. No proprietary wrapper, binary format, or database stores note content. A note is human-readable and editable outside Obsidian.
- The folder hierarchy shown in Obsidian's file explorer mirrors the OS directory tree exactly. Creating a folder in Obsidian creates a real directory; nesting is unlimited (subject to OS path limits).
- A vault has no maximum size other than disk capacity. Notes and attachments MAY be mixed freely in any folder.

### 2.2 Recognized (openable) file formats — REQUIRED EXTERNAL FORMAT

Obsidian natively recognizes and can open the following file types (confirmed verbatim against the official "Accepted file formats" page). Files of other types still appear in the vault and can be linked/embedded, but open in an external application or are treated as generic attachments.

| Category | Extensions |
|---|---|
| Markdown (notes) | `.md` |
| Bases (database views) | `.base` |
| JSON Canvas | `.canvas` |
| Images | `.avif`, `.bmp`, `.gif`, `.jpeg`, `.jpg`, `.png`, `.svg`, `.webp` |
| Audio | `.flac`, `.m4a`, `.mp3`, `.ogg`, `.wav`, `.webm`, `.3gp` |
| Video | `.mkv`, `.mov`, `.mp4`, `.ogv`, `.webm` |
| PDF | `.pdf` |

Notes:

- Support for audio, video, and other media playback depends on the codecs available on the device; `.webm` appears in both the audio and video lists.
- Community plugins MAY extend Obsidian to open additional formats. The clone SHOULD expose an equivalent registration mechanism (implementation-neutral).

### 2.3 Attachments and the attachment-location setting

Attachments (images, PDFs, audio, video, and any other non-`.md` file) are stored as plain files inside the vault. When the user pastes or drags media into a note, Obsidian writes/copies the file into the vault and inserts a link or embed to it. ("Obsidian creates a file with the pasted content in the default attachment location.")

The destination is controlled per-vault by **Settings → Files and links → Default location for new attachments**, which has four options (names confirmed verbatim):

| Option | Behavior |
|---|---|
| Vault folder | Adds the attachment to the root of the vault. |
| In the folder specified below | Adds all new attachments to one specified folder (a path field appears). |
| Same folder as current file | Adds the attachment to the same folder as the note it was added to. |
| In subfolder under current folder | Adds the attachment to a named subfolder next to the current note (a subfolder-name field appears; e.g. `assets`). |

- If a target folder or subfolder does not exist, Obsidian creates it on demand when an attachment is added.
- The default value on a fresh vault is the vault root (equivalent to "Vault folder"). (Which option is preselected is UNVERIFIED against official docs; behavior described here is the observed default.)
- Pasted-image filename generation and de-duplication: Obsidian auto-generates a filename for pasted content. The exact template (commonly observed as `Pasted image YYYYMMDDHHMMSS.png`) is **UNVERIFIED** against official docs; that de-duplication occurs to avoid overwriting an existing file is expected but the exact suffix scheme is UNVERIFIED.

### 2.4 The `.obsidian` configuration folder — REQUIRED EXTERNAL FORMAT

Obsidian stores vault-specific preferences in a folder named `.obsidian` at the vault root (hidden by default on most operating systems). It is **per-vault**: two vaults have independent settings. Copying the `.obsidian` folder into another vault's root replicates configuration (officially documented method for transferring settings).

The config-folder name is customizable via **Settings → Files and links → Override config folder** (the value must begin with a dot, e.g. `.obsidian-awesome`). Officially documented caveats: settings in the old config folder do **not** transfer to the new one, and the prior config folder remains in the vault.

Configuration files are JSON. The following table lists commonly present files and their roles. Only `workspace.json` is confirmed by name in the "How Obsidian stores data" page; the remaining filenames are widely observed on disk and are standard, but the full list is not exhaustively enumerated in official help docs — treat individual filenames other than `workspace.json` as **observed, not officially enumerated**.

| Path | Role |
|---|---|
| `app.json` | Core editor/behavior preferences (e.g. attachment folder path, spellcheck, readable line length, tab size, default view mode). Typically only non-default values are written. |
| `appearance.json` | Theme selection, base color scheme, font settings, zoom, and the list of enabled CSS snippets. |
| `core-plugins.json` | Enabled/disabled state of built-in ("core") plugins. Newer versions use an object mapping `id → boolean`; older versions used an array of enabled ids. |
| `core-plugins-migration.json` | Migration record written when Obsidian converts the legacy array form of core-plugins state to the object form. (Observed; UNVERIFIED in official docs.) |
| `community-plugins.json` | Array of enabled community-plugin ids, e.g. `["dataview","templater-obsidian"]`. |
| `hotkeys.json` | User-customized keyboard shortcuts, mapping command id → array of key combinations. `{}` when no custom hotkeys are set. |
| `graph.json` | Saved settings for the Graph view (filters, groups, display, forces, colors). |
| `workspace.json` | Current window/pane layout: open tabs, split arrangement, sidebar state, active file. Rewritten frequently as the user opens files and rearranges panes. (Confirmed by name in official docs.) |
| `workspace-mobile.json` | Mobile equivalent of `workspace.json` (mobile keeps a separate layout). (Observed.) |
| `workspaces.json` | Named saved workspace layouts created via the Workspaces core plugin (distinct from the always-present `workspace.json`). Present only if the feature is used. |
| `bookmarks.json` | Saved bookmarks (files, folders, searches, headings/blocks). Present when the Bookmarks core plugin is used. |
| `types.json` | Property → type mappings for the Properties feature (see 2.6). Present only once a type is manually assigned. |
| `command-palette.json`, `daily-notes.json`, `templates.json`, `zk-prefixer.json`, etc. | Per-core-plugin settings files, each named after the plugin. Present only when that plugin has non-default settings. (Observed.) |

Subfolders inside `.obsidian`:

| Subfolder | Contents |
|---|---|
| `snippets/` | User CSS snippet files (`*.css`). Each can be toggled on/off in Appearance; enabled ones are recorded in `appearance.json`. |
| `themes/<Theme Name>/` | Installed community themes. Each theme folder contains `theme.css` and `manifest.json`. |
| `plugins/<plugin-id>/` | Installed community plugins, one folder per plugin (see 2.5). |

#### Example `hotkeys.json`
```json
{
  "editor:toggle-bold": [
    { "modifiers": ["Mod"], "key": "B" }
  ],
  "app:go-back": [
    { "modifiers": ["Alt"], "key": "ArrowLeft" }
  ]
}
```
`Mod` is a cross-platform modifier token meaning Cmd on macOS and Ctrl on Windows/Linux.

#### Example `community-plugins.json`
```json
["dataview", "obsidian-excalidraw-plugin", "templater-obsidian"]
```

### 2.5 Community-plugin folder layout — REQUIRED EXTERNAL FORMAT

Each community plugin lives in `.obsidian/plugins/<plugin-id>/` and contains:

| File | Role | Required |
|---|---|---|
| `manifest.json` | Plugin metadata (see fields below). | Yes |
| `main.js` | The plugin's bundled entry-point code. | Yes |
| `styles.css` | Optional plugin CSS, auto-loaded when the plugin is enabled. | Optional |
| `data.json` | The plugin's persisted settings/data (written by the plugin itself). | Optional |

`manifest.json` fields (confirmed verbatim against the official manifest reference):

| Field | Type | Required | Meaning |
|---|---|---|---|
| `id` | string | Yes | The plugin ID. Must contain only lowercase letters and hyphens, can't end with `plugin`, and can't contain `obsidian`. Matches the folder name. |
| `name` | string | Yes | Display name shown in Obsidian's interface. |
| `version` | string | Yes | Release number in semantic-versioning form (`x.y.z`). |
| `minAppVersion` | string | Yes | Minimum required Obsidian version. |
| `description` | string | Yes | A description of the plugin. |
| `author` | string | Yes | The author's name. |
| `authorUrl` | string | No | Link to the author's website or profile. |
| `fundingUrl` | string or object | No | A single funding URL, or an object mapping label → URL for multiple links. |
| `isDesktopOnly` | boolean | Yes | Whether the plugin uses Node.js or Electron APIs (and thus cannot run on mobile). |

```json
{
  "id": "my-plugin",
  "name": "My Useful Plugin",
  "version": "1.0.0",
  "minAppVersion": "0.15.0",
  "description": "A plugin that enhances note-taking",
  "author": "Your Name",
  "authorUrl": "https://example.com",
  "isDesktopOnly": false
}
```

### 2.6 Properties, frontmatter, and `types.json` — REQUIRED EXTERNAL FORMAT

Note metadata is stored as **YAML frontmatter** at the very top of a `.md` file, delimited by a line of exactly `---` before and after:

```yaml
---
title: Example note
tags:
  - project
  - active
aliases: [Sample, Demo]
rating: 5
published: 2026-07-11
done: false
---
Body text starts here.
```

Property **types** map a property *name* to one of exactly six user-facing types (confirmed verbatim):

| User-facing type | Meaning / format |
|---|---|
| Text | Free text (single value). |
| List | Multiple values (a YAML sequence). |
| Number | Numeric value. |
| Checkbox | Boolean (`true` / `false`). |
| Date | Calendar date, format `YYYY-MM-DD` (e.g. `2020-08-21`). |
| Date & time | Date and time, format `YYYY-MM-DDTHH:MM:SS` (e.g. `2020-08-21T10:30:00`). |

A type assigned to a name applies to that name across the entire vault. Assignments are stored in `.obsidian/types.json` under a top-level `types` object. Only properties whose type the user has **manually** set are recorded there; all other property types are inferred at read time.

Reserved/default property names (confirmed verbatim): `tags`, `aliases`, and `cssclasses`. Additional properties reserved for Obsidian Publish (confirmed): `publish`, `permalink`, `description`, `image`, and `cover`.

```json
{
  "types": {
    "rating": "number",
    "published": "date",
    "reviewed": "datetime",
    "done": "checkbox",
    "aliases": "aliases",
    "tags": "tags"
  }
}
```

**UNVERIFIED:** The exact internal type-string values written into `types.json` (e.g. `text`, `multitext` for a List, `number`, `checkbox`, `date`, `datetime`, `tags`, `aliases`) are inferred from observed files and are **not** confirmed against official docs. The user-facing type names in the table above ARE confirmed.

### 2.7 Multiple vaults, the vault switcher, and `obsidian.json`

Obsidian can manage many vaults; only one vault is open per window. The **Vault switcher** — opened from the **Vault profile** icon at the bottom-left of the left sidebar, then **Manage Vaults...**, or via **Open another vault** in the command palette — lets the user:

- **Create** a new vault (next to "Create new vault": enter a name and choose a storage location).
- **Open folder as vault** (next to "Open folder as vault": adopt an existing folder).
- Switch between known vaults.
- Per-vault **More options**: **Rename vault**, **Move vault**, and **Remove from list**. **Remove from list** only removes the vault from the list; the folder and its files remain on disk.

The **global list of known vaults** and global (non-vault) application settings are stored *outside* any vault, in an app-config directory. Locations (confirmed verbatim from the "How Obsidian stores data" page):

| OS | Directory |
|---|---|
| Windows | `%APPDATA%\Obsidian\` (i.e. `…\AppData\Roaming\Obsidian\`) |
| macOS | `/Users/<username>/Library/Application Support/obsidian` |
| Linux | `$XDG_CONFIG_HOME/obsidian/` or `~/.config/obsidian/` |

The vault list lives in a file in that directory (widely observed as `obsidian.json`; the exact filename is **UNVERIFIED** against official docs). It holds a `vaults` object keyed by a generated vault id, each entry recording the vault's absolute `path`, a timestamp `ts`, and whether it is currently `open`:

```json
{
  "vaults": {
    "1a2b3c4d5e6f7g8h": {
      "path": "/Users/name/Documents/MyVault",
      "ts": 1690000000000,
      "open": true
    }
  }
}
```
**UNVERIFIED:** The exact key names within each vault entry (`path`, `ts`, `open`) are inferred from observed files, not confirmed by official docs. This same app-config directory also stores global (cross-vault) application state; official docs additionally note Obsidian uses IndexedDB (a client-side database) to hold sync connection state and to persist the metadata cache between sessions (see 2.10).

### 2.8 File operations and their side-effects

| Operation | Behavior and side-effects |
|---|---|
| Create note | Writes a new UTF-8 `.md` file. New notes default to an "Untitled" name; the filename is the note title. |
| Create folder | Creates a real directory on disk. |
| Rename note | Renames the file on disk. Obsidian MUST update internal links in other notes that point to the renamed note when the "Automatically update internal links" setting (Settings → Files and links) is enabled; the metadata index is refreshed. |
| Move note/folder | Moves the file/directory on disk; internal links are updated per the same setting. Relative attachment links MAY be adjusted depending on settings. |
| Delete note/folder | Removes the file/folder per the configured "Deleted files" option (see 2.9). |

External file operations (performed by other applications) produce the same index/UI updates but do **not** trigger internal-link auto-update, because Obsidian did not initiate the rename.

### 2.9 Trash / deleted-files handling

**Settings → Files and links → Deleted files** controls what happens when a file is deleted from within Obsidian. Three options (confirmed):

| Option | Behavior |
|---|---|
| Move to system trash | Send the file to the OS recycle bin/trash. **This is the documented default.** |
| Move to Obsidian trash (`.trash` folder) | Move the file into a hidden `.trash` folder at the vault root. |
| Permanently delete | Delete the file immediately with no means to restore it. |

- The `.trash` folder is a normal folder inside the vault, so it is included when the vault is synced or backed up. Restoring a file from it recreates the original relative path (creating intermediate folders as needed).
- **Platform sensitivity:** The "Move to system trash" option is reported to be ignored or to fall back to another behavior on some platforms/versions (community bug reports cite Windows, Android, and historically Linux). Treat OS-level trash support as platform-sensitive and version-sensitive.

### 2.10 In-memory metadata index / cache

Obsidian derives an **in-memory metadata cache** from the files on disk. It is a projection of the file system, not an authoritative store, and is rebuilt/updated as files change. Official docs describe it as a cache that "tracks file information" and powers features such as Graph and Outline views. For each note the index tracks at least:

- **Links** — outgoing internal links (`[[wikilinks]]` and Markdown links) and, by inversion, backlinks / unlinked mentions.
- **Embeds** — embedded files/notes (`![[...]]`).
- **Tags** — inline `#tags` and `tags` frontmatter values.
- **Headings** — heading text and levels (for outline, heading links, autocomplete).
- **Blocks** — block ids (`^blockid`) for block references.
- **Frontmatter / properties** — parsed YAML key/values and their inferred or assigned types.
- **List items / tasks** — for features that consume them.

This index powers Graph view, Outline, Backlinks, search, and link autocompletion. Official docs state Obsidian persists the metadata cache between sessions using client-side storage (IndexedDB) for fast startup; that persisted cache is disposable and always reconstructable from the files. A clone MUST keep the index consistent with live file-system changes, including external edits. (How the clone persists or rebuilds the cache internally is an implementation choice.)

### 2.11 New-vault default files

When a brand-new vault is created, Obsidian seeds it with the freshly created `.obsidian` configuration folder and a starter/welcome note containing introductory text and links to help resources. Opening an *existing* folder as a vault does not add a welcome note; it only creates `.obsidian`. **UNVERIFIED:** The exact current filename and content of the welcome/starter note are version-sensitive and were not confirmed against official docs (historically observed as a file such as `Welcome.md`).


## 3. Obsidian Flavored Markdown — Full Syntax Specification

Obsidian's document flavor is **CommonMark + a subset of GitHub Flavored Markdown (GFM) + Obsidian-specific extensions**. The editor and renderer MUST support all CommonMark block/inline constructs, the GFM additions Obsidian adopts (strikethrough, task lists, pipe tables, autolinks), and the Obsidian extensions specified below. Every element in this section is a **REQUIRED EXTERNAL SYNTAX/FORMAT fact**: to behave like Obsidian, the clone must parse and render these constructs identically. Notes are stored as plain UTF-8 `.md` text; all formatting is derived purely from the markup at load time, never from any stored rich-text state.

Two rendering surfaces exist and MUST agree except where explicitly noted:

- **Live Preview / editing view** — the source is shown with inline rendering as you type.
- **Reading view** — the document is fully rendered, no source markup visible.

A few constructs render only in Reading view (called out per item).

### 3.1 Paragraphs and Line Breaks

| Construct | Rule |
|---|---|
| Paragraph | One or more consecutive non-blank lines; separated from adjacent blocks by a blank line. In Reading view, runs of adjacent blank space/lines within and between paragraphs collapse to a single space. To preserve extra spacing, use `&nbsp;` or `<br>`. |
| Soft (single) line break | A single `Enter`. **Default behavior (Strict line breaks OFF):** a single newline in the source renders as a visible line break in Reading view. |
| Hard line break | End a line with **two trailing spaces** then `Enter`, OR press `Shift+Enter`. Produces `<br>`. |
| *Strict line breaks* (Editor setting, default **OFF**) | When **ON**, newline handling follows standard Markdown: a single `Enter` merges lines into one paragraph (rendered as a space); a single `Enter` preceded by two or more trailing spaces produces a `<br>`; a blank line (double `Enter`) starts a new `<p>` paragraph. |

Behavioral summary: with *Strict line breaks* **OFF** (default), each source newline becomes a line break; with it **ON**, single newlines are folded into the paragraph.

### 3.2 Headings

Six ATX levels: one to six `#` characters at line start, followed by a space, then the heading text.

```md
# Heading 1
## Heading 2
###### Heading 6
```

- A space after the `#` run is REQUIRED. `#Heading` (no space) is NOT a heading; it is plain text and additionally parses as a **tag** (see §3.19 / §5).
- Setext headings (`===` / `---` underline under a line of text) are CommonMark-valid and MUST parse, but ATX is the documented form.
- CommonMark closing `#` sequences (e.g. `## Heading ##`) are permitted.
- A leading `---` (or two-plus levels) at the very TOP of a file may instead delimit YAML frontmatter (§3.19 / §5), not a Setext heading or rule.

### 3.3 Inline Emphasis (Bold, Italic, Bold-Italic, Strikethrough, Highlight)

| Style | Primary syntax | Alternate syntax | Origin |
|---|---|---|---|
| Italic | `*text*` | `_text_` | CommonMark |
| Bold | `**text**` | `__text__` | CommonMark |
| Bold + Italic | `***text***` | `___text___` (or a mix, e.g. `**_text_**`) | CommonMark |
| Strikethrough | `~~text~~` | — | GFM |
| Highlight | `==text==` | — | **Obsidian extension** (renders as `<mark>`) |

- Emphasis is inline and may nest, e.g. `**bold with _italic_**`.
- Intraword `_` / `__` do NOT trigger emphasis (CommonMark rule); intraword `*` / `**` do.
- `==highlight==` is not standard Markdown; it is an Obsidian extension.
- Escape emphasis to show it literally: `\*\*text\*\*` renders the literal characters (§3.16).

### 3.4 Blockquotes

Prefix each line with `>` (a space after `>` is conventional but optional). Levels nest by stacking `>`. CommonMark lazy continuation applies.

```md
> Single-level quote.
> > Nested quote.
```

A blockquote whose first line begins with `[!type]` is a **callout** (§3.5).

### 3.5 Callouts (Obsidian extension)

A callout is a blockquote whose first line begins with `[!type]`.

```md
> [!info] Optional custom title
> Body line 1.
> Body line 2.
```

Rules:

- **Type identifier** `[!type]` is **case-insensitive**.
- **Default title:** when no custom title text is given, the title is the type name in Title Case (e.g. `info` → "Info").
- **Foldable:** append `+` (expanded by default) or `-` (collapsed by default) directly after the closing bracket, e.g. `> [!tip]-`. No suffix = non-foldable, always open.
- **Custom title:** any text after `[!type]` on the first line. A callout may be title-only (omit body lines).
- **Body:** each subsequent line begins with `>` and may contain any Markdown (lists, code, math, images, nested callouts).
- **Nesting:** add an extra `>` per level, e.g. `> > [!warning]`.
- **Unknown / unsupported types** fall back to the `note` appearance (icon/color) unless a theme or CSS snippet defines them.

Built-in types and aliases (all case-insensitive):

| Canonical type | Aliases |
|---|---|
| `note` | — |
| `abstract` | `summary`, `tldr` |
| `info` | — |
| `todo` | — |
| `tip` | `hint`, `important` |
| `success` | `check`, `done` |
| `question` | `help`, `faq` |
| `warning` | `caution`, `attention` |
| `failure` | `fail`, `missing` |
| `danger` | `error` |
| `bug` | — |
| `example` | — |
| `quote` | `cite` |

**Custom callouts (REQUIRED interface fact):** authors define custom callouts in CSS keyed on the `data-callout` attribute (which holds the lowercased type string). Two CSS custom properties control appearance: `--callout-color` (three space-separated RGB channel values, 0–255) and `--callout-icon` (a Lucide icon ID or an inline SVG element).

### 3.6 Inline Code and Fenced Code Blocks

- **Inline code:** wrap in backticks: `` `code` ``. To include a literal backtick, wrap in a longer run of backticks, e.g. ``` `` a`b `` ```.
- **Fenced blocks:** three or more backticks ```` ``` ```` OR three or more tildes `~~~` on their own line, closed by a run of the same character at least as long as the opener. An optional **language identifier** immediately follows the opening fence:

````md
```js
console.log("Hello");
```
````

- **Syntax highlighting** is applied per language token (`js`, `python`, `c`, `rust`, `bash`, etc.); the reference implementation uses Prism-style highlighting. Unknown language tokens render as plain monospace.
- **Nesting fenced blocks:** the OUTER fence MUST use MORE fence characters than the inner (e.g. 4 backticks outside, 3 inside), or mix characters (tildes outside, backticks inside).
- Indented code blocks (4-space / 1-tab indent) are also CommonMark-valid.
- Certain language tokens are hooks for special renderers rather than plain highlighted code — notably `mermaid` (§3.13). These render as diagrams/objects, not syntax-highlighted text.

### 3.7 Lists (Unordered, Ordered, Nested, Loose/Tight)

- **Unordered:** line starts with `-`, `*`, or `+`, then a space.
- **Ordered:** a number followed by `.` or `)`, then a space, e.g. `1.` or `1)`. The first item's number sets the start value; subsequent items are renumbered sequentially on render.
- **Nesting:** indent the child item (e.g. press `Tab`, or use spaces). Marker types may be mixed across levels. Multiple levels are allowed.
- **Tight vs loose:** items with no blank line between them render tightly (no extra paragraph spacing); a blank line between items makes the list *loose* (paragraph spacing added).
- To begin a paragraph with a literal number-and-period without forming an ordered list, escape the period: `1\. Text`.

### 3.8 Task Lists (GFM + Obsidian custom statuses)

A task item is a list item whose content begins with a bracket pair:

```md
- [ ] Incomplete task
- [x] Completed task
```

- Obsidian additionally supports **custom checkbox statuses**: any single character inside the brackets, e.g. `- [/]`, `- [-]`, `- [>]`, `- [?]`. These render as distinct checkbox states; themes/CSS style each character. Common (theme-dependent) conventions: `/` = in-progress, `>` = forwarded/scheduled, `-` = cancelled.
- The bracket MUST contain exactly one character.
- `[x]` and `[X]` count as "done"; any other single character is a non-done custom state.

### 3.9 Tables (GFM pipe tables)

A header row, a delimiter row of hyphens, then body rows:

```md
| First name | Last name |
| ---------- | --------- |
| Max        | Planck    |
| Marie      | Curie     |
```

- **Minimal form** is valid; the delimiter row is required: `-- | --`.
- **Alignment** is set by colons in the delimiter row: `:--` left, `:--:` center, `--:` right, `---` default (left).
- Leading/trailing outer pipes are optional; cell text need not be visually aligned in the source.
- **Escape a literal pipe** inside a cell with `\|`. This is REQUIRED when a cell contains a wikilink alias (`[[Note\|Display]]`) or a sized embed (`![[image.png\|200]]`).
- Cells support inline formatting (bold, links, code, math) but NOT block-level elements.

### 3.10 Horizontal Rules

Three or more of `-`, `*`, or `_` on their own line: `---`, `***`, `___`. Spaces between the characters are allowed (`- - -`). Note: `---` at the very top of a file delimits YAML frontmatter (§5), not a rule.

### 3.11 Footnotes (Obsidian extension)

- **Referenced footnote:** an inline marker `[^label]` plus a definition elsewhere in the document: `[^label]: Footnote content.` Labels may be numbers or words; named footnotes still render as sequential numbers. Definitions are collected and renumbered at the bottom in Reading view.
- **Inline footnote:** `^[Inline footnote text]` placed directly in the text — no separate definition. The caret is OUTSIDE the brackets. **Inline footnotes render only in Reading view, NOT in Live Preview.**

```md
This is a simple footnote[^1].

[^1]: This is the referenced text.

An inline footnote.^[Rendered at the bottom.]
```

### 3.12 Math (LaTeX via MathJax — Obsidian extension)

Math is rendered with **MathJax** using LaTeX notation.

- **Inline math:** wrap in single dollar signs: `This is inline $e^{2i\pi} = 1$.`
- **Block / display math:** wrap in double dollar signs, conventionally on their own lines:

```md
$$
\begin{vmatrix}a & b\\ c & d \end{vmatrix}=ad-bc
$$
```

- MathJax supports standard LaTeX math environments (`\begin{align}`, matrices such as `vmatrix`, Greek letters, etc.).
- UNVERIFIED: the exact rule for distinguishing inline `$` math from a literal currency `$` (e.g. treating a `$` immediately adjacent to a digit as currency, or disallowing whitespace right after the opening `$`) is not stated in the current official basic/advanced formatting pages; treat these as tokenizer edge cases to confirm against a live build rather than fixed spec.

### 3.13 Mermaid Diagrams (Obsidian extension)

A fenced code block with language `mermaid` renders as a Mermaid diagram (flowcharts, sequence, class, state, gantt, etc.):

````md
```mermaid
sequenceDiagram
Alice->>+John: Hello John, how are you?
John-->>-Alice: Hi Alice, I can hear you!
```
````

**Internal links inside diagrams (REQUIRED interface fact):** assign nodes the `internal-link` CSS class to make them link to notes. Obsidian resolves these as internal links.

```md
```mermaid
graph TD
A[Biology]
B[Chemistry]
A --> B
class A,B internal-link;
```
```

For note names containing special characters, quote the node name in the `class` statement, e.g. `class "⨳ special character" internal-link`.

### 3.14 Comments (Obsidian extension)

`%% ... %%` marks a comment. It is visible only in editing view; it is hidden in Reading view (and thus in exports/PDF). Comments may be inline or multi-line:

```md
Visible text %%hidden inline comment%% more visible text.

%%
Multi-line hidden comment.
%%
```

### 3.15 Raw HTML

Inline and block HTML is passed through per CommonMark HTML rules, e.g. `<div>`, `<span>`, `<sup>`, `<sub>`, `<br>`, `<mark>`, `<u>`, `&nbsp;`. For security, unsafe content (`<script>`, arbitrary `<iframe>` sources, inline event-handler attributes, and certain elements/attributes) is sanitized/stripped; safe tags and `style` attributes are generally honored. Markdown inside a raw HTML block is not reparsed. Exact HTML behavior can differ slightly between editing and Reading view.

### 3.16 Escaping Special Characters

Precede a Markdown-significant character with a backslash `\` to render it literally: `\*`, `\_`, `\#`, `` \` ``, `\|`, `\~`, `\[`, `\]`. Example: `\*\*not bold\*\*` renders the literal text `**not bold**`. Escaping the period in a would-be ordered list (`1\.`) prevents list formation. Escaping `\|` is required for literal pipes inside table cells (§3.9).

### 3.17 Block Identifiers (`^id`) (Obsidian extension)

A block ID attaches a stable anchor to a block so it can be linked or embedded (link/embed semantics are specified in §4).

- **Paragraph:** append ` ^id` at the END of the paragraph's last line, preceded by a space: `Some text. ^37066d`.
- **List item:** append after the item text: `- List item ^37006f`.
- **Structured blocks (blockquote, callout, table, multi-line block):** place `^id` on its own line immediately after the block, separated by a blank line.
- **Allowed characters:** Latin letters, numbers, and dashes (e.g. `^quote-of-the-day`).
- Auto-generated IDs are typically 6-character alphanumeric strings (observed behavior; not a fixed documented guarantee).
- **Referencing:** `[[Note#^id]]` links to the block; `![[Note#^id]]` embeds it (see §4).

### 3.18 Emoji

Unicode emoji may be typed or pasted directly and render as-is. Obsidian provides an emoji picker/autocomplete. Raw shortcode text (e.g. `:smile:`) is not universally auto-converted to emoji in the rendered document; conversion is offered through the emoji picker.

### 3.19 Links, Embeds, Tags, Properties (syntax pointers — semantics in §4/§5)

These Obsidian syntaxes are referenced above; full behavior is defined in later sections.

| Construct | Syntax | Section |
|---|---|---|
| Internal wikilink | `[[Note name]]`, alias `[[Note name\|Display]]`, heading `[[Note#Heading]]`, block `[[Note#^id]]` | §4 |
| Markdown link (internal) | `[Display](Note%20name.md)` | §4 |
| External link | `[Display](https://example.com)`; bare autolink `<https://example.com>`; escape URL spaces as `%20` or wrap in `< >` | §4 |
| Obsidian URI link | `[Display](obsidian://open?vault=VaultName&file=Note.md)` | §4 |
| Embed / transclusion | `![[Note]]`, `![[image.png]]`, sized `![[image.png\|100]]` or `![[image.png\|100x80]]` | §4 |
| External image (with sizing) | `![alt](https://url.jpg)`, width `![alt\|100](url)`, width×height `![alt\|100x145](url)` (the size token goes INSIDE the alt brackets) | §4 |
| Tag | `#tag`, nested `#parent/child` | §5 |
| YAML frontmatter / properties | leading `---` … `---` block at file top | §5 |

### 3.20 Standard vs Obsidian-Specific — Quick Classification

| Category | Elements |
|---|---|
| CommonMark (standard) | paragraphs, ATX/Setext headings, `*`/`_` emphasis, blockquotes, inline & fenced code, lists, horizontal rules, backslash escapes, raw HTML, `[text](url)` links |
| GFM additions | `~~strikethrough~~`, `- [ ]` task lists, pipe tables with alignment, autolinks |
| Obsidian extensions | `==highlight==`, callouts `> [!type]`, wikilinks `[[ ]]`, embeds `![[ ]]`, `#tags`, block IDs `^id`, `%%comments%%`, inline footnotes `^[…]`, LaTeX math `$…$` / `$$…$$`, `mermaid` blocks, custom checkbox statuses, YAML "properties" |

### 3.21 Platform & Version Notes

- Live Preview and Reading view are available on both desktop and mobile; parsing rules are identical across platforms.
- Reading-view-only rendering: inline footnotes (`^[…]`) render only in Reading view; comments (`%% %%`) are hidden in Reading view and exports.
- *Strict line breaks* is a per-vault Editor setting (default OFF) that changes single-newline handling as described in §3.1.


## 4. Internal Linking & the Link Graph

Links are Obsidian's defining, first-class feature. Every note may reference any other file in the vault, and Obsidian derives a live, bidirectional graph of these references from its metadata cache. This section specifies the two link formats, aliases and display text, links to headings and blocks, embeds/transclusion, resolution rules, automatic updating, and the Backlinks/Outgoing Links panes.

All syntax and file-format items below are **REQUIRED EXTERNAL INTERFACE/FORMAT facts**: the clone MUST read and write these exact syntaxes to interoperate with real Obsidian vaults.

### 4.1 Link formats (REQUIRED EXTERNAL SYNTAX)

Obsidian supports two on-disk link syntaxes. Both MUST be recognized when reading; the **generated** format is controlled by a setting.

| Format | Syntax | Notes |
|---|---|---|
| Wikilink (default) | `[[Three laws of motion]]` | More compact; Obsidian's default output |
| Wikilink with extension | `[[Three laws of motion.md]]` | `.md` extension optional; REQUIRED for non-Markdown files, e.g. `[[Figure 1.png]]` |
| Markdown link | `[Three laws of motion](Three%20laws%20of%20motion)` | Destination MUST be URL-encoded (spaces → `%20`); `.md` extension optional, e.g. `[Three laws of motion](Three%20laws%20of%20motion.md)` |

- **Setting:** `Settings → Files and links → Use [[Wikilinks]]`. When **enabled** (default) Obsidian generates Wikilinks; when **disabled** it generates standard Markdown links instead. The `[[` autocomplete still works either way and emits the format the setting selects. Reading always accepts both formats regardless of the setting.
- Per Obsidian's docs, a link string that contains any of these characters "may not work as a link": `#`, `|`, `^`, `:`, `%%`, `[[`, `]]`. These characters therefore MUST NOT appear literally in a wikilink target/display.

```md
[[My note]]                          %% wikilink %%
[My note](My%20note.md)              %% markdown link, URL-encoded %%
[[folder/subfolder/My note]]         %% path inside vault %%
```

### 4.2 Display text / aliases

An inline display (alias) overrides the shown text without changing the target.

```md
[[Internal links|custom display text]]   → renders "custom display text"
[[Example#Details|Section name]]         → aliased link to a heading
[Custom name](Example.md)                → markdown equivalent
```

**Escaping the pipe inside tables.** Because `|` is the Markdown table cell delimiter, a wikilink alias inside a table cell MUST escape the pipe as `\|`, otherwise the pipe is parsed as a column break:

```md
| Column A            | Column B |
| ------------------- | -------- |
| [[Note\|Alias]]     | value    |
```

**Frontmatter aliases (REQUIRED FORMAT).** A note may declare persistent alternate names in its YAML frontmatter using the `aliases` property, formatted as a YAML list:

```md
---
aliases:
  - Doggo
  - Woofer
  - Yapper
---
```

- When typing a link, alias suggestions appear in autocomplete with a **curved-arrow icon** next to them. Selecting an alias generates `[[Note Name|alias]]` (canonical target + alias as display text), **not** `[[alias]]`, to preserve interoperability with other applications that use the Wikilink format.
- Aliases participate in unlinked-mention detection (§4.8/§4.9). Aliases are also surfaced by the Quick Switcher as ways to locate the note.

### 4.3 Links to headings and subheadings

Use `#` to target a heading within a note. Chain multiple `#` segments to disambiguate a subheading by its heading path.

| Target | Syntax |
|---|---|
| Heading in another note | `[[About Obsidian#Links are first-class citizens]]` |
| Heading in the current note | `[[#Preview a linked file]]` |
| Subheading (heading path) | `[[Help and support#Questions and advice#Report bugs and request features]]` |
| Search all headings vault-wide while typing | `[[## header]]` (double-hash triggers vault-wide header search; e.g. `[[## team]]` finds headers containing "team") |

Heading text after the `#` is matched against the target note's heading text.

### 4.4 Block references (REQUIRED EXTERNAL SYNTAX)

A **block** is a unit of content (paragraph, list item, blockquote, table, code block, etc.). A block is given an identifier by appending a caret + id.

- **Defining an anchor:**
  - For a **paragraph**, append `^block-id` at the end of the line.
  - For a **structured block** (table, blockquote, code block), place `^block-id` on its own line with a blank line before and after.
  - For a **list item**, place `^block-id` directly on the bullet.
- **Human-readable ids** may use only Latin letters, numbers, and dashes: `^quote-of-the-day`.
- **Auto-generated ids:** when a block link is created via the linking UI (type `[[Note#^` and pick a block), Obsidian appends a short random alphanumeric id to the target block if it has none — e.g. `^37066d` or `^b15695` (examples are 6 characters; exact length is UNVERIFIED as a guaranteed constant).
- **Linking to a block:** `[[2023-01-01#^37066d]]` or `[[Note#^quote-of-the-day]]`.
- **Search blocks vault-wide while typing:** `[[^^` triggers a vault-wide block search (e.g. `[[^^block]]`).

```md
This is the paragraph I want to reference. ^quote-of-the-day

See [[Note#^quote-of-the-day]].
```

Block references are Obsidian-specific and are not part of standard Markdown.

### 4.5 Embeds / transclusion (REQUIRED EXTERNAL SYNTAX)

Prefixing any internal link with `!` embeds (transcludes) the target's rendered content inline instead of showing a clickable link. Embedded content updates when the source changes.

| Embed target | Syntax |
|---|---|
| Entire note | `![[Internal links]]` |
| A heading section | `![[Internal links#Heading name]]` |
| A specific block | `![[Internal links#^b15695]]` |
| A list by block id | `![[My note#^my-list-id]]` (first tag the list with `^my-list-id`) |
| Canvas file | `![[My canvas.canvas]]` (displays shapes only, not card text) |

**Images.** Embedding renders the image; an optional pipe value sets its size in pixels:

| Syntax | Effect |
|---|---|
| `![[Engelbart.jpg]]` | Native size |
| `![[Engelbart.jpg\|100]]` | Width 100 px, height scaled proportionally |
| `![[Engelbart.jpg\|100x145]]` | Width 100 px × height 145 px |
| `![250](https://example.com/image.jpg)` | External image (Markdown form), width 250 px |

For **external Markdown image links**, size is set via the alt-text position, not a pipe: `![width](url)` or `![widthxheight](url)` (e.g. `![100x145](https://example.com/image.jpg)`).

**PDFs.** Embed a document, optionally targeting a page or setting a display height:

| Syntax | Effect |
|---|---|
| `![[Document.pdf]]` | Embed whole PDF |
| `![[Document.pdf#page=3]]` | Open at page 3 |
| `![[Document.pdf#height=400]]` | Constrain embed to 400 px tall |

**Audio / video** are embedded with a player, e.g. `![[Excerpt from Mother of All Demos (1968).ogg]]`. On **desktop**, dragging and dropping a supported file into a note automatically inserts an embed link.

### 4.6 Link resolution rules

**New link format setting.** `Settings → Files and links → New link format` controls the path Obsidian writes when generating a link. Options:

| Option | Behavior |
|---|---|
| Shortest path when possible (default) | Uses just the note name when it is unique in the vault; falls back to a longer path only when the name is ambiguous. Note: the wikilink `[[file]]` still resolves anywhere in the vault by name. |
| Relative path to file | Path relative to the current note's folder (e.g. `../notes/My note`); `[[file]]` refers to a file in the current file's folder |
| Absolute path in vault | Full path from the vault root; `[[file]]` refers to a file at the vault root |

**Matching rules.**
- Note-name matching is effectively **case-insensitive** (`[[my note]]` resolves to `My Note.md`). (Behavior observed in Obsidian; not stated verbatim in the cited help pages.)
- With "Shortest path when possible", if two notes share the same base name, Obsidian disambiguates by writing a longer path.
- The `.md` extension is optional in links to Markdown notes; non-Markdown targets require the extension.

**Unresolved ("ghost") links.** A link whose target does not exist is rendered in a distinct, muted style (unresolved-link color). Clicking an unresolved link **creates** the target note (at the location implied by the current New link format / default new-note location) and opens it. Unresolved links are still tracked in the metadata cache and appear in Graph view as placeholder nodes.

### 4.7 Automatic link updating

**Setting:** `Settings → Files and links → Automatically update internal links` (default on; when disabled, Obsidian prompts instead of updating silently).
- When a note or file is **renamed or moved** within Obsidian, every link and embed that points to it MUST be rewritten across the vault so references stay valid.
- Renaming a **heading** does **not** automatically update `#heading` links; only file rename/move is covered.
- Updates apply to both Wikilink-format and Markdown-format links.

### 4.8 Backlinks (core plugin)

The Backlinks pane shows incoming references to the active note. It distinguishes two categories:

- **Linked mentions** — notes that contain an actual internal link (`[[This note]]` or an embed) pointing to the active note.
- **Unlinked mentions** — notes where the active note's **name (or one of its aliases) appears as raw text** but is not linked.

**Actions and options:**
- Each unlinked mention offers a **Link** action that converts the raw text into a proper internal link; linking an alias mention produces `[[Note|alias]]` with the alias as display text.
- Files matching the vault's **Excluded files** patterns do not appear under Unlinked mentions.
- Four display options: **Collapse results** (expand/collapse each note's mentions), **Show more context** (full paragraph vs. truncated), **Change sort order**, **Show search filter** (a text field to filter mentions with search syntax).

**Commands (Command palette):**

| Command | Effect |
|---|---|
| `Backlinks: Show backlinks` | Makes the Backlinks tab visible |
| `Backlinks: Open backlinks for the current note` | Opens a linked backlinks tab in a separate panel |
| `Backlinks: Toggle backlinks in document` | Appends the backlinks panel to the bottom of the note instead of the sidebar |

The **Backlink in document** setting (under the Backlinks plugin options) auto-toggles in-document backlinks when opening notes.

### 4.9 Outgoing links (core plugin)

The Outgoing Links pane is the inverse of Backlinks, listing references **from** the active note. Its tab lives in the right sidebar.

- **Links** — all links in the active note (resolved and unresolved). Links inside code blocks do **not** appear under the Links section.
- **Unlinked mentions** — text in the current note matching another note's name or alias but not yet linked; helps discover linking opportunities you overlooked. You can still create a link from an unlinked mention that occurs inside a code block. Files matching **Excluded files** are omitted. For an ambiguous name, hover over the button with the note's name to reveal the full path.

### 4.10 Derivation from the metadata cache

All link data is derived from Obsidian's live **metadata cache**, which parses each note for its links, embeds, headings, block ids, tags, and frontmatter. The Backlinks, Outgoing Links, and Graph views read from this cache and update reactively: editing, creating, renaming, or deleting any note re-parses the affected files and refreshes the resolved/unresolved link sets and mention lists without a manual reload. Resolved links, unresolved links, and embeds are tracked separately so the graph can render existing notes, ghost nodes, and attachments distinctly.


## 5. Tags & Properties (Frontmatter / Metadata)

This section specifies Obsidian's two metadata systems: **tags** (lightweight labels usable inline or via a property) and **properties** (typed YAML frontmatter key–value pairs). Both feed the vault-wide metadata cache that powers Search, Graph view, Bases, templates, and community plugins. All on-disk formats and user-facing syntax below are **REQUIRED EXTERNAL INTERFACE/FORMAT facts** — a clone MUST match them exactly to interoperate with real Obsidian vaults.

### 5.1 Tags

#### 5.1.1 Inline tag syntax (REQUIRED)
A tag is created by writing `#` immediately followed by a keyword, e.g. `#meeting`. The `#` and the keyword MUST be contiguous (no intervening space). Inline tags may appear anywhere in the note body.

```markdown
This is a note about #project/alpha and #meeting notes. #todo
```

Disambiguation from headings: `# Heading` (a `#` followed by a space at the start of a line) is a Markdown heading, not a tag. `#tag` (no space) is a tag. To be parsed as a tag, `#` must be at the start of a line or preceded by whitespace.

#### 5.1.2 Allowed characters (REQUIRED)
A tag name MAY contain:

| Allowed | Notes |
|---|---|
| Alphabetical letters | `A–Z`, `a–z` |
| Numbers | `0–9` |
| Underscore | `_` |
| Hyphen | `-` |
| Forward slash | `/` — denotes nesting (see 5.1.4) |
| Unicode characters, including emoji | Accepted |

**Rules / restrictions (REQUIRED):**
- **Must contain at least one non-numerical character.** `#1984` is INVALID (not parsed as a tag); `#y1984` is VALID.
- **No blank spaces.** Multi-word tags MUST use one of: `#camelCase`, `#PascalCase`, `#snake_case`, or `#kebab-case`.
- Any character not in the allowed set terminates the tag; the tag ends at the first disallowed character.

#### 5.1.3 Case behavior (REQUIRED)
Tags are **case-insensitive**: `#tag` and `#TAG` are identical for matching and search. For **display**, a tag is shown with the casing it was **first created** with (as surfaced in the Tags view). A clone MUST fold case for equality/search but retain first-seen casing for display and autocomplete.

#### 5.1.4 Nested tags (REQUIRED)
Use `/` to create a hierarchy, e.g. `#inbox/to-read` and `#inbox/processing`. Each `/`-separated segment is one level. Behavior:
- The Tags view groups nested tags under their parent as a collapsible tree.
- Searching a parent matches all descendants: `tag:inbox` matches `#inbox`, `#inbox/to-read`, and `#inbox/processing`.
- In Bases, a parent-tag query matches nested children.

#### 5.1.5 Tags in frontmatter / the `tags` property (REQUIRED)
Tags may also be declared via the `tags` property in YAML frontmatter. In frontmatter, the leading `#` is **omitted**. The documented form is a YAML list:

```yaml
---
tags:
  - recipe
  - cooking
  - project/alpha
---
```

Obsidian also accepts these equivalent forms and normalizes them:

```yaml
tags: recipe cooking          # space-separated
tags: [recipe, cooking]       # YAML flow sequence
tags: recipe                  # single scalar (one-item list)
```

The legacy singular key `tag` is deprecated but still read for backward compatibility (see 5.2.7). A note's effective tag set is the **union** of its inline `#tags` and its `tags` property; both are equal members of the same tag namespace, both appear in the Tags view, and both satisfy `tag:` search (see 5.2.10).

#### 5.1.6 The Tags view
Provided by a core plugin. Opened via the Command palette command **Tags: Show tags** (also available as a sidebar tab). Behavior:
- Lists every tag in the vault with an occurrence **count** beside each.
- Displays nested tags as an expandable/collapsible hierarchy under their parents.
- Clicking a tag opens global Search filtered to that tag.
- Supports sorting (e.g. by name and by frequency/count).

#### 5.1.7 Searching & filtering by tag (REQUIRED)
Global Search operator: `tag:#meeting` (the documented example). The `#` may be omitted (`tag:meeting`). Clicking any tag in a note or in the Tags view runs this search. Parent queries are hierarchy-inclusive: `tag:inbox` matches all descendants. Tags are also queryable in Bases and metadata-cache–based community plugins.

#### 5.1.8 Rename / refactor
Obsidian supports renaming a tag across the vault, updating occurrences in place. *(Exact command/menu label unverified — see uncertainties.)*

### 5.2 Properties (YAML Frontmatter / Metadata)

#### 5.2.1 The frontmatter block (REQUIRED)
Properties are stored in a **YAML frontmatter block** that MUST be the very first content in the file, delimited by a line containing exactly three hyphens (`---`) above and below:

```yaml
---
title: A New Hope
year: 1977
tags:
  - sci-fi
  - classic
---
```

Rules:
- The opening `---` MUST be the first line of the file (no blank lines or content before it).
- Each property is `name: value` — the name is separated from the value by a **colon followed by a space**.
- Property names MUST be unique within a note.
- If the block is absent or malformed, the note simply has no properties.

#### 5.2.2 Properties editor UI vs. raw source
By default Obsidian renders the frontmatter as a structured **Properties editor** at the top of the note (typed rows with add/edit/reorder controls) rather than raw YAML. Display is configurable at **Settings → Editor → Properties in document**:

| Mode | Behavior |
|---|---|
| **Visible** (default) | Structured properties UI shown at the top of the note |
| **Hidden** | Properties hidden in the note; edited via the Properties sidebar view |
| **Source** | Properties shown as plain-text YAML |

The underlying file always stores YAML regardless of display mode.

Editing commands / default hotkeys (desktop; `Cmd` on macOS, `Ctrl` on Windows/Linux):

| Action | Default hotkey |
|---|---|
| Add file property | `Cmd/Ctrl` + `;` |
| Delete property | `Cmd/Ctrl` + `Backspace` |
| Focus / exit a property field | `Escape` |
| Move from properties to the editor | `Alt` + `Down arrow` |

"Add file property" is also available from the note's more-options (three-dot) menu and the tab right-click menu, and a block can be started by typing `---` at the beginning of a file.

#### 5.2.3 Property types (REQUIRED)
Obsidian defines **seven** user-facing property types. Each maps to an internal type token stored in `.obsidian/types.json` (5.2.6):

| UI type | Internal token | YAML storage | Notes |
|---|---|---|---|
| Text | `text` | Single-line string | No Markdown rendering. Supports URLs and internal links (links MUST be quoted). Hashtags in a Text property do **not** create tags. |
| List | `multitext` | Hyphen-prefixed list items | Values may be text, numbers, and internal links |
| Number | `number` | Bare integer or decimal (`1977`, `3.14`) | Must be a **literal** number, not an expression with operators; enables arithmetic/sort in Bases |
| Checkbox | `checkbox` | `true` / `false` | Interactive checkbox in Live Preview |
| Date | `date` | `YYYY-MM-DD` | Displayed per OS date/time format; links to daily notes when the Daily notes plugin is enabled |
| Date & time | `datetime` | `YYYY-MM-DDTHH:MM:SS` | Displayed per OS date/time format |
| Tags | `tags` | List of tag names | Special type used **exclusively** by the `tags` property; cannot be assigned to other property names |

The `aliases` property uses its own reserved internal token `aliases` (a constrained list); it presents as a List in the UI but is stored with the `aliases` token (see 5.2.6).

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

#### 5.2.4 Type coercion, lists, and limitations
- A property's type is a **vault-wide** attribute keyed by property **name**. Once a name is assigned a type, all properties with that name across the vault use that type.
- If a value does not match the declared type, Obsidian stores the raw YAML and may flag/coerce it in the editor.
- `multitext` (List) accepts text, numbers, and internal links as items. A single scalar under a list-typed name is treated as a one-item list.
- `number` requires a literal number; quoted numeric strings are treated as text.
- **Nested properties** (mappings within a property value) are **not supported**; only flat `name → scalar/list` values.
- **Markdown within property values is not supported** (an intentional limitation — properties are meant for small, atomic values).
- **Bulk-editing** of properties across many notes is not a built-in feature.

#### 5.2.5 Internal links inside properties (REQUIRED)
`[[wikilinks]]` are supported in Text and List properties but MUST be **quoted** so YAML does not misparse the brackets:

```yaml
---
link: "[[Episode IV]]"
related:
  - "[[The Empire Strikes Back]]"
  - "[[Return of the Jedi]]"
---
```

Links declared this way are indexed as real links (they appear in backlinks, the Graph view, and the metadata cache), unlike plain-text values.

#### 5.2.6 Property-type registry — `.obsidian/types.json` (REQUIRED)
The vault stores manually-assigned property types in `.obsidian/types.json`. The file contains a single top-level `"types"` object mapping property name → internal type token. Only names whose type was explicitly assigned are listed; unlisted properties have their type **inferred** from their values.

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

Valid token values: `text`, `multitext`, `number`, `checkbox`, `date`, `datetime`, `tags`, `aliases`.

#### 5.2.7 Reserved / recognized keys (REQUIRED)
Default properties recognized by Obsidian:

| Property | Internal token | Effect |
|---|---|---|
| `tags` | `tags` | Adds the note to those tags (union with inline `#tags`); feeds the Tags view and `tag:` search |
| `aliases` | `aliases` | Alternative note names; `[[wikilink]]` autocomplete and Quick Switcher resolve to the note by any alias |
| `cssclasses` | `multitext` | Applies the listed CSS class names to the note's rendered view, enabling per-note styling via CSS snippets/themes |

**Deprecated singular legacy keys** (still read for backward compatibility; replaced by the plural forms above as of Obsidian 1.9+): `tag` → `tags`, `alias` → `aliases`, `cssclass` → `cssclasses`.

Obsidian Publish additionally recognizes: `publish` (controls whether a note is published), `permalink` (custom URL slug), `description` (social/preview text), and `image` / `cover` (social-preview graphic).

#### 5.2.8 JSON frontmatter normalization (REQUIRED)
Frontmatter may be authored as a JSON object, e.g. `{"tags": ["journal"], "publish": false}`. Obsidian reads and interprets the JSON block and **saves it as YAML**. A clone SHOULD accept JSON-shaped frontmatter and re-serialize it as YAML.

#### 5.2.9 How properties feed the system
- **Metadata cache:** All properties (name, typed value, links, tags) are parsed into a per-file metadata index consumed by core features and exposed to plugins via the API.
- **Search:** Properties are queryable via Search (property name/value filters), in addition to `tag:`.
- **Bases:** `.base` files read properties as columns/fields; typed values enable typed operations (numeric compare, date sort, tag/list membership).
- **Templates:** Frontmatter interacts with templating; where a template's frontmatter is inserted into a note that already has properties, the property sets are combined rather than the template wholesale-replacing existing properties. *(Exact merge/conflict semantics unverified — see uncertainties.)*

#### 5.2.10 Relationship between inline tags and the `tags` property (REQUIRED)
Inline `#tags` and `tags`-property values populate the **same** tag namespace: identical names collapse to one tag, both contribute to Tags-view counts, and both satisfy `tag:` searches and Bases tag queries. The `tags` property is the structured-metadata way to attach tags; inline `#tags` are the in-prose way. Neither is subordinate — a note's tag set is the union of the two.


## 6. Editor: Modes & Editing Behavior

A Markdown note in Obsidian is presented through one of two **views**, and the editing view has two **modes**. The clone MUST implement all three presentations and the exact toggling behavior below.

Terminology note (REQUIRED to match Obsidian's vocabulary): Obsidian's own model is "**Views** toggle between reading and editing, while **modes** control how Markdown displays during editing." Thus there are two views (Reading, Editing) and, inside Editing, two modes (Live Preview, Source).

### 6.1 Views and modes: the three presentations

| Presentation | Type | Editable? | Markdown syntax visible? |
|---|---|---|---|
| **Reading view** | View | No (read-only) | No — fully rendered |
| **Editing view → Live Preview** | View + mode | Yes | Hidden except on the active line/selection |
| **Editing view → Source mode** | View + mode | Yes | Yes — all raw Markdown always shown |

- **Reading view** presents the note fully rendered as formatted output (headings, bold, links resolved to titles, embeds expanded, images shown, callouts/math/code rendered), with no raw Markdown syntax — described by Obsidian as "a clean, readable format for focused review." It is read-only; the user cannot type into it. Its rendering pipeline is post-processed and plugin-extensible (deferred to Section 14).
- **Editing view** is where text is authored. It always operates in exactly one **editing mode**:
  - **Live Preview** — "Shows formatted text inline while hiding most Markdown syntax." Syntax markup (`**`, `#`, `- [ ]`, `[[…]]`, image/embed syntax, etc.) is replaced by rendered widgets, EXCEPT on the line(s) touched by the cursor or selection, where the raw source is revealed so it can be edited.
  - **Source mode** — "Displays all Markdown syntax exactly as written"; nothing is rendered inline. This is a plain, syntax-highlighted text view for users who prefer plain text or need precise character-level control.

REQUIRED BEHAVIORAL FACT: Reading view is a distinct view from the editing modes. Live Preview and Source mode are two *modes within* the editing view, not separate views.

### 6.2 Live Preview rules (exact behavior)

When the editing view is in Live Preview, the clone MUST:

1. **Replace inline syntax with rendered widgets** on every line that is not "active." Examples: `**bold**` shows as bold text with the asterisks hidden; `# Heading` shows as a large heading with `# ` hidden; `[[Note|Alias]]` shows as a clickable link labelled "Alias"; `- [ ] task` shows a rendered checkbox; `> [!note]` renders a callout box; `$…$` / `$$…$$` render math; `![[image.png]]` and `![](url)` render the embedded image/note inline; fenced code blocks render as highlighted code blocks; tables render as tables.
2. **Reveal raw source on the active line/selection.** When the cursor enters a span of formatted content (or a selection covers it), the underlying Markdown syntax for that line/block becomes visible and editable. Moving the cursor away re-collapses it to the rendered widget. This "reveal on cursor" behavior is the defining difference between Live Preview and Reading view.
3. **Render block-level embeds, images, callouts, and math inline**, matching Reading view output, while keeping the surrounding text editable.

Source mode does none of the above: it always shows the literal characters. Source mode is useful for editing frontmatter, complex tables, HTML, or wherever exact character control is needed.

### 6.3 Toggling views and modes

REQUIRED INTERFACE FACTS — the clone MUST provide all of these entry points:

| Action | Mechanism |
|---|---|
| Toggle Reading view ↔ Editing view (current note) | Hotkey `Ctrl/Cmd + E`; command **"Toggle reading view"**; the view-switcher icon in the upper-right of the note; the interactive editing-mode item in the status bar |
| Switch Live Preview ↔ Source mode | Command **"Toggle Live Preview/Source mode"**; the view-switcher icon (upper-right); the status-bar mode indicator |
| Open editing and reading side-by-side | Hold `Ctrl/Cmd` and click the view-switcher icon (opens a linked split showing both Editing and Reading views simultaneously) |

Notes:
- The `Ctrl/Cmd + E` hotkey toggles between reading and editing; it is the primary shortcut confirmed by official docs.
- The view/mode toggle is **per-note (per-tab)**: switching one open note does not change others.

### 6.4 Global defaults (Settings → Editor)

REQUIRED SETTINGS — names confirmed against the official settings documentation; defaults as noted:

| Setting | Options | Default |
|---|---|---|
| **Default view for new tabs** | Editing view / Reading view | Editing view |
| **Default editing mode** | Live Preview / Source mode | Live Preview |

New notes/tabs open using these defaults. A note's per-tab override (set via any toggle in 6.3) persists for that tab for as long as the tab is open.

UNVERIFIED (could not confirm exact setting names/defaults against official docs): a distinct "Always focus new tabs" toggle and a "Show editing mode in status bar" toggle. The clone MAY provide equivalents, but these specific labels/defaults are not confirmed here — treat as unverified.

### 6.5 Per-note override

UNVERIFIED / not a core default: Obsidian's core does **not** expose an official YAML frontmatter key to force a specific view or editing mode per note; the shipped `cssclasses` property affects styling only. Per-note default-view overrides are commonly achieved via community plugins. The reliable core mechanism for a per-note override is the manual per-tab toggle in 6.3, which the app remembers for that open tab. (If the clone adds a frontmatter override, it MUST be labeled an extension, not Obsidian-standard.)

### 6.6 Editor affordances the clone MUST replicate

These behave in the editing view (both modes unless noted). Toggle settings live under **Settings → Editor**. Setting names below are confirmed against the official settings documentation; defaults marked UNVERIFIED could not be confirmed to the digit/state from official sources.

#### Auto-pairing and smart typography
- **Auto-pair brackets** (default on): typing `(`, `[`, `{` inserts the matching closing character; typing over a selection wraps it; typing the closing char when it is already next skips over it; backspacing an empty pair deletes both. (Official name: "Auto-pair brackets".)
- **Auto-pair Markdown syntax** (default on): applies the same wrapping/skip behavior to Markdown emphasis/code symbols (`*`, `_`, `` ` ``) and quotes. (Official name: "Auto-pair Markdown syntax".)

#### Lists and checkboxes
- **List continuation**: pressing `Enter` at the end of a list item creates a new item of the same type; ordered lists auto-increment the number. Pressing `Enter` on an *empty* item ends the list (removes the marker).
- **Smart lists** (default on): automatically manages indentation and list-item placement / renumbering when items are added, removed, or reordered. (Official name: "Smart lists".)
- **Indent / outdent**: `Tab` indents (nests) the current or selected list item(s); `Shift+Tab` outdents. Works on multi-line selections.
- **Soft line break inside a list item**: `Shift+Enter` inserts a line break without starting a new item or disrupting numbering.
- **Checkbox toggling by click**: clicking a rendered checkbox toggles the task between `- [ ]` (unchecked) and `- [x]` (checked) in both Reading view and Live Preview, writing the change back to the Markdown source.

#### Folding
- **Fold heading** (default on): allows folding all content under a heading via the collapse icon next to it.
- **Fold indent** (default on): allows folding indented sections such as lists.
- Fold/unfold by clicking the collapse arrow that appears on hover at the left of a heading or indented block. A folded section shows a persistent arrow indicator.
- Commands (names UNVERIFIED against official docs; commonly: "Fold all headings and lists", "Unfold all headings and lists", "Fold more", "Fold less"). Fold state persists per note.

#### Paste behaviors
- **Paste a URL over a text selection** → wraps the selection as a Markdown link `[selected text](pasted-url)`. (Behavior confirmed; the exact version it became native — draft claimed "v1.11" — is UNVERIFIED.)
- **Paste rich text / HTML** → converted to equivalent Markdown when **Convert pasted HTML to Markdown** is on (default on); links, headings, bold/italic, lists, and tables map to Markdown. (Official name: "Convert pasted HTML to Markdown".)
- **Paste as plain text** ignores conversion and inserts raw text: `Ctrl/Cmd + Shift + V`.
- **Paste or drag-and-drop an image/file** → the file is saved into the vault's attachment folder and an embed reference is inserted at the cursor (`![[image.png]]` for internal links, or `![](path)` depending on link settings). Attachment-folder resolution and link-format settings are specified in the file-management/links sections.

#### Other affordances
- **Spellcheck** (default on) with configurable **Spellcheck languages**; misspellings are underlined and right-click offers corrections. (Official names: "Spellcheck", "Spellcheck languages".)
- **Readable line length** (default on) constrains the editor's text column width. (Official name: "Readable line length".)
- **Strict line breaks** (default off) — when on, a single newline is not treated as a line break in reading view, matching CommonMark hard-break rules. (Official name: "Strict line breaks".)
- **Show line numbers** (default UNVERIFIED, believed off) displays line numbers in the gutter. (Official name: "Show line numbers".)
- **Show indentation guides** (default UNVERIFIED, believed on) shows vertical relationship lines between nested items. (Official name: "Show indentation guides".)
- **Right-to-left (RTL)** (default off) sets default text direction. (Official name: "Right-to-left (RTL)".)
- **Indent using tabs** (default on — tabs; when off, indentation uses spaces). (Official name: "Indent using tabs".)
- **Tab indent size / indent visual width** (default believed 4): the visual/character width of an indent. (Setting label and default UNVERIFIED against official docs.)
- **Properties in document** controls whether YAML frontmatter is shown as a rendered properties panel, as raw source (YAML), or hidden. (Official name: "Properties in document".)

#### Vim key bindings
- **Vim key bindings** is an optional toggle in Settings → Editor (default off). When enabled, the editing view uses modal editing (normal/insert/visual modes and common motions/commands). (Official name: "Vim key bindings".)

### 6.7 Programmatic editing surface

REQUIRED CONCEPTUAL FACT for compatibility: the editor is **line- and character-addressable** — positions are expressed as `{ line, ch }` coordinates and ranges as `{ from, to }` (each endpoint a position) — and this editing surface is exposed to plugins through an editor API (get/replace/insert text, selections, cursor, transactions). The full plugin-facing API is specified in Section 14; only the addressing model is noted here so other sections can reference it. This is an interface fact (the coordinate shape plugins depend on), not a prescription of any particular editor engine.


## 7. Workspace, Panes, Tabs & Window UI

This section specifies the window layout system: the arrangement of on-screen regions the user sees, the internal pane/leaf tree that backs them, and every operation for splitting, tabbing, moving, linking, detaching, and saving layouts. Where an on-disk file is named (e.g. `workspace.json`), the **filename and its location inside `.obsidian/`** are REQUIRED EXTERNAL INTERFACE facts the clone MUST reproduce. The internal JSON field layout of those files is NOT officially documented; wherever this section shows field names it labels them **OBSERVED / UNVERIFIED** — reproduce the observable behavior (restore the exact layout on reopen), not necessarily the byte-for-byte schema.

### 7.1 Window Anatomy (Desktop)

An Obsidian vault window is divided into structural regions. Officially named regions (per the Workspace help page) are the **ribbon**, the **left sidebar**, the **right sidebar**, the central **tab groups**, and the **status bar**. From the outside in:

| Region | Location | Contents / Purpose |
|---|---|---|
| **Ribbon** | Vertical strip running down the far-left edge of the app | Clickable action icons for commands (e.g. open Quick switcher, open Graph view, open command palette, Manage workspace layouts). Icons are added/removed by enabling features and plugins. On mobile the ribbon is reached through the navigation-bar ribbon menu (see 7.14). |
| **Left sidebar** | Between the ribbon and the central area; collapsible | A tab-group container holding side panels (File explorer, Search, Bookmarks, Tags, etc.). Can be split into multiple tab groups (see 7.10). |
| **Central area (tab groups)** | Center | One or more tab groups holding the active views (Markdown editor, Graph, Canvas, PDF, etc.). Tab groups can be split vertically or horizontally. |
| **Right sidebar** | Right edge; collapsible | A tab-group container holding contextual panels (Backlinks, Outgoing links, Outline, Tags, local Graph, etc.). Splittable like the left sidebar. |
| **View header** | Top of each tab/view | Shows the view title; hosts navigation (back/forward), the **More options** (ellipsis) menu, and view-specific action icons (e.g. edit/reading toggle, "Open linked view"). |
| **Tab bar** | Top of each tab group | Row of tabs plus the **New tab** (+) button and the tab-group options (down-arrow ⌄) menu. |
| **Status bar** | Bottom-right corner | Contextual info such as word/character count, backlink count, sync status, cursor position, and plugin-contributed items. |

Each sidebar is toggled open/collapsed independently by (a) selecting the left-expand / right-expand (collapse) icon at the sidebar's inner edge, or (b) running the commands **"Toggle left sidebar"** and **"Toggle right sidebar"** (exact command names, confirmed via the command palette). Sidebar widths are drag-resizable and are persisted with the layout. (No default hotkey is assigned to the sidebar-toggle commands out of the box — UNVERIFIED for any specific default key.)

### 7.2 The Leaf / Pane / Split Model (Data Model — behavioral)

Obsidian's workspace behaves as a **tree** of nodes with three node types. The clone MUST implement equivalent behavior (arbitrary nesting of splits, tab groups, and single-view panes). The field names below are **OBSERVED / UNVERIFIED** (not in official docs); the *behavior* is the requirement.

| Node type | Role | Observed key fields |
|---|---|---|
| `split` | Container that divides space among children along one axis | `direction`: `"horizontal"` or `"vertical"`; `children[]` |
| `tabs` | Container holding a set of tabs (a "tab group") | `children[]` (each a leaf); `currentTab` (active tab index) |
| `leaf` | A single **pane** hosting exactly one **view** | `state.type` (view-type id, e.g. `markdown`, `graph`, `canvas`, `search`, `backlink`, `outline`, `localgraph`, `file-explorer`, `tag`, `bookmarks`, `outgoing-link`) and `state.state` (view-specific data such as `file` and `mode`) |

Terminology (official terms in bold): a **tab** is a single view; a **tab group** holds one or more tabs; **splitting** a tab group creates an adjacent group; a **pane/leaf** is the atomic host of one view. There are three top-level trees: the central area (`main`), the `left` sidebar, and the `right` sidebar.

### 7.3 On-Disk Layout Files

The current layout is persisted inside the vault's `.obsidian` configuration folder and is auto-saved whenever the layout changes; it is restored when the vault is reopened.

| File | Purpose | Status |
|---|---|---|
| `.obsidian/workspace.json` | The live **desktop** layout (central + sidebar trees, active tab, recently opened files). Restored on vault reopen. | Filename REQUIRED INTERFACE fact; internal schema OBSERVED / UNVERIFIED |
| `.obsidian/workspace-mobile.json` | The equivalent layout for **mobile**, stored separately so desktop and mobile layouts do not overwrite each other. | Filename REQUIRED INTERFACE fact; internal schema OBSERVED / UNVERIFIED |
| `.obsidian/workspaces.json` | Named saved layouts created by the **Workspaces** core plugin (see 7.12). | Filename OBSERVED / UNVERIFIED (help page does not state the storage path) |

Representative `workspace.json` shape (**OBSERVED / UNVERIFIED** — reproduce the round-trip behavior, not necessarily these exact keys):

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

Behavioral requirements the clone MUST meet regardless of exact schema:
- Sidebar containers persist their **width** and **collapsed** state.
- A markdown view persists its `mode`: `"source"` (Live Preview / Source) or `"preview"` (Reading).
- Closing and reopening a vault restores the exact prior layout, including which view was active.

### 7.4 Tabs — Opening, Closing, Reopening

Default keyboard shortcuts (confirmed against the Tabs help page for the actions marked; others are widely-observed defaults, marked UNVERIFIED):

| Action | Windows/Linux | macOS | Confirmed |
|---|---|---|---|
| New tab (**New tab** + button) | `Ctrl+T` | `Cmd+T` | Yes |
| Recently closed tab (reopen) | `Ctrl+Shift+T` | `Cmd+Shift+T` | Yes (Win/Linux shown as `Ctrl+Shift+T`) |
| Next tab | `Ctrl+Tab` | `Ctrl+Tab` | Yes |
| Previous tab | `Ctrl+Shift+Tab` | `Ctrl+Shift+Tab` | Yes |
| Go to first tab | `Ctrl+1` | `Cmd+1` | Win/Linux Yes; macOS UNVERIFIED |
| Go to tab 2–8 | `Ctrl+2` … `Ctrl+8` | `Cmd+2` … `Cmd+8` | Win/Linux Yes; macOS UNVERIFIED |
| Go to last tab | `Ctrl+9` | `Cmd+9` | Win/Linux Yes; macOS UNVERIFIED |
| Close current tab | `Ctrl+W` | `Cmd+W` | UNVERIFIED (not shown on Tabs page) |

The view header includes **back** and **forward** navigation controls; each tab maintains its own navigation history stack (previously viewed notes/states), navigable with the **"Navigate back"** / **"Navigate forward"** commands.

### 7.5 Opening Links into Panes (Modifier Matrix)

Clicking an internal link with no modifier navigates within the active tab. Modifiers change the destination (REQUIRED behavior, confirmed against the Tabs help page):

| Result | Windows/Linux | macOS |
|---|---|---|
| Navigate in active tab | (no modifier) | (no modifier) |
| Open in new tab | `Ctrl`+click (`Ctrl+Shift`+click while in Source mode) | `Cmd`+click (`Cmd+Shift`+click while in Source mode) |
| Open in new tab group (split) | `Ctrl+Alt`+click | `Cmd+Option`+click |
| Open in new window (pop-out) | `Ctrl+Alt+Shift`+click | `Cmd+Option+Shift`+click |

**Related setting — CORRECTION:** There is **no built-in "Always open in new tab" setting** (that phrase is a community plugin, not core). The relevant built-in setting is **"Always focus new tabs"** under **Settings → Editor**. When enabled (default), a newly opened tab receives focus; when disabled, tabs opened via modifier-click or "open in new tab" open in the background without stealing focus.

### 7.6 Splitting Panes & Tab Groups

- **Split via menu:** Right-click a tab → **"Split right"** or **"Split down"** (confirmed). This creates a new tab group adjacent to the current one (a horizontal or vertical split).
- **Split by drag:** Drag a tab toward an edge (top/bottom/left/right) of a tab group; a highlighted drop zone indicates a new split will be created there. Dropping onto the tab bar reorders/moves the tab within that group instead.
- **Resize:** Hover the border between two tab groups until it highlights, then drag.
- Splits nest arbitrarily.

### 7.7 Moving, Reordering, Stacking, Pinning

- **Reorder tabs:** Drag a tab horizontally within its tab bar; valid positions highlight.
- **Move between groups/sidebars:** Drag a tab into another tab group, into a sidebar, or from a sidebar into the central area. Sidebar panels and central-area views share the same pane model and can be relocated.
- **Stacked tabs — CORRECTION:** The menu item is **"Stack notes"** (not "Stack tabs"), reached via the tab-group options (down-arrow ⌄) menu in the upper-right of a tab group. When enabled, the group's tabs render as overlapping vertical spines that slide open on selection instead of a single-row tab bar. Toggle off to return to normal tabs.
- **Pin tab:** Right-click a tab → **"Pin"**. Links activated from a pinned tab open in a *separate* tab rather than navigating (replacing) the pinned tab. **"Unpin"** restores normal behavior.
- Additional tab context-menu actions include closing other tabs, closing tabs to the right, and moving the tab to a new window.

### 7.8 Linked Views (Linked Panes)

A view can be **linked** to a note's tab so its content follows that tab; when the referenced tab's content changes, the linked view updates in sync. Open one from a note's view header **More options → "Open linked view"**. The available linked views (confirmed) are:

- **Graph view (local)** — a local graph centered on the referenced note (the draft's "Local graph").
- **Backlinks** — backlinks for the referenced note.
- **Outline** — heading outline of the referenced note.

This is distinct from opening the same panels as standalone (unlinked) sidebar tabs.

### 7.9 Pop-out (Detached) Windows

A tab can be detached into its own OS-level window (desktop only):

- Drag a tab outside the main application window to spawn a new window; drag a tab into an existing pop-out window to move it there.
- A command (command-palette entry, e.g. "Move current tab to new window") performs the same action. (Exact command label UNVERIFIED against the help pages.)
- Pop-out windows contain their own tab groups and can be split independently.
- **Pop-out windows are not available on mobile.**

### 7.10 Sidebar Panels (Core Views)

Sidebars host tabs contributed by core and community plugins. By default, plugins create new *tabs* rather than new tab groups. Common core panels:

| Panel | Usual sidebar | Function |
|---|---|---|
| File explorer | Left | Browse/manage vault files and folders |
| Search | Left | Full-text vault search |
| Bookmarks | Left | Saved bookmarks (files, searches, headings, blocks) |
| Tags | Left/Right | Tag list with counts |
| Backlinks | Right | Notes linking to the current note |
| Outgoing links | Right | Links out of the current note |
| Outline | Right | Heading hierarchy of the current note |
| Graph (local) | Right | Graph view; local variant centers on the current note |

Behavior (confirmed): selecting a sidebar tab's icon switches to that panel. Some actions auto-reveal a panel — e.g. selecting a tag opens the Tags panel. A sidebar can be split into multiple tab groups by dragging a tab's icon **above or below** an existing group, so multiple panels are visible at once. To remove a sidebar tab group, close all its tabs or drag them (by their icons) into another group.

### 7.11 Hover Page Preview

The **Page preview** core plugin (enabled by default) shows a popover preview of a linked note when hovering an internal link (in the editor, File explorer, Search, Backlinks, etc.).

- Default behavior: previews appear on hover in most contexts; while editing note text, the preview requires holding `Ctrl` (Windows/Linux) / `Cmd` (macOS) during hover.
- A setting can require the modifier key in **all** contexts before any preview appears.
- Configured under **Settings → Core plugins → Page preview**.

(Exact toggle labels within the plugin settings are UNVERIFIED against the current help pages.)

### 7.12 Saved Workspaces (Workspaces Core Plugin)

The **Workspaces** core plugin lets users save and switch between named application layouts depending on the task (e.g. journaling, reading, writing). Confirmed behavior and names:

- **Ribbon icon:** labeled **"Manage workspace layouts"** (a panels icon).
- **Command:** **"Manage workspace layouts"** (command palette).
- **Save:** open the manager, enter a name, and select save. **To update an existing workspace, save it under the same name** (this overwrites that workspace).
- **Load:** select the target workspace and choose **load**.
- **Delete:** choose the delete option next to the target workspace.
- Storage: help does not state the path; observed to be `.obsidian/workspaces.json` (OBSERVED / UNVERIFIED).
- The plugin is a **core plugin** and must be enabled under Settings → Core plugins before use.

### 7.13 Command-Driven Navigation Entry Points

The layout is fully reachable without a mouse:

- **Command palette** (`Ctrl/Cmd+P`) — run any layout command (split, toggle sidebars, move tab to new window, manage workspace layouts, navigate back/forward).
- **Quick switcher** (`Ctrl/Cmd+O`) — jump to a file by name, opening it in the active/target pane.

(Detailed behavior of these tools is specified in Section 8.)

### 7.14 Mobile UI Differences

Mobile (phone / small tablet) restructures the same model for touch (confirmed against the Workspace and Sidebar help pages):

| Aspect | Mobile behavior |
|---|---|
| Sidebars | Collapsed by default; opened by **swiping** from the left/right edge, selecting the expand icon, or running the sidebar-toggle commands. |
| Navigation bar | A bottom bar that holds the **tab counter** (opens the tab switcher) and the **ribbon menu** entry point. |
| Tabs | Managed through the tab-counter / tab-switcher interface rather than a persistent tab bar. |
| Editor toolbar | A customizable toolbar appears above the on-screen keyboard while editing, exposing user-chosen formatting/insert commands. |
| Layout file | Persisted separately in `.obsidian/workspace-mobile.json`. |
| Pop-out windows | Not available. |

The underlying model is the same tree of splits, tab groups, and panes; the simplified mobile chrome is a presentation difference, not a data-model difference.


## 8. Navigation & Search

This section specifies how users locate notes and content and move around the vault: the **Quick switcher**, the **Command palette**, global **Search** (including the full operator grammar and regular expressions), the search **results UI**, **embedded query blocks**, in-note **find & replace**, and the relationship between search and the metadata cache. Quick switcher, Command palette, and Search are core plugins that ship enabled by default and can be disabled in Settings → Core plugins.

Unless noted, hotkeys are given as `Ctrl` (Windows/Linux) with the macOS equivalent `Cmd` in parentheses. All hotkeys are user-remappable in Settings → Hotkeys. On mobile these features are opened from the command palette / toolbar rather than a hardware keyboard.

---

### 8.1 Quick switcher

The Quick switcher is a modal overlay for opening notes by name.

**Open command / default hotkey:** "Open quick switcher", `Ctrl+O` (`Cmd+O`). Also reachable from the ribbon button or the mobile plus icon.

**Behavior — REQUIRED:**

| Action | Behavior |
|---|---|
| Type text | Filters vault notes by fuzzy match against each note's **name (basename)** and its **aliases** (the `aliases` frontmatter property). The prompt text is "Type to search for a note by name or alias." |
| Empty query | Shows the **most recently opened notes**. |
| `↑` / `↓` | Move the highlight through results. |
| `Enter` | Open the highlighted note. If the typed text matches no note, `Enter` **creates a new note** with that name and opens it. |
| `Shift+Enter` | Force-create a new note with the exact typed name, even when the text matches one or more similarly named notes. |
| `Ctrl+Enter` (`Cmd+Enter`) | Open the selected note in a **new tab**. |

**Excluded files:** Files matching the vault's "Excluded files" patterns (Settings → Files and links) are **deprioritized** (pushed toward the bottom) in Quick switcher results, not fully hidden.

**Performance note (version-sensitive):** The switcher uses a full ranking algorithm but **switches to a simpler result algorithm once the vault reaches 10,000 items** to maintain performance. This threshold may change between versions.

**Heading/block jump (clarification):** The **core** Quick switcher searches *files only* — it does not jump to a heading or block inside a note. The official documentation describes no heading- or block-level navigation for the bundled switcher. Within-note heading navigation is provided by the **Outline** core plugin and by heading/block autocompletion inside links (`[[Note#Heading]]`, `[[Note#^blockId]]` — see the linking section). Heading-mode switching (typing `#` to search headings across files) is a feature of community "Switcher++"-style plugins, not the bundled plugin; treat any `#`/`^` prefix inside the core switcher as UNVERIFIED for the bundled plugin.

---

### 8.2 Command palette

The Command palette runs any registered command (core or plugin) by fuzzy name.

**Open command / default hotkey:** "Open command palette", `Ctrl+P` (`Cmd+P`).

**Behavior — REQUIRED:**

- Type part of a command name; matching uses **fuzzy matching**, so partial letters / initials work — e.g. typing `scf` matches **S**ave **c**urrent **f**ile. `↑`/`↓` to move the highlight, `Enter` to run.
- **Recent commands:** As of v1.8.3, recently used commands appear at the top when the query is empty. While actively filtering, fuzzy matching still applies and shorter/closer command names take priority over recency.
- **Pinned commands:** Configured in Settings → Command palette. To pin: select **"New pinned command"**, choose a command, and press `Enter`. Pinned commands appear at the top of the palette permanently. To unpin: under "Pinned commands", click the cross icon next to the command.
- **Hotkeys:** Any command may instead be bound to a global hotkey (Settings → Hotkeys) to run without opening the palette.
- Only commands that are currently valid in the active context are shown/executable.

---

### 8.3 Global search

Open the search pane with "Search: Search in all files" (`Ctrl+Shift+F` / `Cmd+Shift+F`) or by clicking the search tab in the left sidebar. Search operates over the vault using the metadata cache (see §8.7). Search covers **note content and Canvas content**; excluded-files patterns are omitted from results.

**Case sensitivity:** Search is **case-insensitive by default**. A **Match case** toggle (icon in the search bar) makes the whole query case-sensitive; the `match-case:` / `ignore-case:` operators override case behavior per-term.

#### 8.3.1 Terms, phrases, and boolean grammar — REQUIRED

| Construct | Syntax | Meaning | Example |
|---|---|---|---|
| Plain terms | `word` | Each bare word must appear; multiple words are **AND**-ed. | `meeting work` (both must appear) |
| Exact phrase | `"..."` | Match the quoted phrase literally. | `"star wars"` |
| Escaped quote in phrase | `\"` | Literal quote inside a phrase. | `"they said \"hello\" to each other"` |
| OR | `OR` | Either side matches. | `meeting OR work` |
| NOT | `-` | Exclude the following term/group. | `meeting -work -meetup` |
| Grouping | `( ... )` | Parenthesize sub-expressions. | `meeting (work OR meetup) personal` |
| Negated group | `-( ... )` | Exclude a whole group. | `meeting -(work meetup)` |

**Precedence / nesting:** Whitespace between terms means **AND**. `OR` combines the expressions on either side. `-` negates the immediately following term or `(...)` group. Parentheses set explicit precedence and may be nested. Example: `meeting work OR meetup personal` returns "work meetings or personal meetups", i.e. *(meeting AND work)* OR *(meetup AND personal)*; use parentheses to disambiguate, e.g. `meeting (work OR meetup) personal` requires `meeting`, `personal`, and either `work` or `meetup`.

#### 8.3.2 Scoped operators — REQUIRED

Operators take the form `operator:argument`. The argument may be a bare word, a quoted phrase, a regex, or a parenthesized **nested query** (e.g. `task:(call OR email)`).

| Operator | Purpose | Example |
|---|---|---|
| `file:` | Match text in the **file name**. | `file:.jpg`, `file:202209` |
| `path:` | Match text in the **file path**. | `path:"Daily notes/2022-07"` |
| `content:` | Match text in the **file content** only (excludes name/path). | `content:"happy cat"` |
| `match-case:` | Case-**sensitive** match for this term. | `match-case:HappyCat` |
| `ignore-case:` | Case-**insensitive** match for this term. | `ignore-case:ikea` |
| `tag:` | Match a **tag** (frontmatter or inline `#tag`). Include the `#`. Ignores tags inside code blocks and non-Markdown content. | `tag:#work` |
| `line:(...)` | All terms must appear on **the same line**. | `line:(mix flour)` |
| `block:(...)` | All terms must appear in **the same block**. Parses Markdown, so it can be slower. | `block:(dog cat)` |
| `section:(...)` | All terms must appear in **the same section** (under one heading). | `section:(dog cat)` |
| `task:` | Match within a **task** line (any checkbox state). | `task:call` |
| `task-todo:` | Match within an **incomplete** task (`- [ ]`). | `task-todo:call` |
| `task-done:` | Match within a **completed** task (`- [x]`). | `task-done:call` |

**Properties search — REQUIRED.** Frontmatter properties are queried with square brackets:

| Form | Meaning | Example |
|---|---|---|
| `[property]` | Files that have the property (any value). | `[aliases]` |
| `[property:value]` | Property equals value. | `[status:Draft]` |
| `[property:null]` | Property present but empty. | `[aliases:null]` |
| Value OR logic | Either value matches. | `[status:Draft OR Published]` |
| Numeric comparison | `<` / `>` on numeric property values. | `[duration:<5]`, `[duration:>5]` |

Property queries support sub-queries including parentheses, `OR`, exact matching, and regex. The bracket form (`[name:value]`) is the authoritative property syntax.

#### 8.3.3 Regular expressions — REQUIRED

Wrap a pattern in forward slashes: `/pattern/`. Obsidian uses **JavaScript-flavored** regular expressions. Regex can be combined with operators:

```
/\d{4}-\d{2}-\d{2}/          matches ISO-8601-style dates
path:/\d{4}-\d{2}-\d{2}/     dated paths
file:/^\d/                   file names starting with a digit
```

> UNVERIFIED: whether trailing JS regex flags (e.g. `/pattern/i`) after the closing slash are honored by the search parser is not confirmed by the official Search help page; case sensitivity is instead controlled by the Match case toggle and the `match-case:` / `ignore-case:` operators.

#### 8.3.4 Combined example

```
tag:#project (path:"Work/" OR path:"Clients/") -task-done: content:"due"
```
Files tagged `#project`, under `Work/` or `Clients/`, not matched by a completed task, whose content contains "due".

---

### 8.4 Search results UI — REQUIRED

- **Grouped by file:** Results are grouped under each matching file; each group is collapsible/expandable.
- **Context snippets:** Each match shows surrounding text with the query highlighted. A **"Show more context"** setting expands the surrounding lines; a **"Collapse results"** setting toggles between showing context and file-only rows.
- **Match count:** The pane shows how many files/results matched.
- **Sort order** (dropdown under the search field): `File name (A to Z)`, `File name (Z to A)`, `Modified time (new to old)`, `Modified time (old to new)`, `Created time (new to old)`, `Created time (old to new)`.
- **Copy results:** The three-dot (more options) menu includes **"Copy search results"** (produces a Markdown list of the matching files/links).
- **Explain search term:** A settings (gear-icon) toggle **"Explain search term"** renders a breakdown of how the query was parsed — useful for debugging operator precedence.
- Clicking a result opens the file and scrolls to the match.

---

### 8.5 Embedded search / query blocks — REQUIRED EXTERNAL FORMAT

A note can embed a **live** search whose results render inline in Reading view (and Live Preview). Use a fenced code block whose language is `query`:

````markdown
```query
meeting OR work
```
````

- The block body uses the **same grammar and operators** as the global search pane (phrases, boolean, `file:`, `path:`, `content:`, `tag:`, `line:(...)`, `block:(...)`, `section:(...)`, `task*:`, property brackets, regex), including nested queries such as `task:(call OR email)`.
- Example with operators:

````markdown
```query
tag:#todo -task-done:
```
````

- The rendered block updates **live** as the vault changes.
- **Platform note:** Obsidian **Publish does not render** embedded search results.

---

### 8.6 In-note find & replace — REQUIRED

Within the active editor (independent of the vault-wide Search pane):

| Command | Default hotkey | Behavior |
|---|---|---|
| Search current file | `Ctrl+F` (`Cmd+F`) | Opens an in-editor find bar scoped to the current note; highlights matches, cycle with `Enter` / arrows. |
| Replace current file | `Ctrl+H` (`Cmd+H`) | Find-and-replace within the current note, with "Replace" and "Replace all". |

> UNVERIFIED: exact default hotkey for "Replace current file" varies by platform (some macOS builds use a different default); confirm against Settings → Hotkeys. The in-editor find bar supports case sensitivity and (where enabled) regex matching within the file.

---

### 8.7 Search and the metadata cache

Search resolves queries against Obsidian's **metadata cache** — an index the app builds and maintains from the vault's Markdown — rather than rescanning raw files on every keystroke. Per file, the cache holds: headings, links, embeds, **tags** (frontmatter and inline), **frontmatter properties**, list items and **task** items with their checkbox state, blocks and block IDs, and sections. Consequently:

- `tag:`, `[property...]`, `task*:`, `section:`, `block:`, and `line:` operators resolve against this structured index, so results reflect the note's parsed structure rather than plain text alone.
- The cache updates as files change; a newly edited file's matches appear once it reindexes. Excluded files (Settings → Files and links → Excluded files) are down-ranked in the switcher and omitted from search results.
- The same cache backs the Quick switcher's name/alias matching, backlinks, the graph, and embedded queries, keeping all of them consistent with search behavior.

---

### 8.8 Platform and version notes

- The hotkeys above are the desktop defaults; all are remappable in Settings → Hotkeys, and macOS substitutes `Cmd` for `Ctrl`.
- On mobile, Quick switcher, Command palette, and Search are opened from the command palette / toolbar rather than a hardware keyboard; the search grammar is identical.
- Command-palette recent-commands ordering reflects behavior as of **v1.8.3**; the Quick switcher's 10,000-item algorithm switch is a documented performance threshold and may shift between versions.


## 9. Graph View (Global & Local)

Graph view is a **core plugin** (bundled, enabled by default, and disableable at *Settings → Core plugins → Graph view*). It renders an interactive, force-directed visualization of the vault's link graph. Disabling the plugin removes the global-graph command/ribbon action and the local-graph command. The feature ships in two variants: the **global graph** (the entire vault) and the **local graph** (the neighborhood of one active note). Both share the same rendering engine, the same interaction model, and almost the same settings panel; they differ in scope and in the extra controls the local graph adds (**depth**, plus **Incoming links** / **Outgoing links** toggles).

> Interface note: Official documentation (help site) describes UI labels and behaviors but does NOT publish default numeric values, and does NOT officially document the on-disk `graph.json` schema. Field names and the example in §9.6 are observed from real vault files and are labeled UNVERIFIED-AGAINST-OFFICIAL-DOCS where relevant. A clone that wants file-level compatibility SHOULD match these names.

### 9.1 Data model — what nodes and edges represent

| Element | Meaning |
| --- | --- |
| **Node (circle)** | One note (Markdown file) by default. Optionally also **tags**, **attachments** (non-Markdown files), and **unresolved / "ghost" references** (a `[[wikilink]]` whose target file does not yet exist). |
| **Edge (line)** | An internal link between two nodes. Links are directional (source → target); edges may be drawn with or without an arrowhead (see **Arrows**). |
| **Orphan** | A note with no links in or out (no edges). Toggleable via **Orphans**. |
| **Node radius** | Scales with the note's reference count (more references → larger circle), further scaled by the **Node size** display multiplier. |

The graph is built from the vault's resolved link index. Wikilinks, Markdown links, and embeds contribute edges; when **Tags** is enabled, tag nodes and their links also appear. Unresolved references appear as ghost nodes unless **Existing files only** is on. Files matched by the vault's excluded-files patterns (*Settings → Files and links → Excluded files*) do not appear.

### 9.2 Opening the views

| Action | Effect |
| --- | --- |
| Ribbon **"Open graph view"** icon | Opens the global graph. |
| Command **"Graph view: Open graph view"** | Opens the global graph in a tab (or focuses the existing one). |
| Command **"Graph view: Open local graph"** | Opens a local graph for the currently active note. |

Either view can be moved into the sidebar or split panes like any other tab/leaf. A local graph is bound to the active note and re-centers on the active note as focus changes.

- UNVERIFIED: The draft's note-tab **More options (⋯) → Open local graph / Open graph view** menu entries are plausible but not confirmed in the cited help pages. Treat as UNVERIFIED.

### 9.3 Interaction model (identical for both views)

| Input | Behavior |
| --- | --- |
| **Scroll wheel** / **`+` and `-` keys** | Zoom in and out. |
| **Drag empty canvas** / **arrow keys** | Pan the graph. Holding **Shift** with the arrow keys accelerates movement. |
| **Hover a node** | Highlights that node and its directly connected neighbors; non-neighbors dim. |
| **Click a node** | Opens the corresponding note (standard navigation modifiers open in a new tab/split). |
| **Drag a node** | Repositions it; the force simulation reflows around it. |
| **Right-click a node** | Context menu of available note actions. |
| **Settings/filter icon** | Toggles the settings/filter overlay panel, which contains **Restore default settings**. |

Node **labels (text)** fade in/out with zoom according to the **Text fade threshold** (see §9.4.3). At far zoom, labels hide to reduce clutter; zooming in reveals them.

### 9.4 Settings panel — collapsible groups

The overlay is organized into four collapsible groups: **Filters**, **Groups**, **Display**, **Forces**. Each group's collapsed/expanded state is persisted. The panel also offers **Restore default settings**, which resets all changes to defaults.

#### 9.4.1 Filters

| Control | Effect |
| --- | --- |
| **Search files** | A search-query text box. Only nodes whose notes match the query are shown; Obsidian's search syntax applies (e.g. `path:`, `tag:`, `file:`, `line:`, boolean `OR`, `-` negation, quoted phrases). Example: `path:"Projects" -tag:#archive`. An empty query shows everything. |
| **Tags** | Toggle: show tag nodes in the graph. |
| **Attachments** | Toggle: show attachment (non-Markdown file) nodes. |
| **Existing files only** | Toggle: when on, hides unresolved/ghost references so only files that exist in the vault appear. |
| **Orphans** | Toggle: show or hide notes that have no links. |

#### 9.4.2 Groups (color groups)

Assigns colors to nodes matching a search query. Workflow: click **New group**, type a search query, pick a color. Multiple groups can be defined; each is a `{query, color}` pair. Any node matching a group's query is painted that group's color. When a node matches multiple groups, one group's color takes precedence over the others. Common queries include `tag:#topic` or `path:"Folder"`, letting you visually cluster tags, folders, or arbitrary searches.

- UNVERIFIED: The exact precedence rule when a node matches multiple groups (e.g. first-match vs last-match wins) is not stated in the cited help pages.

#### 9.4.3 Display

| Control | Effect |
| --- | --- |
| **Arrows** | Draw directional arrowheads on links, indicating link direction (source → target). |
| **Text fade threshold** | Zoom level at which node labels (note names) fade in/out. |
| **Node size** | Multiplier scaling all node radii. |
| **Link thickness** | Multiplier scaling all edge line widths. |
| **Animate** | Starts a time-lapse: "Notes and attachments appear in chronological order based on their creation time," replaying the vault's growth. A play/stop control governs the animation. |

#### 9.4.4 Forces (physics of the force-directed layout)

| Control | Effect |
| --- | --- |
| **Center force** | Strength pulling nodes toward the graph center; higher = more compact/circular. |
| **Repel force** | Strength with which nodes push apart; higher = more spread out. |
| **Link force** | Tension of links pulling connected nodes together (rubber-band analogy); higher = tighter clusters. |
| **Link distance** | Target resting length of links (line length between connected nodes). |

### 9.5 Local graph — additional controls

The local graph shows only the neighborhood of the active note and adds these controls to its filter panel, in addition to sharing all the global Filters/Groups/Display/Forces controls:

- **Depth** — a slider controlling how many hops from the active note are displayed:
  - **1** — only notes directly linked to/from the active note.
  - **2** — those direct neighbors plus notes linked to them.
  - **N** — each additional level expands one more hop outward.
- **Incoming links** — toggle: include notes that link *to* the active note (backlinks).
- **Outgoing links** — toggle: include notes the active note links *out* to.

The local graph re-centers on whichever note is active. (CORRECTION: an earlier draft named a combined "Neighbor links" option; the actual controls are the two separate **Incoming links** and **Outgoing links** toggles.)

### 9.6 Persistence — EXTERNAL FORMAT (`graph.json`) — UNVERIFIED SCHEMA

Global graph settings are saved to **`.obsidian/graph.json`** in the vault. A clone aiming for file-level compatibility SHOULD read and write this file. The field names and example below are observed from real vaults; Obsidian does not officially document this schema, and the numeric values shown are ILLUSTRATIVE, not documented defaults.

```json
{
  "collapse-filter": false,
  "search": "path:\"Projects\" -tag:#archive",
  "showTags": true,
  "showAttachments": false,
  "hideUnresolved": false,
  "showOrphans": true,
  "collapse-color-groups": true,
  "colorGroups": [
    {
      "query": "tag:#idea",
      "color": { "a": 1, "rgb": 13193952 }
    }
  ],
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

Field reference (names observed, not officially documented):

| Field | Type | Meaning |
| --- | --- | --- |
| `collapse-filter` | bool | Filters group collapsed in the panel. |
| `search` | string | Filter search query (empty = no filter). |
| `showTags` | bool | Show tag nodes. |
| `showAttachments` | bool | Show attachment nodes. |
| `hideUnresolved` | bool | Hide ghost/unresolved references (the "Existing files only" toggle). |
| `showOrphans` | bool | Show orphan notes. |
| `collapse-color-groups` | bool | Groups group collapsed. |
| `colorGroups` | array | Each element `{ "query": string, "color": { "a": number, "rgb": integer } }`. `a` = alpha 0–1; `rgb` = 24-bit color as a decimal integer (e.g. `13193952` = `0xC953A0`). |
| `collapse-display` | bool | Display group collapsed. |
| `showArrow` | bool | Draw link arrowheads. |
| `textFadeMultiplier` | number | Text fade threshold (can be negative). |
| `nodeSizeMultiplier` | number | Node size scale. |
| `lineSizeMultiplier` | number | Link thickness scale. |
| `collapse-forces` | bool | Forces group collapsed. |
| `centerStrength` | number | Center force. |
| `repelStrength` | number | Repel force. |
| `linkStrength` | number | Link force. |
| `linkDistance` | number | Link resting length. |
| `scale` | number | Persisted zoom/scale of the view. |
| `close` | bool | Whether the settings overlay is closed. |

Notes on persistence behavior:
- The global graph reflects `graph.json` as the single saved preset; changing a setting updates this file. While Obsidian is running it prefers its in-memory config over on-disk edits, so manual edits to `graph.json` are reliably applied only after the app reloads. (UNVERIFIED against official docs.)
- **Local graph** settings are NOT stored in `graph.json`; they are transient per-view state (persisted, if at all, as part of workspace/leaf state). A newly opened local graph tends to start from defaults rather than retaining custom filter/force settings. (UNVERIFIED against official docs.)
- Obsidian core provides a single global preset, not multiple named graph presets. Node positions are not persisted by core; the layout is re-simulated on open. (UNVERIFIED against official docs.)

### 9.7 Performance considerations for large vaults

- The layout is a live physics simulation; cost scales with node and edge counts. Very large vaults (thousands of notes) can be slow to settle and to pan/zoom smoothly.
- Mitigations available within the feature set: use the **Search files** filter to restrict the visible subgraph; hide **Attachments**, **Tags**, and **Orphans**; enable **Existing files only** to drop ghost nodes; or use the **local graph** with a small **depth** instead of the global graph.
- Increasing **Repel force** / **Link distance** spreads dense graphs for legibility; reducing them compacts the graph.

### 9.8 Platform differences

- Graph view is available on both **desktop and mobile**. Core behavior (nodes, edges, filters, groups, display, forces, local depth) is the same. (The cited help page states no explicit mobile differences.)
- Interaction affordances differ by input device: mobile uses touch gestures (pinch to zoom, drag to pan, tap to open, long-press for context/drag) in place of the mouse-wheel/right-click/keyboard controls in §9.3. If a `graph.json` file is written, its format is identical across platforms.


## 10. Canvas & the JSON Canvas File Format

Canvas is a **core plugin** (bundled, enabled by default) that provides an infinite, pannable and zoomable board for spatial arrangement of notes, media, web pages, free text, and the connections between them. Each canvas is persisted as a single `.canvas` file inside the vault. The on-disk format is **JSON Canvas** (jsoncanvas.org), an open, MIT-licensed, plain-text JSON schema. Because canvases are ordinary files in the vault, they MUST be indexed, searched, linked to, and embeddable like any other note, and they sync/version through the same mechanisms as `.md` files.

### 10.1 Creating and opening a canvas

A canvas file is created by any of:

| Method | Action |
| --- | --- |
| Command palette | Run **"Canvas: Create new canvas"** |
| File Explorer | Right-click a folder → **"New canvas"** |
| Ribbon | Select the **"Create new canvas"** ribbon icon |

New canvases are created with a default name of `Untitled.canvas` (deduplicated with a numeric suffix on collision) in the configured default location for new files. Opening a `.canvas` file MUST render the interactive board rather than raw JSON.

### 10.2 Node (card) kinds — behavior

The board holds **nodes** (called "cards" in the UI). Four persisted node kinds exist, mapping directly to the four JSON Canvas `type` values. Note that the UI presents "Media cards" and "Folder" drops as distinct actions, but both persist as `type: "file"` nodes.

1. **Text cards** (`type: "text"`) — free Markdown content that does NOT reference a vault file. Created by double-clicking empty canvas (the quickest method), or via the blank-file icon in the bottom card bar. They render Markdown, links, embeds, and code blocks exactly as a note body does. A text card can be promoted to a real note via right-click → **"Convert to file…"**. NOTE: text-only cards do NOT appear in the Backlinks/graph of referenced notes unless converted to a file.
2. **File / note cards** (`type: "file"`) — an embed of an existing vault file. Added by dragging a note from the File Explorer (or from outside Obsidian), by the document icon in the bottom bar, or via right-click. Dragging a **folder** adds each contained file as its own separate card. **Media files** (images, audio, video, PDF) and unrecognized file types are also `file` nodes; the card renders the media/PDF inline. Right-click → **"Swap file"** repoints the card at a different file. An optional `subpath` targets a heading or block inside the file (see §10.6).
3. **Link / web-page cards** (`type: "link"`) — an embedded live web page. Added via right-click canvas → **"Add web page"** and entering a URL, or by dragging a URL from a browser onto the canvas. `Ctrl+click` (macOS `Cmd+click`) opens the URL in the system browser.
4. **Group nodes** (`type: "group"`) — a labeled rectangle that visually and logically contains the cards positioned within its bounds. Created via right-click → **"Create group"** (empty), or by selecting cards → right-click → **"Create group"** (wraps the selection). Moving a group moves all contained cards. Rename by double-clicking the group's label and pressing `Enter`. A group may carry an optional background image and background fit style (see §10.6).

**Inline editing & navigation:** Double-click a text or note card (or right-click → **"Edit"**) to enter inline edit mode; `Escape` or clicking outside exits. For a note card, edits write through to the underlying `.md` file. For edges, right-click → **"Go to target"** / **"Go to source"** jumps to the connected node.

### 10.3 Manipulation, selection, and layout

| Operation | Interaction |
| --- | --- |
| Select one card | Click it |
| Marquee select | Drag a selection box over empty canvas |
| Add/remove from selection | `Shift+click` a card |
| Select all | `Ctrl+A` / `Cmd+A` |
| Move | Drag; `Shift+drag` locks movement to one axis |
| Duplicate | `Alt+drag` / `Option+drag` |
| Resize | Drag a card edge/corner; `Shift+drag` preserves aspect ratio |
| Disable snapping | Hold `Space` while dragging/resizing |
| Delete | `Backspace` / `Delete`, or right-click → **"Delete"** |

**Navigation of the board:**

| Operation | Interaction |
| --- | --- |
| Pan | `Space+drag`, middle-mouse drag, or scroll (`Shift+scroll` = horizontal) |
| Zoom | `Ctrl+scroll` (macOS `Cmd+scroll`) or `Space+scroll` |
| Zoom to fit all | `Shift+1` |
| Zoom to selection | `Shift+2` |

A `?` (question-mark) help icon in the top-right corner of the canvas area MUST display the full list of available canvas shortcuts.

When one or more cards are selected, a floating **selection controls** toolbar exposes actions including **"Set color"**, and (for edges) the arrowhead-style and label controls.

### 10.4 Edges (connections) — behavior

Edges are drawn between cards to express relationships. To create one, hover a card edge until a filled circle appears, then drag to a target card. Dragging to empty canvas and releasing creates a new card at the loose end, already connected by an edge. An edge attaches to a **specific side** of each node (`top`/`right`/`bottom`/`left`). Edges carry:

- **Directional arrowheads** on either end. The end style toggles between `arrow` and `none`; by default the target (`to`) end shows an arrow and the source (`from`) end shows none. Toggling both ends on yields a double-arrow line; toggling both off yields a plain line.
- An **optional label** (double-click the line to type it).
- An **optional color** from the same palette as cards.

Disconnect an edge by hovering the line until small circles appear and dragging an endpoint circle off the card; delete via right-click → **"Remove"** or `Backspace`/`Delete`. Reattach by dragging an endpoint circle to a different card.

### 10.5 Colors

Cards, groups, and edges share one color mechanism: select the object → selection controls → **"Set color"**. The palette offers **6 numbered presets** plus a **custom color** picker. The 6 presets are stored as the strings `"1"`–`"6"`; a custom color is stored as a hex string (e.g. `"#FF5500"`). Per the JSON Canvas spec the conventional preset meanings are:

| Value | Meaning |
| --- | --- |
| `"1"` | red |
| `"2"` | orange |
| `"3"` | yellow |
| `"4"` | green |
| `"5"` | cyan |
| `"6"` | purple |

The exact rendered RGB of each preset is intentionally left to the application/theme by the spec; a clone SHOULD map the presets to red/orange/yellow/green/cyan/purple to match Obsidian.

### 10.6 REQUIRED EXTERNAL FORMAT — the `.canvas` (JSON Canvas 1.0) schema

This is a **required external interface/format fact**: `.canvas` files MUST be valid JSON Canvas 1.0 so they interoperate with Obsidian and other JSON Canvas tools. The format is plain-text JSON and diff/version friendly.

**Top-level object** — two optional arrays:

```json
{ "nodes": [], "edges": [] }
```

**Generic node attributes** (all node types):

| Field | Type | Req. | Notes |
| --- | --- | --- | --- |
| `id` | string | yes | Unique within the file |
| `type` | string | yes | `text` \| `file` \| `link` \| `group` |
| `x` | integer | yes | X position, pixels |
| `y` | integer | yes | Y position, pixels |
| `width` | integer | yes | Pixels |
| `height` | integer | yes | Pixels |
| `color` | canvasColor | no | See below |

**Z-index / draw order:** Nodes render in array order — **the first node in the array is drawn below all others, and the last node is drawn on top.**

**Type-specific node fields:**

| type | Extra fields |
| --- | --- |
| `text` | `text` (string, required) — plain text with Markdown syntax |
| `file` | `file` (string, required) — vault-relative file path; `subpath` (string, optional) — a heading/block reference beginning with `#` |
| `link` | `url` (string, required) |
| `group` | `label` (string, optional); `background` (string, optional) — image path; `backgroundStyle` (string, optional) — `cover` \| `ratio` \| `repeat` |

**Edge object:**

| Field | Type | Req. | Notes / default |
| --- | --- | --- | --- |
| `id` | string | yes | Unique within the file |
| `fromNode` | string | yes | Source node `id` |
| `fromSide` | string | no | `top`\|`right`\|`bottom`\|`left` |
| `fromEnd` | string | no | `none`\|`arrow`; default `none` |
| `toNode` | string | yes | Target node `id` |
| `toSide` | string | no | `top`\|`right`\|`bottom`\|`left` |
| `toEnd` | string | no | `none`\|`arrow`; default `arrow` |
| `color` | canvasColor | no | See below |
| `label` | string | no | Edge caption |

**`canvasColor` values:** either a hex string (e.g. `"#FF0000"`) OR one of the preset strings `"1"`–`"6"` (§10.5).

### 10.7 Concrete example `.canvas`

```json
{
  "nodes": [
    {
      "id": "a1b2c3d4",
      "type": "text",
      "x": -260,
      "y": -120,
      "width": 250,
      "height": 120,
      "color": "4",
      "text": "# Project idea\nSpatial notes with **Canvas**."
    },
    {
      "id": "e5f6g7h8",
      "type": "file",
      "x": 120,
      "y": -120,
      "width": 400,
      "height": 300,
      "file": "Notes/Research.md",
      "subpath": "#Findings"
    },
    {
      "id": "i9j0k1l2",
      "type": "link",
      "x": 120,
      "y": 240,
      "width": 400,
      "height": 300,
      "url": "https://jsoncanvas.org"
    },
    {
      "id": "grp-001",
      "type": "group",
      "x": -300,
      "y": -180,
      "width": 900,
      "height": 760,
      "label": "Phase 1",
      "color": "#8844ff"
    }
  ],
  "edges": [
    {
      "id": "edge-1",
      "fromNode": "a1b2c3d4",
      "fromSide": "right",
      "toNode": "e5f6g7h8",
      "toSide": "left",
      "toEnd": "arrow",
      "color": "2",
      "label": "supports"
    }
  ]
}
```

### 10.8 Interoperability and platform notes

- JSON Canvas is an **open, MIT-licensed** spec; the `.canvas` file is human-readable plain-text JSON, making it version-controllable and portable between any JSON-Canvas-compatible application. A clone MUST read and write files conforming to §10.6 exactly (field names, allowed values, defaults, draw order) to remain interoperable.
- A canvas can itself be **embedded** in a note using standard embed syntax (e.g. `![[My canvas.canvas]]`).
- The board is available on both desktop and mobile. Web-page (`link`) card rendering depends on the platform's ability to embed remote content; large-canvas panning/zoom and inline web-page cards are most fully exercised on desktop.
- Unknown/extra fields SHOULD be preserved on round-trip where practical, since the format is extensible and other tools may add data.


## 11. Core Plugins Catalog (Bundled Features)

Obsidian ships a fixed set of **core plugins** — first-party, bundled features that are toggled on/off independently rather than downloaded and installed. They are distinct from community plugins (section 10): core plugins cannot be uninstalled or updated separately, only enabled or disabled. The clone MUST expose every core plugin as an individually toggleable feature under **Settings → Core plugins**.

Per the official help page (`help.obsidian.md/plugins`), the current roster is **30 core plugins** (see the table in 11.1). The help page enumerates them as: Audio Recorder, Backlinks, Bases, Bookmarks, Canvas, Command Palette, Daily Notes, File Explorer, File Recovery, Footnotes View, Format Converter, Graph View, Note Composer, Outgoing Links, Outline, Page Preview, Properties View, Publish, Quick Switcher, Random Note, Search, Slash Commands, Slides, Sync, Tags View, Templates, Unique Note Creator, Web Viewer, Word Count, and Workspaces.

### 11.1 General behavior (REQUIRED)

- **Toggle location:** `Settings → Core plugins`. Each core plugin has an on/off switch and, when enabled, an options pane (accessed via a gear/options icon next to the toggle) exposing that plugin's settings. Plugins with no settings show only the toggle.
- **No download / no uninstall:** Core plugins cannot be removed or independently updated — they ship with the app and are versioned with it. They can only be enabled or disabled.
- **Effect of disabling:** Disabling a core plugin MUST remove its commands (from the command palette), its ribbon icons, its sidebar/tab views, and any editor behavior it contributes. Re-enabling restores them.
- **Default state:** The official help states only that "some core plugins are disabled by default"; it does **not** publish a per-plugin enabled/disabled table. The Default column in 11.1 below reflects commonly observed defaults in current Obsidian and is marked **UNVERIFIED** against official documentation where noted — a clone SHOULD treat the exact split as version-sensitive and configurable.

**Persistence (REQUIRED EXTERNAL INTERFACE / FORMAT):**

- Which core plugins are enabled is stored in `<vault>/.obsidian/core-plugins.json`. Two on-disk shapes exist across versions:
  - **Legacy shape** — a JSON **array** of the internal IDs of the *enabled* plugins only, e.g.:
    ```json
    ["file-explorer","global-search","switcher","graph","backlink","canvas",
     "outgoing-link","tag-pane","page-preview","templates","note-composer",
     "command-palette","editor-status","bookmarks","outline","word-count",
     "slides","file-recovery"]
    ```
  - **Current shape** — a JSON **object map** of `"<id>": true|false` for each plugin, e.g. `{"file-explorer": true, "slides": false, ...}`.
  - A clone MUST read either shape; when writing, matching the current object-map shape is preferred.
- Per-plugin settings live in dedicated JSON files inside `.obsidian/`. The following filenames are **observed on-disk conventions** (the help pages describe the settings but do not all publish the filenames): `graph.json` (Graph view), `daily-notes.json` (Daily notes), `templates.json` (Templates), `bookmarks.json` (Bookmarks), `workspaces.json` (Workspaces), `zk-prefixer.json` (Unique note creator). File Recovery snapshots are **not** stored in the vault (see 11.6).

**Internal plugin IDs** (REQUIRED for `core-plugins.json` compatibility). Confirmed IDs from an on-disk file: `file-explorer`, `global-search`, `switcher`, `graph`, `backlink`, `canvas`, `outgoing-link`, `tag-pane`, `page-preview`, `templates`, `note-composer`, `command-palette`, `editor-status` (Word count / status-bar), `bookmarks`, `outline`, `word-count`, `slides`, `file-recovery`. Additional IDs (mapping inferred, mark UNVERIFIED): `daily-notes`, `zk-prefixer` (Unique note creator), `random`, `audio-recorder`, `workspaces`, `properties`, `footnote` (Footnotes view), `sync`, `publish`, `webviewer` (Web viewer), `markdown-importer`/`format-importer` (Format converter), `bases`, `slash-command` (Slash commands).

**Complete core-plugin roster** (current Obsidian; Default column UNVERIFIED per note above):

| # | Plugin | Default | Primary view / output |
|---|--------|---------|----------------------|
| 1 | File explorer | On | Left sidebar file tree |
| 2 | Search | On | Left sidebar search pane |
| 3 | Quick switcher | On | Modal |
| 4 | Graph view | On | Center/tab view (+ Local graph in right sidebar) |
| 5 | Backlinks | On | Right sidebar / appended in-note |
| 6 | Outgoing links | On | Right sidebar |
| 7 | Tags view | On | Right sidebar |
| 8 | Page preview | On | Hover popover |
| 9 | Note composer | Off | Commands |
| 10 | Templates | Off | Command + inserted text |
| 11 | Unique note creator | Off | Command + ribbon |
| 12 | Daily notes | On | Command + ribbon |
| 13 | Command palette | On | Modal |
| 14 | Slash commands | On | In-editor `/` menu |
| 15 | Bookmarks | On | Left/right sidebar tab |
| 16 | Outline | On | Right sidebar |
| 17 | Word count | On | Status bar |
| 18 | Properties view | On | Right sidebar |
| 19 | Footnotes view | On | Right sidebar |
| 20 | Canvas | On | `.canvas` view |
| 21 | Bases | On | `.base` view (section 13) |
| 22 | Slides | Off | Presentation overlay |
| 23 | Random note | Off | Command |
| 24 | Audio recorder | Off | Ribbon + status bar |
| 25 | Workspaces | Off | Ribbon + modal |
| 26 | File recovery | On | Modal (version history) |
| 27 | Format converter | Off | Ribbon + modal |
| 28 | Web viewer | Off (desktop only) | Browser tab |
| 29 | Sync | Off | Service (section 15) |
| 30 | Publish | Off | Service (section 15) |

### 11.2 Navigation & structure plugins

#### File explorer
Renders the vault's folder/file tree in the left sidebar. Supports: create note/folder, rename, move (drag-and-drop), delete, and a right-click context menu. Notes and folders can be sorted (by name, modified time, created time; ascending/descending). Shows Markdown notes and known attachment/file types per vault settings. No dedicated config file beyond app-level layout state.

#### Search
Full-text vault search in the left sidebar. Supports boolean logic, nesting, quotes, regex, and typed operators.

Boolean / syntax (REQUIRED):
- **AND** is the default between terms: `meeting work` matches files containing both.
- **OR**: `meeting OR work`.
- **Negation** with a leading hyphen: `meeting -work`.
- **Grouping** with parentheses: `meeting (work OR meetup) personal`.
- **Exact phrase** in double quotes: `"star wars"`.
- **Regular expression** wrapped in forward slashes: `/\d{4}-\d{2}-\d{2}/`.
- **Property comparison** in square brackets: `[duration:<5]`, `[duration:>5]`.

Typed operators (REQUIRED):

| Operator | Meaning | Example |
|----------|---------|---------|
| `file:` | Match text in filename (any file in vault) | `file:.jpg` |
| `path:` | Match text in file path | `path:"Daily notes/2022-07"` |
| `content:` | Match text in file content | `content:"happy cat"` |
| `match-case:` | Case-sensitive match | `match-case:HappyCat` |
| `ignore-case:` | Case-insensitive match | `ignore-case:ikea` |
| `tag:` | Match a tag in the file | `tag:#work` |
| `line:` | Terms on the same line | `line:(mix flour)` |
| `block:` | Terms in the same block | `block:(dog cat)` |
| `section:` | Terms in the same section (text between two headings) | `section:(dog cat)` |
| `task:` | Match within a task item (block-by-block) | `task:call` |
| `task-todo:` | Match within an uncompleted task | `task-todo:call` |
| `task-done:` | Match within a completed task | `task-done:call` |

Settings/controls: **Explain search term** (breaks the query down into a plain-language explanation), **Collapse results**, **Show more context**, and result sort order. Search results can be embedded in notes via a search/query code block and can be bookmarked.

#### Quick switcher
Modal (default `Ctrl/Cmd+O`) to fuzzy-search and jump to notes by name. If the typed text matches no file, it can create a new note with that name; can also open a link/heading. Settings include restricting to existing files only and enabling attachment search.

#### Command palette
Modal (default `Ctrl/Cmd+P`) listing every available command from core and community plugins, fuzzy-searchable, showing each command's assigned hotkey. Executes the selected command on Enter. Frequently used commands can be pinned. Rebinding is handled by the Hotkeys settings (separate section).

#### Slash commands
Typing `/` in the editor opens an inline command menu at the cursor for inserting or executing commands (headings, callouts, templates, etc.) without leaving the keyboard. Continue typing after the slash to filter the list.

### 11.3 Link & metadata views

#### Graph view / Local graph
Visualizes notes as **nodes** (circles) and internal links as **edges** (lines); node size grows with the number of notes that reference it. The global **Graph view** shows the whole vault; **Local graph** shows only nodes connected to the active note, expandable by an adjustable **depth** slider (depth 1 = direct connections, depth 2 = their connections, etc.). Setting groups:
- **Filters** — search box; toggle tags, attachments, existing-files-only, and orphans (unconnected notes).
- **Groups** — color nodes by a search query.
- **Display** — arrows (link direction), text fade threshold, node size, link thickness, and animation.
- **Forces** — center force (compactness), repel force (node spacing), link force (connection tightness), link distance (edge length).

Commands: *Open graph view*, *Open local graph*. Global graph settings persist to `.obsidian/graph.json` (observed on-disk filename).

#### Backlinks
Lists all notes that link to the active note, split into **Linked mentions** (actual links) and **Unlinked mentions** (occurrences of the note's title/alias as plain text, which can be converted into links). Displayable in the right sidebar or appended to the bottom of the note.

#### Outgoing links
Right-sidebar panel listing all links *from* the active note, including unresolved links (links whose target note does not yet exist).

#### Tags view
Right-sidebar panel listing all tags in the vault with occurrence counts; clicking a tag runs a `tag:` search. Supports nested tags (`parent/child`).

#### Page preview
Shows a hover popover previewing a note's content when hovering over an internal link (and optionally other UI surfaces). Settings: require a modifier key (e.g. `Ctrl/Cmd`) to trigger the popover, plus per-source toggles (editor, reading view, backlinks pane, etc.).

#### Outline
Right-sidebar table of contents built from the active note's headings; clicking a heading scrolls to it.

#### Word count
Status-bar readout of word and character counts for the active note; shows selection counts when text is selected. (Internal ID observed as `editor-status`/`word-count`.)

#### Properties view
Right-sidebar panel showing the active note's frontmatter **properties**, plus a vault-wide "All properties" list. Editing values here writes YAML frontmatter (full detail in the Properties/frontmatter section).

#### Footnotes view
Right-sidebar list of all footnotes defined in the active note.

### 11.4 Creation & authoring plugins

#### Templates (brief — full detail in section 12)
Inserts predefined content at the cursor from template files stored in a configured folder. Settings: **Template folder location**, **Date format** (default `YYYY-MM-DD`), **Time format** (default `HH:mm`). Variables: `{{title}}`, `{{date}}`, `{{time}}`, with inline format override `{{date:YYYY-MM-DD}}` / `{{time:HH:mm}}` using Moment.js format tokens.

#### Daily notes (brief — full detail in section 12)
Creates or opens a note named for the current date (creates it if missing, otherwise opens the existing one). Openable via ribbon button, command palette, or hotkey. Settings: **Date format** (default `YYYY-MM-DD`; supports subfolder paths such as `YYYY/MM/YYYY-MM-DD`), **New file location**, **Template file location**, and **Open daily note on startup** (the startup toggle is an observed setting; not enumerated on the help page). Persists to `.obsidian/daily-notes.json`.

#### Note composer (split/merge notes)
Merges one note into another, or extracts part of a note into a new/existing note, **automatically updating links** that referenced the moved content. Commands:
- *Merge current file with another file…* — when choosing the destination: **Enter** appends the content, **Shift+Enter** prepends it, **Ctrl/Cmd+Enter** creates and targets a new note.
- *Extract current selection…* — moves the selected text out into another note.

Settings: **Ask before merging** (confirmation dialog), a **template** for merged/extracted content, and the **link replacement behavior** for extracted text (replace with a link to the destination, embed the destination, or leave nothing). Template variables (REQUIRED): `{{content}}`, `{{fromTitle}}`, `{{newTitle}}`, `{{date:FORMAT}}`.

#### Unique note creator (Zettelkasten prefix)
Creates a note whose title is a **time-coded identifier** (Zettelkasten ID). The default format produces a 12-digit `YYYYMMDDHHmm` name — e.g. a note created at 09:45 on Jan 1, 2024 is named `202401010945`. If that identifier already exists, the next available timestamp is used. Settings: **New file name format** (Moment.js tokens), **New file location**, and **Template file location**. Triggered via a ribbon button (*Create new unique note*) or a command palette entry. (Observed internal ID: `zk-prefixer`.)

```
# Default unique note filename
YYYYMMDDHHmm  →  202401010945.md
```

#### Random note
Command that opens a random note from the vault (for review/serendipity). No settings beyond the enable toggle.

#### Audio recorder
Records audio from the device microphone and saves the clip as an attachment embedded in the active note. Started from a ribbon icon / command; the status bar indicates recording state. Available on both desktop and mobile. Save location follows the vault's attachment settings.

### 11.5 Visual & presentation plugins

#### Canvas
Infinite-canvas view for arranging notes, cards, images, and links spatially, saved as a `.canvas` JSON file conforming to the JSON Canvas spec (full detail in the Canvas section). Supports text cards, embedded files, groups, and typed edges between nodes.

#### Bases (brief — full detail in section 13)
Provides database-like **views** (table, cards, list) that query, filter, and sort notes by their properties. Persists view definitions to `.base` files. Introduced in Obsidian 1.9.

#### Slides
Generates a presentation from a note. **Slides are separated by a `---` at the start of a line, with a blank line before and after it.** Start a presentation by right-clicking the note's tab and choosing the start option, or via the command palette (search for the start-presentation command). Navigate with the on-screen left/right arrows (bottom-right corner), the left/right arrow keys, or Spacebar (advance). Exit with `Esc` or the X button (top-right corner). Renders standard Markdown (bold, emphasis, images, etc.).

```markdown
# Slide 1

Intro content

---

# Slide 2

- bullet one
- bullet two
```

### 11.6 Workspace, recovery & data plugins

#### Bookmarks (replaces the former "Starred" plugin)
Saves quick-access shortcuts to **files, folders, searches, graphs, headings, blocks, and links**. Multiple files can be bookmarked at once, bookmarks can be renamed, and they can be organized into expandable/collapsible **groups** (drag-and-drop between groups). Shown in the Bookmarks tab (bookmark icon in the sidebar; also openable via the *Bookmarks: Show bookmarks* command).

Persistence (REQUIRED EXTERNAL INTERFACE — filename `.obsidian/bookmarks.json` is an observed on-disk convention, not stated on the help page):

```json
{
  "items": [
    { "type": "file", "path": "Notes/Idea.md", "title": "Idea" },
    { "type": "search", "query": "tag:#todo" },
    { "type": "group", "title": "Projects", "items": [ /* nested items */ ] }
  ]
}
```

Bookmark `type` values include `file`, `folder`, `search`, `graph`, `heading`, `block`, `url`, and `group` (mark the exact key set UNVERIFIED against official docs). The older *Starred* plugin stored `starred.json`.

#### Workspaces
Saves and restores whole application **layouts** — the set of open files, active tabs, and the width/visibility of both sidebars — so users can switch between task setups (e.g. writing vs reading). Operations: **Save** (enter a name; reusing an existing name overwrites that layout), **Load** (activate a saved layout), and **Delete**. Accessed via the *Manage workspace layouts* ribbon icon or command. Layouts persist to `.obsidian/workspaces.json` (observed on-disk filename).

#### File recovery (local snapshots / version history)
Automatically saves **complete content snapshots** of edited files at regular intervals so previous versions can be restored via a version-history modal. Settings: **Snapshot interval** (default: snapshots are taken a minimum of **5 minutes** apart) and **Snapshot history** retention (default: kept for **7 days**). Key rules:
- Only **`.md`** and **`.canvas`** files are captured and recoverable.
- Snapshots are stored **outside the vault**, in Obsidian's global settings/config directory, keyed by the file's **absolute path**. Consequently they are **device-local and never sync** (even with Obsidian Sync enabled), and relocating the vault can detach existing snapshots.
- File recovery is **not** a complete backup solution; users are advised to keep independent backups.

#### Format converter
A one-time bulk tool that converts Markdown authored in other apps into Obsidian's format, and modernizes deprecated property syntax. Conversions (REQUIRED syntax facts):
- **Roam Research:** tags `#tag` and `#[[tag]]` → `[[tag]]`; highlights `^^highlight^^` → `==highlight==`; TODOs `{{[[TODO]]}}` → `[ ]`.
- **Bear:** highlights `::highlight::` → `==highlight==`.
- **Zettelkasten:** UID links `[[UID]]` → `[[UID File Name]]` or `[[UID File Name|File Name]]`.
- **Property format updates (as of v1.9.3):** single-line **aliases** → list format; comma-separated **tags** → individual list items; singular **`cssclass`** → plural **`cssclasses`** in list form.

Accessed via a ribbon icon or the *Open format converter* command; the user selects which conversions to run, then clicks **Start conversion**, which processes the entire vault. A backup is strongly advised before running.

#### Web viewer (in-app browser) — desktop only
Opens external links inside Obsidian as browser tabs that can be rearranged, split, or moved to pop-out windows, instead of opening the system browser. Features:
- **Reader mode** — a simplified plain-text view of the page (via Mozilla's Readability library), toggled with a glasses icon.
- **Save page to vault** — archive the current page into the vault via the more-actions menu; destination folder is set under **Settings → Web viewer**.
- **Ad blocking** — on by default; supports additional blocklists such as EasyList.

Security notes: Web viewer is **not a replacement for a primary browser** — avoid sensitive logins/accounts in it. Installed community plugins are not sandboxed and have **full access to Web viewer cookies** while the app is running. **Desktop only** — not available on mobile.

#### Sync (core client) — brief, full detail in section 15
Built-in client for **Obsidian Sync**, the paid end-to-end-encrypted service that syncs vault contents (notes, config, and selectively other file types) across devices. Configured under Sync settings once a remote vault is connected.

#### Publish (core client) — brief, full detail in section 15
Built-in client for **Obsidian Publish**, the paid service that hosts selected notes as a public website/wiki. Provides the *Publish changes* interface for choosing and pushing notes.

### 11.7 Platform & version notes
- **Web viewer** is **desktop-only**. **Audio recorder** works on both desktop and mobile.
- **File recovery** snapshots are always device-local and never sync, regardless of whether Sync is enabled.
- The exact default enabled/disabled split is **not published** in the official help (it states only that "some are disabled by default"); the Default column in 11.1 is observed/UNVERIFIED and version-sensitive.
- Newer entries — **Bases**, **Slash commands**, **Footnotes view**, **Web viewer**, **Format converter** — and roster reorganizations appeared across the Obsidian 1.4–1.9 releases. A clone targeting current Obsidian should include all 30 plugins listed above.


## 12. Templates, Daily Notes & Capture Flows

This section specifies four core plugins that generate and pre-fill notes — **Templates**, **Daily notes**, **Unique note creator** (Zettelkasten prefixer), and **Audio recorder** — plus the shared template-variable substitution engine and the capture workflows that compose them. All four ship inside Obsidian as **core plugins** and are toggled at **Settings → Core plugins**. They require no download but some are disabled by default; the clone MUST let users enable/disable each independently, and MUST expose each enabled plugin's command(s) in the command palette (hotkey-bindable).

A cross-cutting **REQUIRED EXTERNAL INTERFACE** used by three of these plugins is the date/time formatting token language. Obsidian formats every user-configurable date and time — daily-note filenames, unique-note ids, template substitutions, inserted timestamps — using **Moment.js display tokens**. The clone MUST implement the same token vocabulary so that user-authored format strings behave identically.

### 12.1 Date/time format tokens (shared engine — REQUIRED INTERFACE)

Format strings are composed of the tokens below. Case is significant. (This is the common subset users rely on; the full Moment.js token set applies.)

| Token | Meaning | Example (for Fri 2024-01-05 09:07:03 local) |
|-------|---------|-----------------------------------|
| `YYYY` | 4-digit year | `2024` |
| `YY` | 2-digit year | `24` |
| `MMMM` | Full month name | `January` |
| `MMM` | Short month name | `Jan` |
| `MM` | 2-digit month | `01` |
| `M` | Month, no pad | `1` |
| `DD` | 2-digit day of month | `05` |
| `D` | Day of month, no pad | `5` |
| `dddd` | Full weekday name | `Friday` |
| `ddd` | Short weekday name | `Fri` |
| `HH` | 24-hour, padded | `09` |
| `H` | 24-hour, no pad | `9` |
| `hh` | 12-hour, padded | `09` |
| `h` | 12-hour, no pad | `9` |
| `mm` | Minutes, padded | `07` |
| `ss` | Seconds, padded | `03` |
| `A` / `a` | AM/PM · am/pm | `AM` / `am` |
| `X` | Unix timestamp in seconds (value is timezone/epoch-dependent, not a fixed constant) | e.g. `1704445623` |

**Escaping.** Literal characters are escaped by wrapping them in square brackets, e.g. `[Week] W` outputs `Week 1`.

**Path separators.** A forward slash `/` in a format string is emitted literally into the resulting filename/path, which is how a date/id format can create dated subfolders (see 12.3 and 12.4).

### 12.2 Templates core plugin

The Templates plugin stores reusable note snippets as ordinary Markdown files in a designated folder and inserts them at the cursor with variable substitution.

**Settings** (Settings → Core plugins → Templates):

| Setting | Purpose | Default |
|---------|---------|---------|
| **Template folder location** | Vault-relative folder whose files are offered as templates | empty (must be set) |
| **Date format** | Default format applied to `{{date}}` | `YYYY-MM-DD` |
| **Time format** | Default format applied to `{{time}}` | `HH:mm` |

Related editor recommendation surfaced in the docs: when authoring template files, set **Settings → Editor → Properties in document** to **Source** so the Properties panel does not rewrite unquoted `{{…}}` variables inside YAML frontmatter.

**Commands / invocation:**

- **Templates: Insert template** — opens a fuzzy-search chooser listing every file in the template folder; selecting one inserts its (substituted) contents at the current cursor position. If the cursor is outside the note body, the content is inserted at the last cursor position.
- **Templates: Insert current date** — inserts the current date using the **Date format** setting.
- **Templates: Insert current time** — inserts the current time using the **Time format** setting.

(The official docs do not document a ribbon icon for the Templates plugin; invocation is via command palette / hotkey.)

**Template variables (REQUIRED SUBSTITUTION SET).** When a template is inserted, the following placeholders are replaced. This is the exact core variable set the clone MUST provide:

| Variable | Replaced with |
|----------|---------------|
| `{{title}}` | Title of the active note (its filename without extension) |
| `{{date}}` | Today's date, formatted with the **Date format** setting (default `YYYY-MM-DD`) |
| `{{time}}` | Current time, formatted with the **Time format** setting (default `HH:mm`) |

**Per-occurrence format override.** A colon inside the braces supplies an inline Moment format string that overrides the default for that one occurrence, using the tokens from 12.1:

```
Title: {{title}}
Created: {{date:YYYY-MM-DD}} at {{time:HH:mm}}
Long form: {{date:dddd, MMMM D, YYYY}}
Timestamp id: {{date:YYYYMMDDHHmmss}}
```

For a note titled `Meeting` inserted on Fri 5 Jan 2024 09:07:03, this yields:

```
Title: Meeting
Created: 2024-01-05 at 09:07
Long form: Friday, January 5, 2024
Timestamp id: 20240105090703
```

Any text that is not a recognized `{{…}}` placeholder is inserted verbatim (standard Markdown, YAML frontmatter, wikilinks, embeds, etc.). Unknown variable names are left untouched.

**Scope note (out of core).** More powerful templating — dynamic scripting, prompts, cursor placement, arbitrary JavaScript, per-file logic — is provided by **community plugins** (e.g. Templater) and is out of core scope. The clone MUST implement the three variables plus the `:format` override above; richer templating can be left to an extension mechanism.

### 12.3 Daily notes core plugin

Creates or opens a single note per calendar day, named after the date, optionally pre-filled from a template.

**Settings** (Settings → Core plugins → Daily notes):

| Setting | Purpose | Default |
|---------|---------|---------|
| **Date format** | Moment format for the daily note **filename** (may include `/` to nest in dated subfolders) | `YYYY-MM-DD` |
| **New file location** | Vault-relative folder for new daily notes | vault root |
| **Template file location** | File whose contents pre-fill each new daily note | empty (none) |

(The official Daily notes help page lists only the three settings above. There is **no** core "open on startup" toggle documented for this plugin; the previous draft's "Open daily note on startup" setting is NOT part of core Daily notes and has been removed.)

**Ribbon icon:** a calendar icon labeled **"Open today's daily note"** (Lucide `calendar`).

**Commands / invocation:**

- **Daily notes: Open today's daily note** (command id `daily-notes:goto`, also the ribbon action) — the primary action. Behavior: if a note matching today's formatted filename already exists in the configured location, Obsidian **opens** it (it does **not** overwrite or re-apply the template); if it does not exist, Obsidian **creates** it, applies the template (if configured), and opens it.
- **Daily notes: Open previous daily note** (command id `daily-notes:goto-prev`) — opens (does not create) the existing daily note chronologically before the currently open one.
- **Daily notes: Open next daily note** (command id `daily-notes:goto-next`) — opens the existing daily note chronologically after the current one.

The template file's `{{date}}`, `{{time}}`, `{{title}}` variables (and `:format` overrides) are substituted at creation time using the same engine as 12.2.

**Subfolder date formats.** The **Date format** may embed `/` to nest daily notes in dated subfolders. Per the docs, a Date format of `YYYY/MMMM/YYYY-MMM-DD` produces a note such as `2023/January/2023-Jan-01.md` under the **New file location**.

**Known behavior (version-sensitive):** the previous/next commands resolve neighbors by scanning existing daily-note files. When the Date format includes folder separators, these commands have historically been unreliable or missing from the command palette in some builds (multiple documented forum reports). Treat their reliability with foldered formats as version-sensitive.

**Property linking (Live Preview):** when Daily notes is enabled, a date-typed property value renders as a clickable link to that day's daily note in Live Preview. (See the Properties section for property typing; this behavior is contributed by Daily notes.)

### 12.4 Unique note creator (Zettelkasten prefixer)

Creates a brand-new note stamped with a timestamp identifier, suited to Zettelkasten workflows where every note has a unique immutable ID.

**Settings** (Settings → Core plugins → Unique note creator):

| Setting | Purpose | Default |
|---------|---------|---------|
| **Template file location** | Template applied to the new note | empty (note is created empty) |
| **New file location** *(observed in settings UI; not named on the help page — UNVERIFIED label)* | Folder for new unique notes | vault root |
| **Format** *(timestamp id; observed in settings UI; not named verbatim on the help page — UNVERIFIED label)* | Moment format for the filename | `YYYYMMDDHHmm` |

The default id format `YYYYMMDDHHmm` is confirmed by the docs' worked example (see below); the exact settings **labels** for the location and format fields are not spelled out on the help page and are marked UNVERIFIED.

**Command / invocation:** **Unique note creator: Create new unique note**, also a **ribbon icon** (`obsidian-icon-sheets-in-box.svg`). It creates a new note whose name is the current time formatted with the id format, applies the template if set, and opens the note.

Example (from the docs): a note created at 09:45 on Jan 1, 2024 with the default format is named `202401010945` (i.e. `202401010945.md`).

**Collision handling (REQUIRED behavior):** per the docs, "If a note with the same name exists, the new note uses the next available timestamp." The plugin therefore advances to the next available timestamp rather than overwriting, so rapid successive creations get distinct ids.

The template's own `{{date}}`/`{{time}}` variables are substituted separately from the filename id, using the shared engine of 12.1–12.2.

### 12.5 Audio recorder core plugin

Records audio from the system microphone directly into the vault and embeds it in the active note.

**Invocation:** a microphone **ribbon icon** labeled **"Start/stop recording"** (Lucide `mic`). Clicking it starts recording — recording begins as soon as the icon changes color to indicate the active state — and clicking again stops and saves. On stop, Obsidian:

1. Saves the recorded audio file to the vault (as an attachment), and
2. **Embeds the file at the end of the active note** using standard embed syntax (`![[…]]`).

The saved file persists in the vault independently of the note; removing the embed from the note does **not** delete the file — it must be deleted via the File explorer.

**Settings / format:** the official Audio recorder help page documents **no** configurable settings and does **not** specify the output file extension, container, codec, or bitrate. The previous draft's specific `.webm` extension and its claim that the file honors the "Default location for new attachments" setting are **UNVERIFIED** against the docs and are therefore not asserted here as fact; the exact extension and save location are platform- and version-sensitive. Richer recording (format choice, bitrate, pause/resume, waveform) is provided only by **community plugins** and is out of core scope.

**Preconditions & platform notes:** a working, permission-granted microphone is required ("make sure that your computer has a microphone configured and ready to use"); the app must obtain OS microphone permission. Available where microphone capture is permitted.

### 12.6 Composed capture workflows

These plugins are designed to compose. The clone MUST support at least these end-to-end flows:

- **Daily note + template capture.** Configure Templates and a daily-note template. Pressing the Daily notes ribbon (or its hotkey) creates today's note pre-filled from the template, with `{{date}}`, `{{time}}`, `{{title}}`, and `:format` overrides already substituted — a one-keystroke structured journal entry. Re-pressing later the same day re-opens the same note without re-templating.
- **Zettelkasten capture.** Unique note creator + a template yields an id-stamped, pre-structured atomic note in one action, ready to be linked with `[[wikilinks]]`.
- **Quick voice memo.** Inside any note (commonly the daily note), the Audio recorder ribbon captures a memo and embeds it inline, combining written and spoken capture in a single document.
- **Manual template insertion.** Within any open note, **Insert template** drops boilerplate (meeting notes, book notes, etc.) at the cursor with live date/time substitution, independent of the daily/unique flows.

A faithful clone MUST expose each plugin's command(s) in the command palette (so they are hotkey-bindable), expose each primary action that has one as a ribbon icon (Daily notes, Unique note creator, Audio recorder — the docs do not document a Templates ribbon icon), and MUST route all date/time formatting through the single shared token engine defined in 12.1 so that formats configured in one plugin behave identically in the others.


## 13. Bases (Database Views over Notes)

### 13.1 Definition and Purpose

A **Base** is a live, no-code database view built over a set of notes in the vault. Bases is a **core plugin**: it was introduced in **Obsidian 1.9.0** (released to early-access / Catalyst users on **2025-05-21**, desktop and mobile) and became available to all users in **1.9.10**. It treats each qualifying note as a **row** and each note **property** (see Section 5, Properties) plus each item of file metadata as a potential **column/field**.

A Base does **not** store note data. It is a *saved query and display configuration* that reads note frontmatter properties and file metadata **live** from the vault and renders them as a table, card grid, list, or map. All data displayed by a Base is backed by the underlying Markdown files and their YAML frontmatter. Editing a cell in a Base writes the new value **back into the underlying note's frontmatter property**.

Behavioral requirements for the clone:
- A Base MUST re-evaluate its filters, formulas, sort, and grouping against current vault metadata whenever notes change, so the view stays live.
- Editing an editable cell MUST persist the change to the corresponding note's YAML frontmatter, routed through the same property-writing behavior specified in Section 5.
- Base filter primitives (tag/link/folder/property membership) MUST return the same result set that the equivalent global Search operators (Section 8) would return over the vault metadata.

**Data sources a Base can read per note (row):**

| Source | Reference prefix | Examples |
|--------|------------------|----------|
| Note frontmatter properties | `note.` (or bare name, or `note["name"]`) | `note.author`, `status`, `note["price"]` |
| File / filesystem metadata | `file.` | `file.name`, `file.path`, `file.mtime` |
| Computed formulas | `formula.` | `formula.ppu` |

### 13.2 REQUIRED EXTERNAL FORMAT — the `.base` file

A Base is stored as a plain-text **`.base` file** whose contents are **YAML**. This is a required external interface format: the clone MUST read and write this exact schema for interoperability with Obsidian. The same YAML can also be **embedded inside a Markdown note** in a fenced code block whose info-string language is `base`:

````markdown
```base
views:
  - type: table
    name: Embedded view
```
````

- Standalone `.base` files open in a dedicated Bases view.
- Embedded ```` ```base ```` code blocks render inline in Reading view and Live Preview, and inside Canvas.
- New empty `.base` files and empty ```` ```base ```` blocks are valid and MUST render a blank, editable base.

#### Top-level YAML keys

| Key | Purpose |
|-----|---------|
| `filters` | Global filter (boolean tree) applied to **every** view in the base. |
| `formulas` | Named computed properties (expressions) available to all views as `formula.<name>`. |
| `properties` | Per-property display configuration (e.g. `displayName`). |
| `summaries` | Named custom aggregation expressions usable as column footers. |
| `views` | Ordered list of view definitions (the rendered, selectable tabs). |

#### Full example `.base` file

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

### 13.3 Filters

Filters decide **which notes appear**. They form a recursive boolean tree using the keys `and`, `or`, and `not`, whose values are lists containing either **filter statement strings** or nested boolean objects.

```yaml
filters:
  and:
    - file.hasTag("tag")
    - or:
        - file.hasTag("book")
        - and:
            - file.hasTag("article")
            - file.hasLink("Textbook")
    - not:
        - status == "archived"
```

**Two filter scopes**, combined with logical AND:
- Top-level `filters:` — global; applies to every view.
- A view's own `filters:` — additional constraints for that view; **concatenated with the global filter via AND**.

**Filter statement building blocks:**

- Comparison operators: `==`, `!=`, `>`, `<`, `>=`, `<=`
- Boolean operators within an expression: `!`, `&&`, `||`
- Metadata / membership functions (see §13.6), e.g. `file.hasTag("x")`, `file.hasLink("Note")`, `file.inFolder("Folder")`, `file.hasProperty("due")`, `tags.contains("book")`
- Any expression that evaluates to a truthy value keeps the row.

These primitives are the structured analogues of global Search operators (Section 8): `file.hasTag` ↔ `tag:`, `file.inFolder` ↔ `path:`/`file:`, and the link functions ↔ the `[[link]]`/backlink operators.

### 13.4 Views

`views:` is an **ordered list**; each entry is one view, rendered as a selectable tab. Obsidian ships **four official view types**:

| `type` | Behavior |
|--------|----------|
| `table` | Rows = files, columns = properties. Editable cells. |
| `list` | Files rendered as a bulleted / numbered list. |
| `cards` | Grid of cards; gallery-like, supports a cover image per card. |
| `map` | Files rendered as pins on an interactive map. |

> Additional view types may be provided by plugins; `type` accepts built-in or plugin-provided renderer names.

**Common view properties:**

| Key | Type | Meaning |
|-----|------|---------|
| `type` | string | View renderer (required). |
| `name` | string | Display name of the view / tab. |
| `limit` | number | Maximum rows shown. |
| `filters` | boolean tree | View-scoped filter (AND-combined with global). |
| `order` | list of property refs | Which columns/fields to show **and their left-to-right order**. A property absent from `order` is hidden in that view. |
| `sort` | list of `{property, direction}` | Multi-key sort; `direction` is `ASC` or `DESC`. Order of the list = sort priority. |
| `groupBy` | `{property, direction}` | Group rows under headers by a property; `direction` is `ASC` or `DESC`. |
| `summaries` | map `property: SummaryName` | Aggregation shown in each column's footer. |

Note (roles of `order` vs `sort`): `order:` selects the visible columns/fields and their sequence; `sort:` is a distinct list of `{property, direction}` objects controlling row ordering. They are independent keys.

#### Cards view display options

The Cards view renders one card per file and supports a **cover image** per card. The image value may be an internal attachment link (e.g. `[[image.png]]`), an external URL, or a hex color. Card display settings (which property supplies the image, image fit, and image aspect ratio) are configurable in the UI and persisted with the view. *(Exact YAML key names for these per-card image settings are UNVERIFIED.)*

### 13.5 Formulas and Summaries (computed columns)

**Formulas** are named expressions under `formulas:`; each becomes a virtual, read-only column referenced as `formula.<name>`:

```yaml
formulas:
  formatted_price: 'if(price, price.toFixed(2) + " dollars")'
  ppu: "(price / age).toFixed(2)"
```

- Formula expressions are always **stored as strings in YAML**; the actual output data type is determined by the type of the underlying data the expression produces.
- Inside an expression, reference other fields by:
  - bare name, `note.<name>`, or `note["<name>"]` — a note property
  - `file.<field>` — file metadata
  - `formula.<name>` — another formula

**Operators available in expressions:**

| Category | Operators / syntax |
|----------|--------------------|
| Arithmetic | `+` `-` `*` `/` `%`, grouping `( )` |
| Comparison | `==` `!=` `>` `<` `>=` `<=` |
| Boolean | `!` `&&` `||` |
| Date / duration math | A date plus/minus a duration string, e.g. `date + "1M"`, `now() - "1 week"`, `file.mtime > now() - "7d"`. Duration units: `y`/`year`/`years`, `M`/`month`/`months`, `w`/`week`/`weeks`, `d`/`day`/`days`, `h`/`hour`/`hours`, `m`/`minute`/`minutes`, `s`/`second`/`seconds`. Durations may also be built with `duration()`. |

**Value types** recognized in expressions: strings (single or double quotes), numbers, booleans (`true`/`false`, unquoted), dates (`date("2025-01-01 12:00:00")`, `today()`, `now()`), lists (via `list()` or property arrays, indexed with `[index]`), objects (dot or bracket access), links (frontmatter wikilinks auto-recognized, or `link("filename", "display")`), and files.

**Summaries** are column-footer aggregations. A view maps a column to a summary name via `summaries: { <propertyRef>: <SummaryName> }`. Built-in summary names, by applicable type:

| Applies to | Built-in summaries |
|------------|--------------------|
| Numeric | Average, Min, Max, Sum, Range, Median, Stddev |
| Date | Earliest, Latest, Range |
| Boolean | Checked, Unchecked |
| Any type | Empty, Filled, Unique |

Custom summaries are defined under the top-level `summaries:` key. Within a custom summary expression, the keyword `values` is the list of that column's values across the result set, e.g. `customAverage: 'values.mean().round(3)'`.

### 13.6 Functions reference

Bases expressions support **global functions** plus **type methods** invoked with dot syntax on a value.

**Global functions:**

| Function | Signature |
|----------|-----------|
| `escapeHTML` | `escapeHTML(html: string): string` |
| `date` | `date(date: string): date` |
| `duration` | `duration(value: string): duration` |
| `file` | `file(path: string \| file \| url): file` |
| `html` | `html(html: string): html` |
| `icon` | `icon(name: string): icon` |
| `if` | `if(condition: any, trueResult: any, falseResult?: any): any` |
| `image` | `image(path: string \| file \| url): image` |
| `link` | `link(path: string \| file, display?: value): Link` |
| `list` | `list(element: any): List` |
| `max` | `max(value1: number, value2: number, …): number` |
| `min` | `min(value1: number, value2: number, …): number` |
| `now` | `now(): date` |
| `number` | `number(input: any): number` |
| `today` | `today(): date` |
| `random` | `random(): number` |

**Type methods:**

| Type | Methods |
|------|---------|
| Any | `isTruthy()`, `isType(type)`, `toString()` |
| String | `contains(v)`, `containsAll(...values)`, `containsAny(...values)`, `startsWith(query)`, `endsWith(query)`, `isEmpty()`, `lower()`, `title()`, `trim()`, `replace(pattern, replacement)`, `repeat(count)`, `reverse()`, `slice(start, end?)`, `split(separator, n?)` |
| Number | `abs()`, `ceil()`, `floor()`, `round(digits)`, `toFixed(precision)`, `isEmpty()` |
| Date | `date()`, `format(format)`, `time()`, `relative()`, `isEmpty()` |
| List | `contains(v)`, `containsAll(...values)`, `containsAny(...values)`, `filter(bool)`, `flat()`, `join(separator)`, `map(expr)`, `reduce(expression, acc)`, `reverse()`, `slice(start, end?)`, `sort()`, `unique()`, `isEmpty()` |
| Link | `asFile()`, `linksTo(file)` |
| File | `asLink(display?)`, `hasLink(otherFile)`, `hasProperty(name)`, `hasTag(...values)`, `inFolder(folder)` |
| Object | `keys()`, `values()`, `isEmpty()` |
| Regexp | `matches(value)` |

**`file.` properties** available on every row:

| Property | Type | Meaning |
|----------|------|---------|
| `file.name` | string | Filename (with extension). |
| `file.basename` | string | Filename without extension. |
| `file.path` | string | Full vault-relative path. |
| `file.folder` | string | Parent folder path. |
| `file.ext` | string | File extension. |
| `file.size` | number | File size in bytes. |
| `file.ctime` | date | Creation time. |
| `file.mtime` | date | Modification time. |
| `file.tags` | list | All tags in the file (frontmatter + inline). |
| `file.links` | list | Internal links (including frontmatter links). |
| `file.embeds` | list | All embed references. |
| `file.backlinks` | list | Files linking to this file. (Documented as performance-heavy.) |
| `file.properties` | object | All frontmatter properties. |

### 13.7 The `this` context object

Expressions may reference `this`, which resolves to a file depending on **where the base is rendered**:

| Base location | `this` refers to |
|---------------|------------------|
| Standalone `.base` opened in the main content area | The base file itself (e.g. `this.file.folder`). |
| Embedded in a note or Canvas | The embedding file (e.g. `this.file.name`). |
| Rendered in a sidebar | The active file in the main content area. |

This enables backlinks-style, context-relative queries, e.g. `file.hasLink(this.file)` to show notes that link to the currently active file.

### 13.8 Per-property / per-column configuration

The top-level `properties:` map holds display configuration keyed by property reference (`status`, `formula.formatted_price`, `file.ext`, …). The documented sub-key is:

- `displayName` — the human-readable label shown in column headers. It affects headers only; filters and formulas still reference the property by its raw name.

Column **visibility and order** are controlled per-view by the view's `order:` list (a property absent from `order` is hidden in that view). Column **width**, cell display type, and text wrapping are adjustable in the UI and persisted. *(Exact YAML key names for width / display type / wrapping are UNVERIFIED.)*

### 13.9 Relationship to Properties (§5) and Search (§8)

- **Properties (§5):** Base columns *are* note properties. A Base is only as expressive as the frontmatter it reads; a property's declared type (text, number, date, checkbox, list, links) determines which operators, methods, and summaries apply (e.g. numeric summaries, `Date.format()`). Editing a Base cell mutates the note's YAML frontmatter, so the clone MUST persist those edits through the same property-writing behavior as Section 5.
- **Search (§8):** Base filters query the same vault metadata that global Search reads. `file.hasTag`, `file.inFolder`, and the link functions are the structured analogues of the `tag:`, `path:`/`file:`, and link/backlink search operators. A Base is, in effect, a persisted, columnar, editable saved search with computed columns and aggregations.


## 14. Extensibility: Plugin System & API Surface

Obsidian is a platform: nearly every surface of the app can be extended by third-party code. This section specifies the extension model as a **capability contract** — the set of capabilities a clone MUST expose so equivalent extensions can be built — while documenting Obsidian's actual observable interface (on-disk plugin layout, manifest schema, JavaScript API names) as **REQUIRED EXTERNAL INTERFACE/FORMAT facts**.

> **CRITICAL FRAMING (include verbatim):** If binary compatibility with existing Obsidian plugins is a goal, the JavaScript API described here is a hard external interface. If only EQUIVALENT extensibility is required, treat this as a capability contract and implement it by any means.

There are two extension classes:

- **Core plugins** — first-party features (e.g. Backlinks, Graph view, Daily notes, Canvas) toggled under Settings → Core plugins. They ship with the app and are enabled/disabled but not installed.
- **Community plugins** — third-party code installed into the vault. This section focuses on the community-plugin model, which is the public extensibility surface.

### 14.1 Plugin On-Disk Layout (REQUIRED EXTERNAL FORMAT)

A community plugin is a folder inside the vault's config directory:

```
<vault>/.obsidian/plugins/<plugin-id>/
├── manifest.json   (REQUIRED — plugin metadata)
├── main.js         (REQUIRED — compiled JavaScript entry point, CommonJS module)
├── styles.css      (OPTIONAL — injected into the app when the plugin loads)
└── data.json       (OPTIONAL — plugin's persisted user data/settings)
```

- The config directory is normally `.obsidian` but is user-configurable; a clone MUST resolve the plugins folder relative to the vault's configured config directory rather than hard-coding `.obsidian`.
- The folder name conventionally equals the plugin `id`, but the authoritative id is the `manifest.json` `id` field. (For local development some helper APIs assume folder name == `id`.)
- `main.js` MUST be a single self-contained bundle (all dependencies bundled in). It is loaded as a CommonJS module whose **default export** is the plugin class.
- The list of enabled plugin ids is stored separately in `<vault>/.obsidian/community-plugins.json` (a JSON array of id strings). A plugin folder present on disk but whose id is absent from this list is **installed-but-disabled**.

#### manifest.json schema (REQUIRED EXTERNAL FORMAT)

Confirmed against the official Manifest reference. Fields marked "Yes" are required for a plugin to load and to be accepted into the community directory.

| Field | Type | Required | Meaning / Rules |
|-------|------|----------|-----------------|
| `id` | string | Yes | Unique plugin id. MUST contain **only lowercase letters and hyphens**; MUST NOT contain `obsidian`; MUST NOT end with `plugin`. |
| `name` | string | Yes | Display name shown in the directory and settings. |
| `version` | string | Yes | Semantic Version in the exact format `x.y.z`. On distribution it MUST equal the GitHub release tag (the tag is the bare version, **not** `v`-prefixed). |
| `minAppVersion` | string | Yes | Minimum Obsidian version required to load the plugin. |
| `description` | string | Yes | Short description shown in the directory and settings. |
| `author` | string | Yes | Author name. |
| `isDesktopOnly` | boolean | Yes | `true` if the plugin uses Node.js or Electron APIs (cannot run on mobile). |
| `authorUrl` | string | No | Link to the author's website. |
| `fundingUrl` | string \| object | No | Single URL, or an object mapping labels → URLs, for financial support. Drives the "heart"/funding affordance in the plugin's settings row. |

**Name/policy constraints (from directory submission policy, not enforced by the manifest parser):** names SHOULD be short and descriptive; prefer English and Basic Latin characters only; no punctuation except hyphens, plus signs, and parentheses; no emoji or special characters. Names SHOULD NOT gratuitously include the word "Obsidian" or "Plugin", and MUST NOT collide with existing directory entries. A clone's loader MUST enforce the hard `id` rules above; the name rules are review-time policy.

```json
{
  "id": "my-plugin",
  "name": "My Plugin",
  "version": "1.0.3",
  "minAppVersion": "1.5.0",
  "description": "Does a useful thing.",
  "author": "Jane Doe",
  "authorUrl": "https://example.com",
  "fundingUrl": { "Buy Me a Coffee": "https://buymeacoffee.com/jane" },
  "isDesktopOnly": false
}
```

The same manifest schema (common fields only: `author`, `name`, `version`, `minAppVersion`, `authorUrl`, `fundingUrl`) is reused for themes; the plugin-specific fields (`id`, `description`, `isDesktopOnly`) apply to plugins.

### 14.2 Plugin Lifecycle (Capability Contract)

The host MUST implement an **enable/disable** model with paired **load/unload** hooks and a **register pattern** so that resources are auto-cleaned on unload.

The plugin's entry class extends a base `Plugin` class (which itself extends a `Component` lifecycle base) and exposes the following members (all names confirmed against the TypeScript API):

| Member | Kind | Behavior |
|--------|------|----------|
| `app` | property | The host `App` object (root capability handle). Type `App`. |
| `manifest` | property | The parsed `manifest.json`. Type `PluginManifest`. |
| `onload()` | override | Called when the plugin is enabled/loaded. All registrations should happen here. May be `async`. |
| `onunload()` | override | Called when the plugin is disabled/unloaded. Must release anything not auto-registered. |
| `onUserEnable()` | override | Called only when a user newly enables the plugin (initial setup), not on every app start. |
| `onExternalSettingsChange()` | override (optional) | Called when `data.json` is modified on disk externally (e.g. by Sync). |
| `loadData()` | method | Returns the parsed contents of `data.json` (or `null` if absent). |
| `saveData(data)` | method | Serializes `data` to `data.json`. |
| `register(cb)` | inherited | Registers an arbitrary teardown callback run on unload. |
| `registerEvent(eventRef)` | inherited | Registers an event subscription; auto-detached on unload. |
| `registerDomEvent(el, type, cb, opts?)` | inherited | DOM listener auto-removed on unload. |
| `registerInterval(id)` | inherited | Wraps a timer id so it is cleared on unload. |
| `addChild(component)` | inherited | Attaches a child component so it shares this component's lifecycle. |
| `addCommand(cmd)` / `removeCommand(id)` | method | Register / unregister a command (see §14.3). |

**Register-pattern rule:** Any resource acquired through a `register*`/`add*` method is tracked by the plugin's lifecycle and automatically torn down on unload. Anything acquired outside this pattern MUST be manually released in `onunload()`.

Minimal example:

```ts
import { Plugin, Notice } from "obsidian";

export default class HelloWorldPlugin extends Plugin {
  async onload() {
    const data = await this.loadData();
    this.addRibbonIcon("dice", "Greet", () => new Notice("Hello, world!"));
  }
  onunload() { /* auto-registered resources already cleaned */ }
}
```

### 14.3 Capabilities the Host MUST Expose

Each capability below is named with its Obsidian API surface so a clone can offer an equivalent. Capabilities hang off the `app` object (`app.vault`, `app.workspace`, `app.metadataCache`, etc.) or off registration methods on the plugin instance.

#### Vault (file storage) — `app.vault`

| Capability | API name |
|-----------|----------|
| Read file fresh from disk | `read(file)` |
| Read via cache when unchanged (preferred for display) | `cachedRead(file)` |
| Read binary | `readBinary(file)` |
| Create file / binary / folder | `create(path, data)`, `createBinary(path, buf)`, `createFolder(path)` |
| Overwrite file contents | `modify(file, data)` |
| Atomic read-modify-write | `process(file, fn)` (preferred over read+modify to avoid clobbering concurrent writes) |
| Rename/move | `rename(file, newPath)` |
| Delete permanently / to trash | `delete(file)`, `trash(file, useSystemTrash)` |
| Lookup by path | `getFileByPath(path)`, `getFolderByPath(path)`, `getAbstractFileByPath(path)` |
| Enumerate | `getFiles()`, `getMarkdownFiles()`, `getAllLoadedFiles()` |
| Low-level FS (incl. hidden folders) | `vault.adapter` |
| File-change events | `vault.on("create" \| "modify" \| "delete" \| "rename", cb)` |

Objects: `TFile` (has `path`, `name`, `basename`, `extension`, `stat`), `TFolder`, and their common base `TAbstractFile`.

#### Workspace (panes/layout) — `app.workspace`

The host MUST let extensions open files, split/detach panes, register custom view types, and observe the active file/editor.

| Capability | API name |
|-----------|----------|
| Get a leaf (pane), optionally new/split | `getLeaf(newLeaf?)`, `getLeftLeaf(split)`, `getRightLeaf(split)` |
| Open a file in a leaf | `leaf.openFile(file)`, or `openLinkText(linktext, sourcePath)` |
| Set a leaf to a custom view | `leaf.setViewState({ type, state })` |
| Find leaves of a view type | `getLeavesOfType(type)` |
| Iterate all leaves | `iterateAllLeaves(cb)` |
| Detach a leaf | `leaf.detach()` |
| Active-file / active-editor helpers | `getActiveFile()`, `activeEditor`, `getActiveViewOfType(ViewClass)` |
| Reveal a leaf | `revealLeaf(leaf)` |
| Events | `on("file-open", cb)`, `on("active-leaf-change", cb)`, `on("layout-change", cb)`, `onLayoutReady(cb)` |

**Custom views:** register with `plugin.registerView(type, (leaf) => new MyView(leaf))`. A view subclasses `ItemView`/`View` and implements `getViewType()`, `getDisplayText()`, `getIcon()`, `onOpen()`, `onClose()`, building UI inside `contentEl`. Plugins MUST NOT hold long-lived direct references to view instances; query them via `getLeavesOfType()` because the host may create, destroy, or re-instantiate views.

**Deferred views (version-sensitive; `WorkspaceLeaf#isDeferred` and `WorkspaceLeaf#loadIfDeferred` added in Obsidian 1.7.2).** To save memory and speed startup, the host defers tabs by default: when the app loads, every leaf's view starts as a lightweight deferred placeholder and is only switched to the real `View` instance once the tab becomes visible. Consequences a clone MUST reproduce and plugins MUST tolerate:

- When iterating the workspace (`iterateAllLeaves` / `getLeavesOfType`), a plugin MUST perform an `instanceof` check on `leaf.view` before assuming a specific view type — a deferred leaf's `view` is not the expected class.
- To force full construction before touching a leaf's view internals, call `await leaf.loadIfDeferred()` (guarded with `if (requireApiVersion('1.7.2'))` for older-host compatibility). Calling it removes the memory optimization for that view, so it should be used sparingly.

#### Metadata cache — `app.metadataCache`

The host MUST maintain a parsed index of every note and expose it.

| Capability | API name |
|-----------|----------|
| Parsed metadata for a file | `getFileCache(file)` → `CachedMetadata` |
| Metadata by path | `getCache(path)` |
| Resolved links graph | `resolvedLinks` (`{ [src]: { [dest]: count } }`) |
| Unresolved (dangling) links | `unresolvedLinks` |
| Resolve a link target | `getFirstLinkpathDest(linkpath, sourcePath)` |
| Backlinks for a file | `getBacklinksForFile(file)` |
| Change events | `on("changed", cb)`, `on("resolved", cb)`, `on("deleted", cb)` |

`CachedMetadata` exposes `frontmatter` (parsed YAML properties), `links`, `embeds`, `tags`, `headings`, `blocks`, `sections`, and `listItems` — each with position offsets into the source.

#### Commands — `plugin.addCommand(command)`

Registers an invocable command surfaced in the Command Palette and in hotkey settings. `plugin.removeCommand(id)` unregisters it. Command object fields include `id`, `name`, an optional `hotkeys` array of default bindings, and exactly one callback form:

- `callback` — app-scoped, always available.
- `checkCallback(checking)` — conditional availability (returns truthy when runnable; when `checking` is `true`, only reports availability without performing the action).
- `editorCallback(editor, ctx)` / `editorCheckCallback(checking, editor, ctx)` — editor-scoped (only active when a Markdown editor is focused).

```ts
this.addCommand({
  id: "insert-date",
  name: "Insert current date",
  editorCallback: (editor) => editor.replaceSelection(new Date().toISOString()),
  hotkeys: [{ modifiers: ["Mod"], key: "d" }]
});
```

`modifiers` values are `"Mod"` (Cmd on macOS, Ctrl elsewhere), `"Ctrl"`, `"Meta"`, `"Alt"`, `"Shift"`.

#### UI surfaces

| Surface | API name |
|---------|----------|
| Ribbon (side toolbar) icon | `addRibbonIcon(icon, title, cb)` → element |
| Status bar item | `addStatusBarItem()` → element |
| Settings tab | `addSettingTab(new MySettingTab(app, this))` (extends `PluginSettingTab`; builds rows via the `Setting` builder) |
| Context menu items | via `Menu` and `workspace.on("file-menu" \| "editor-menu", cb)` |
| Transient toast | `new Notice(message, timeout?)` |
| Dialogs | `Modal`, `SuggestModal`, `FuzzySuggestModal` (built on `Modal`) |
| Inline editor autocomplete | `registerEditorSuggest(new MySuggest(app))` (extends `EditorSuggest`) |

Icons reference the built-in icon set (Lucide icon names such as `"dice"`); `addIcon(name, svg)` registers custom SVG icons.

#### Editor extensions (Live Preview) — `plugin.registerEditorExtension(ext)`

**INTERFACE FACT:** Per the official docs, "An Obsidian editor extension is the same thing as a CodeMirror 6 extension." The editing surface is a CodeMirror 6 (CM6) instance. `registerEditorExtension([...])` accepts an array of CM6 extension objects — the most common being view plugins (`ViewPlugin`) and state fields (`StateField`), along with decorations, widgets, and facets — that alter how Markdown looks/behaves in Live Preview (the WYSIWYG editing mode). For a clone aiming only at equivalent capability, restate this as: **the host MUST let extensions add live decorations, widgets, and editor state to the editing surface, applied incrementally as the document changes.**

#### Markdown post-processors (Reading view)

To transform rendered (HTML) output in Reading view:

| Capability | API name |
|-----------|----------|
| Post-process rendered DOM | `registerMarkdownPostProcessor(fn, sortOrder?)` — `fn(element, context)` mutates the rendered section |
| Handle a fenced code block language | `registerMarkdownCodeBlockProcessor(lang, fn, sortOrder?)` — `fn(source, el, ctx)` renders custom output for ```` ```lang ```` blocks |

The post-processor receives a `MarkdownPostProcessorContext` with `sourcePath`, `frontmatter`, and `getSectionInfo(el)`. Docs distinguish: editor extensions change Live Preview; Markdown post-processors change Reading view.

#### Programmatic rendering — `MarkdownRenderer`

`MarkdownRenderer.render(app, markdown, el, sourcePath, component)` renders a Markdown string into a DOM element using the same pipeline as Reading view, so plugins can display formatted content anywhere. (An older static method `MarkdownRenderer.renderMarkdown(...)` exists and is deprecated.)

#### CORS-free HTTP — `requestUrl`

**INTERFACE FACT.** `requestUrl(request)` is described in the docs as "similar to `fetch()`, request a URL using HTTP/HTTPS, without any CORS restrictions" — the request is routed through the host rather than the browser `fetch`. It accepts a URL string or a `RequestUrlParam`:

| Param field | Meaning |
|-------------|---------|
| `url` | Target endpoint (required) |
| `method` | HTTP verb (default `GET`) |
| `headers` | Request headers object |
| `body` | Payload (string or `ArrayBuffer`) |
| `contentType` | MIME type |
| `throw` | If `true`, reject on non-2xx status (default behavior throws on error status) |

Returns a promise resolving to a `RequestUrlResponse` exposing `status`, `headers`, `text`, `json`, and `arrayBuffer`. (Exact `RequestUrlParam`/`RequestUrlResponse` field set and the precise default of `throw` were only partially confirmable from the live docs — see uncertainties.)

#### Data persistence

`loadData()` / `saveData(obj)` read/write the plugin's `data.json`. `onExternalSettingsChange()` (optional override) fires when `data.json` is modified on disk externally (e.g. by Sync). This is the canonical settings-storage capability; a clone MUST persist per-plugin JSON at `<vault>/.obsidian/plugins/<id>/data.json`.

### 14.4 Distribution & Security

**Community directory (INTERFACE FACT).** The official registry lives in the GitHub repo **`obsidianmd/obsidian-releases`**; the master plugin list is the file **`community-plugins.json`** (an array of entries with fields including `id`, `name`, `author`, `description`, `repo`). Obsidian reads this list, and the `name`, `author`, and `description` fields are used for in-app search. Submission flow:

1. Host the plugin source on a public GitHub repo whose default-branch HEAD contains a valid `manifest.json`.
2. Create a GitHub **release** whose tag exactly equals `manifest.json` `version` (bare, not `v`-prefixed), attaching `manifest.json`, `main.js`, and optional `styles.css` as individual binary release assets.
3. Open a PR adding an entry to `community-plugins.json`.
4. Pass automated validation plus human review against the developer policies.

Only the initial submission adds the registry entry; thereafter users download new versions directly from the plugin's GitHub releases from within Obsidian. Users browse the directory in-app or on the web.

**In-app install/enable flow.** Settings → **Community plugins** → **Browse** → select a plugin → **Install** → **Enable**. Installed plugins are managed under Settings → Community plugins → **Installed plugins** with per-plugin controls: settings (gear), hotkeys, funding (heart, shown only when `fundingUrl` is set), uninstall (trash), and an enable/disable toggle.

**Restricted Mode (INTERFACE FACT; formerly "Safe Mode").** Third-party community plugins are **disabled by default**. The user MUST explicitly **turn off Restricted Mode** before any community plugin can be installed or run. The host displays a trust warning to the effect that community plugins run third-party code that could potentially do harm. A clone MUST default to a restricted state and require an explicit, informed opt-in before executing any third-party code.

**Updates are manual (security posture).** Plugins do not silently auto-update. Users run Settings → Community plugins → **Check for updates**, then **Update all** or update individually.

**Beta installs via BRAT.** Plugins not yet in the directory are distributed as an ordinary GitHub repo with release assets and installed with the community plugin **BRAT** ("Beta Reviewer's Auto-update Tool"): the user pastes the GitHub repo path into BRAT's "Add beta plugin" command, and BRAT fetches the release assets into `.obsidian/plugins/<id>/` and keeps them updated. This is the standard channel for pre-release/beta testing. (BRAT is itself a community plugin, not a first-party feature.)

### 14.5 Platform Capability Differences (Desktop vs Mobile)

| Aspect | Desktop | Mobile (iOS / Android) |
|--------|---------|------------------------|
| Runtime | Full app runtime with **Node.js and Electron/OS APIs** available to plugins | Browser-based **sandbox**: no Node.js, no direct filesystem access, no `child_process`, no native OS access |
| File access | Node `fs` plus Vault API | Vault API / `vault.adapter` only |
| `isDesktopOnly: true` plugins | Load normally | **Do not load** — hidden/unavailable |
| Networking | `requestUrl` + Node | `requestUrl` (host-provided) |

Because of this, a plugin that touches Node/Electron/OS APIs MUST set `isDesktopOnly: true`, and the host MUST refuse to load such plugins on mobile. Plugins targeting both platforms MUST confine themselves to the cross-platform JavaScript API (Vault, Workspace, MetadataCache, `requestUrl`, DOM). A clone MUST expose platform detection to plugins (Obsidian provides `Platform.isMobile`, `Platform.isDesktop`, `Platform.isDesktopApp`, `Platform.isIosApp`, `Platform.isAndroidApp`) so extensions can branch on capability.


## 15. Theming, Appearance & CSS Customization

Obsidian's entire visual presentation is driven by Cascading Style Sheets (CSS). The app ships a large, documented set of CSS custom properties ("design tokens") that themes, snippets, and plugins are expected to override, rather than fighting raw internal selectors. A clone MUST expose an equivalent styling contract: a stable set of named CSS variables, a light/dark scoping convention, a folder-based theme package format, a folder-based snippet mechanism, and a per-note `cssclasses` property.

Themes and snippets are **pure CSS with no scripting** — they cannot execute JavaScript. Any styling capability requiring logic belongs to a plugin, not a theme or snippet.

The theme package format, snippet folder layout, `manifest.json` fields, `cssclasses` property, `.theme-light`/`.theme-dark` scoping classes, and the documented CSS-variable names are all **REQUIRED EXTERNAL INTERFACE/FORMAT facts** — a clone must match them to be compatible with existing Obsidian themes, snippets, and vaults.

### 15.1 Appearance settings (`Settings → Appearance`)

The Appearance tab is the primary user-facing surface for styling. Settings persist to `.obsidian/appearance.json`. The following controls MUST be present with the described behavior. (Exact label wording and some defaults are noted as UNVERIFIED where they could not be confirmed against the current release documentation.)

| Setting | Behavior | Options / default |
|---|---|---|
| **Base color scheme** | Selects the app's light/dark mode. Applies `theme-light` or `theme-dark` class at the app root (see 15.5). | `Adapt to system` (follows OS light/dark preference), `Light`, `Dark`. Default: adapt to system. |
| **Accent color** | Sets the primary accent hue used across the UI (links, active states, buttons). Exposed to CSS as accent tokens (see 15.6). | Color picker; default is the built-in Obsidian purple/violet (exact hex UNVERIFIED). |
| **Themes** (with **Manage**) | Selects the active community/custom theme or the built-in default. **Manage** opens the community theme browser to install themes. | Dropdown of installed themes plus the default theme. Default: default (built-in Obsidian styling). |
| **Interface font** | Font family for the app chrome (menus, sidebars, ribbon). | Font list; empty = default system UI font stack. |
| **Text font** | Font family for note content in editing and reading views. | Font list; empty = default. |
| **Monospace font** | Font family for code blocks, inline code, and other monospace contexts. | Font list; empty = default monospace. |
| **Font size** | Global base text size (a quick zoom for note text), adjustable via slider/stepper. | Numeric px; default value UNVERIFIED (commonly 16px). |
| **Quick font size adjustment** | When enabled, Ctrl/Cmd + mouse wheel over a note adjusts font size. | Toggle. |
| **Readable line length** | When on, note content is constrained to a comfortable maximum width and centered; when off, content fills the full editor width. | Toggle; default on. |
| **Show inline title** | Shows the note's filename as an editable title at the top of the note body. | Toggle; default on. |
| **Show tab title bar** | Shows the horizontal tab bar. | Toggle; default on. |
| **Ribbon menu** | Show/hide and configure the left ribbon of action icons. | Configure / toggle. |
| **Translucent window** | Makes the app window background translucent (blur/vibrancy). | Toggle. **Platform note:** availability is platform-dependent (macOS supports it); Windows translucency support has varied across 1.x releases (exact version behavior UNVERIFIED). |
| **Zoom level** (Advanced) | Scales the entire UI. Also bindable to the **Zoom in** / **Zoom out** commands (Ctrl/Cmd + `+` / `-`). | Numeric zoom. |
| **CSS snippets** | Lists `.css` files found in `.obsidian/snippets`, each with an enable toggle, plus **Open snippets folder** and **Reload snippets** actions (see 15.3). | Per-snippet toggles. |

**Mobile note:** the mobile app exposes a reduced Appearance panel (color scheme, theme, fonts, font size, and a CSS-snippets section with **Reload snippets**). There is no **Open snippets folder** button on mobile — the user places snippet files into the vault's config folder manually via a file manager. Translucency and desktop app-icon customization are desktop-only.

### 15.2 Themes — package format (REQUIRED EXTERNAL INTERFACE/FORMAT)

A **theme** is a folder installed under `.obsidian/themes/<Theme Name>/`. The theme directory name MUST exactly match the `name` property in `manifest.json`.

```
.obsidian/
  themes/
    Some Theme/
      manifest.json   (required — theme metadata)
      theme.css       (required — the stylesheet that restyles the app)
```

`theme.css` is loaded and applied globally when the theme is the active theme. It contains only CSS. `manifest.json` describes the theme:

```json
{
  "name": "Some Theme",
  "version": "1.2.0",
  "minAppVersion": "1.0.0",
  "author": "Jane Designer",
  "authorUrl": "https://janedesigner.com",
  "fundingUrl": "https://buymeacoffee.com/janedesigner"
}
```

Confirmed `manifest.json` fields for themes (per the developer Manifest reference):

| Field | Required | Type | Meaning |
|---|---|---|---|
| `name` | Yes | string | Display name shown in settings. **Cannot be changed once the theme is submitted to the community directory.** Theme names **may not contain the word "Theme"**. |
| `version` | Yes | string | Version using Semantic Versioning in the format `x.y.z`. |
| `minAppVersion` | Yes | string | Minimum required Obsidian version. An app older than this will not install/enable the theme. |
| `author` | Yes | string | The author's name. |
| `authorUrl` | No | string | A URL to the author's website. |
| `fundingUrl` | No | string \| object | A single URL, or an object mapping labels to URLs where users can support the project financially (e.g. `{ "Buy Me a Coffee": "https://…", "GitHub Sponsor": "https://…" }`). |

**Distribution & installation.** Themes are distributed through the in-app community themes directory, reached via `Settings → Appearance → Themes → Manage`. Installing a theme (**Install and use**) downloads its folder into `.obsidian/themes/` and applies it immediately. Users may also install manually by copying a theme folder there. To revert, the user selects **Stop using this theme**, returning to the built-in default styling. Themes update manually via **Check for updates** / **Update** (or **Update all**). Switching the active theme re-applies styling live, without restart.

A well-formed theme SHOULD style **both** light and dark modes by defining variable values under both `.theme-light` and `.theme-dark` (see 15.5).

### 15.3 CSS snippets (REQUIRED EXTERNAL INTERFACE/FORMAT)

Snippets are individual `.css` files for targeted tweaks, stored in the vault config folder under `.obsidian/snippets/`:

```
.obsidian/
  snippets/
    red-border.css
    wider-tables.css
```

Desktop workflow (confirmed):

1. Open `Settings → Appearance → CSS snippets` and click **Open snippets folder** to open `.obsidian/snippets`.
2. Create a `<name>.css` file in that folder.
3. Click **Reload snippets** so the new file appears in the list.
4. Toggle the snippet on. Multiple snippets may be enabled simultaneously; they stack with the active theme's CSS and the app defaults.

Mobile workflow: locate the vault path (via **Manage vaults**), open the config folder, create a `snippets` folder if needed, add the `.css` file, then in `Settings → Appearance → CSS snippets` tap **Reload snippets** and toggle the snippet on.

**Hot reload.** Once a snippet is enabled, Obsidian automatically detects changes to the `.css` file and applies them when the file is saved — no restart needed. In some cases the user may need to run the Command palette command **"Reload app without saving"** ("Reload Obsidian without saving") to see changes reflected in the current theme or note.

Enabled snippets and the active theme are recorded in `.obsidian/appearance.json` (observable keys include a snippets-enabled list and a theme name; exact key names such as `enabledCssSnippets` and `cssTheme` are UNVERIFIED against the current release but are present in that file).

### 15.4 The `cssclasses` property (per-note scoping) (REQUIRED EXTERNAL INTERFACE/FORMAT)

The `cssclasses` frontmatter property adds one or more CSS class names to the container element of a specific note, so a snippet or theme rule can target only notes that opt in. The value is a list of class names.

```yaml
---
cssclasses:
  - red-border
  - wide
---
```

A matching snippet targets those classes. Official example:

```css
.red-border img {
  border-color: #ff0000;
  border-style: solid;
}
```

Every note whose `cssclasses` contains `red-border` renders its images with a red border; notes without it are unaffected. The class is applied to the note's view container in both editing and reading views.

The singular legacy key `cssclass` was the earlier form and may still be recognized for backward compatibility; the current, documented property name is the plural `cssclasses` (its type is a list). New content SHOULD use `cssclasses`.

### 15.5 Light/dark scoping and root-level variables (REQUIRED EXTERNAL INTERFACE/FORMAT)

The app root always carries exactly one of two theme-mode classes based on the Base color scheme:

- `.theme-light` — light mode active
- `.theme-dark` — dark mode active

Design-token variables are defined at the root and **overridden per mode** by scoping to these classes. A theme or snippet supplies different token values for each mode. Official example:

```css
.theme-dark {
  --background-primary: #18004F;
  --background-secondary: #220070;
}
.theme-light {
  --background-primary: #ECE4FF;
  --background-secondary: #D9C9FF;
}
```

Components then consume the tokens rather than hard-coding colors:

```css
.some-panel {
  background-color: var(--background-secondary);
}
```

Because tokens cascade from the root, overriding a single variable re-colors every component that references it — the intended, low-friction customization path (the docs state this "eliminates the need for complex CSS selectors"). A clone MUST implement this two-class light/dark scoping and resolve variables via the normal CSS cascade so that theme/snippet overrides beat defaults. When Base color scheme is `Adapt to system`, the active class MUST switch in response to OS light/dark preference changes.

### 15.6 The CSS-variable contract (design tokens) (REQUIRED EXTERNAL INTERFACE/FORMAT)

Obsidian documents **hundreds** of CSS custom properties (its own words: "hundreds of CSS variables"). Themes and snippets are expected to override these tokens rather than target raw internal selectors — internal DOM structure and class names are not a stable API; the variables are the supported customization surface. A clone MUST expose an equivalent, documented token set organized into the same categories and sub-groups.

Confirmed categories and sub-groups (from `docs.obsidian.md/Reference/CSS variables`):

| Category | Description | Sub-groups (confirmed) | Example variable names |
|---|---|---|---|
| **Foundations** | Abstracted variables for colors, spacing, typography and more | Borders, Colors, Cursor, Icons, Layers, Radiuses, Spacing, Typography | `--background-primary`, `--background-secondary`, `--text-normal`, `--text-muted`, `--text-faint`, `--text-accent`, `--interactive-accent`, `--radius-s`/`--radius-m`/`--radius-l`, `--size-4-2` (spacing scale) |
| **Components** | Interactive components used throughout the app | Button, Checkbox, Color input, Dialog, Dragging, Indentation guides, Modal, Multi-select, Navigation, Popover, Slider, Tabs, Text input, Toggle | `--interactive-normal`, `--interactive-hover`, `--modal-background`, `--tab-background-active`, `--toggle-thumb-color` |
| **Editor** | Content types and variables used for editing and reading text files | Block, Blockquote, Callout, Code, Embed, File, Footnote, Headings, Horizontal rule, Inline title, Link, List, Properties, Table, Tag | `--h1-color`, `--h1-size`, `--code-background`, `--blockquote-border-color`, `--callout-border-width`, `--list-indent`, `--table-border-color`, `--tag-background` |
| **Plugins** | Core plugin interface elements | Canvas, File explorer, Graph, Search | `--canvas-background`, `--nav-item-color`, `--graph-line`, `--search-result-background` |
| **Window** | Application chrome | Divider, Ribbon, Scrollbar, Status bar, Window frame, Workspace | `--divider-color`, `--ribbon-background`, `--scrollbar-thumb-bg`, `--status-bar-background`, `--titlebar-background` |
| **Obsidian Publish** | Variables for Obsidian Publish sites | Site fonts, Site header, Site navigation, Site components, Site sidebars, Site pages | `--publish-*` family |

Example variable names are illustrative of the naming convention (`--<domain>-<role>[-<variant>]`); the sub-group lists above are the authoritative, confirmed groupings.

**Accent color.** The Appearance accent color is surfaced through accent tokens. Obsidian exposes the accent as HSL components (`--accent-h`, `--accent-s`, `--accent-l`) that are composed into the accent color used by `--interactive-accent` and related tokens, so the user's chosen accent flows into every accented element. (The exact set of derived accent variables is documented under Foundations → Colors; specific derived names beyond `--accent-h/s/l` and `--interactive-accent` are UNVERIFIED here.)

Plugins are encouraged to build their own UI out of these same variables so custom elements automatically match the active theme.

### 15.7 Behavioral rules summary

- Themes and snippets are **CSS only**; no script execution. A styling need that requires logic must be a plugin.
- Exactly one of `.theme-light` / `.theme-dark` is present on the app root at all times; `Adapt to system` switches it in response to OS preference changes.
- The active theme (or built-in default) plus all enabled snippets are composited via the normal CSS cascade; snippets/themes override defaults, and later-loaded rules of equal specificity win.
- Snippet and theme file changes hot-reload on save once enabled; adding/removing snippet files requires **Reload snippets** to update the list. Running **Reload app without saving** forces a full styling refresh.
- The theme directory name MUST equal the `manifest.json` `name`; `minAppVersion` gates installation/enablement; theme names may not contain the word "Theme" and cannot be renamed after community submission.
- `cssclasses` (list) scopes rules to individual notes and applies in both editing and reading views.
- A clone MUST treat the documented CSS variables — not internal selectors — as the stable, versioned styling API, organized into the same six categories.


## 16. Services, Platforms, Licensing & Ecosystem

This section specifies the commercial and operational context surrounding the Obsidian app: the two paid subscription add-on services (Sync and Publish), the free Web Clipper browser extension, the licensing and pricing model, the supported platforms and their capability differences, and the surrounding ecosystem. A faithful clone MUST reproduce the *behaviors and on-disk/observable interfaces* described here where they touch local files. The hosted-service backends themselves are separate infrastructure; they are documented here so the clone's local behavior (settings surfaces, selective-sync rules, conflict handling, exported formats) matches what Obsidian exposes on the client.

All prices and counts below were verified against `obsidian.md/pricing`, `obsidian.md/sync`, `obsidian.md/publish`, `obsidian.md/help/web-clipper`, and `obsidian.md/about` as of July 2026. **Prices and counts are volatile — a rebuild MUST re-verify current numbers before shipping.**

Scope note on implementation neutrality: this section documents Obsidian's own observable formats (config file names, selective-sync file-type lists, values wording) and its commercial rules. It does NOT prescribe how a clone implements sync transport, encryption libraries, hosting, or storage backends — those are the building agent's choices.

### 16.1 Licensing & Pricing Model (REQUIRED PRODUCT FACTS)

Core principles that define the product:

- **The app is free.** No account is required to download, install, or use Obsidian. There are no ads and no telemetry. No app features are gated behind login. An account is required ONLY to purchase and manage the paid add-on services (Sync, Publish) and the optional support licenses (Catalyst, Commercial).
- **Commercial use is free.** As of the February 2025 change ("Obsidian is free for work"), a Commercial license is **no longer required** for business use. Anyone — including companies of any size — may use Obsidian for work at no cost. The Commercial license still exists as an *optional* way to support development.
- **Data ownership.** Notes are stored locally as plain-text Markdown in a user-controlled folder ("vault"); no service or account is required to read or edit them.
- **Source model.** The **core app is proprietary/closed-source.** However, the developer documentation, the plugin/theme API TypeScript type definitions, and the JSON Canvas file-format specification are published openly. JSON Canvas is released as an open spec at `jsoncanvas.org`; the API typings are published openly for plugin authors.

#### Price table (verified July 2026 — re-verify before shipping)

| Item | Type | Price | Notes |
|---|---|---|---|
| Obsidian app | Free | $0 | No account needed; no telemetry |
| Commercial license | Optional, per user/year | $50 USD/user/year | No longer required for business use; supports development |
| Catalyst — Insider | One-time | $25 USD | Access to insider (early beta) builds |
| Catalyst — Supporter | One-time | $50 USD | Insider builds + exclusive Discord channel |
| Catalyst — VIP | One-time | $100 USD | Earliest beta access + exclusive Discord channel |
| Sync — Standard | Subscription, per user | $4/user/mo billed annually; $5/user/mo billed monthly | See 16.2 |
| Sync — Plus | Subscription, per user | $8/user/mo billed annually; $10/user/mo billed monthly | See 16.2 |
| Publish | Subscription, per site | $8/site/mo billed annually; $10/site/mo billed monthly | See 16.3; 7-day refund guarantee |
| Education / nonprofit discount | Discount | 40% off Sync & Publish | Eligible students, faculty, and nonprofit staff |

**Catalyst** is a one-time, optional supporter license sold in three tiers (Insider $25 / Supporter $50 / VIP $100). It grants **NO additional app features** — only earlier access to "insider" beta builds and, for Supporter/VIP, an exclusive Discord channel with the developers. When a closed beta ships for a large feature, rollout order is VIP → Supporter → Insider → everyone else.

### 16.2 Obsidian Sync (paid add-on)

End-to-end encrypted, multi-device vault synchronization. Sync is **independent of and separable from the local files**: the vault is fully usable without it, and Sync layers on top of the existing local Markdown folder rather than replacing it.

**Required behaviors and features:**

- **End-to-end encryption.** Synced data is encrypted with **AES-256** on the client before transmission. The user may set an optional separate encryption password; when set, the provider cannot decrypt the data.
- **Version history & recovery.** Sync keeps a version history that lets the user review content changes between revisions and restore them. It also supports **deleted-file recovery**, **snapshot** viewing/restoration, and a **sync activity log**. History retention depends on plan tier (see table).
- **Offline & automatic merge.** Sync works offline and automatically merges changes when a device reconnects.
- **Selective sync.** The user can control what syncs:
  - **Excluded folders** — named folders that never sync.
  - **Per-type toggles** for optionally syncing (REQUIRED file-type lists, verified):
    - Images — `bmp, png, jpg, jpeg, gif, svg, webp`
    - Audio — `mp3, wav, m4a, 3gp, flac, ogg, oga, opus`
    - Video — `mp4, webm, ogv, mov, mkv`
    - PDFs
  - **Vault configuration sync** toggles (each independently on/off): editor/file/link preferences, appearance settings & themes, plugin status (installed/enabled state), and custom hotkeys.
- **Conflict handling.** When two devices edit the same note concurrently in incompatible ways, Sync preserves both versions so no data is lost; conflicting revisions are recoverable through version history.
- **Cross-platform.** Works across Windows, macOS, Linux, iOS, Android, and server/headless environments.

**Plan tiers (verified July 2026):**

| Feature | Standard | Plus |
|---|---|---|
| Synced vaults | 1 | 10 |
| Storage | 1 GB | 10 GB (upgradable to 100 GB) |
| Max file size | 5 MB | 200 MB |
| Version history retention | 1 month | 12 months |
| Price (annual) | $4/user/mo | $8/user/mo |
| Price (monthly) | $5/user/mo | $10/user/mo |

### 16.3 Obsidian Publish (paid add-on)

Publishes selected notes from a vault to a hosted website. The user chooses exactly which notes to publish; unpublished notes remain private. Priced **per site** (not per user).

**Required behaviors and features:**

- **Selective publishing** — the author explicitly selects which notes (and updates) go live; publishing works from desktop or mobile apps.
- **Site navigation** — configurable navigation / file tree.
- **Backlinks** — each published page automatically lists pages that reference it.
- **Graph view** — interactive graph of connections between published pages.
- **Full-text search** across the published site.
- **Hover previews** — popover preview of a linked page on hover.
- **Stacked pages** — links open in horizontal panes that can be browsed as a stack.
- **Page properties/metadata** — page-level metadata is customizable (usable for SEO).
- **Themes & customization** — customizable themes with **custom CSS and JavaScript**; custom logo and site name.
- **Custom domain** support.
- **Password protection** to restrict site access.
- **SEO** — sites are automatically optimized for search engines; the marketing page cites a 100% Lighthouse accessibility score.
- **Analytics** — optional Google Analytics, or privacy-focused alternatives (Plausible, Fathom).
- **Mobile-friendly** responsive output.
- Hosting storage **up to 4 GB** per site; **priority email support**; **7-day refund guarantee**.

**Price (verified July 2026):** $8/site/mo billed annually, or $10/site/mo billed monthly.

### 16.4 Obsidian Web Clipper (free browser extension)

A **free, open-source** browser extension (code auditable on GitHub) that saves web pages or selections into a vault as **Markdown**.

**Browser support (verified):**

| Channel | Browsers |
|---|---|
| Chromium | Chrome, Brave, Arc, Orion, and other Chromium-based browsers |
| Firefox | Firefox and Firefox Mobile |
| Safari | macOS, iOS, iPadOS |
| Edge | Microsoft Edge |

**Features:**

- Clip a **full web page**, a **selection**, or highlighted passages/page elements.
- **Reader mode** — a clean, distraction-free view.
- Save output as Markdown directly into a chosen vault/folder; content saves locally to the vault.
- **Templates** — per-website templates that populate note content and YAML **properties** (frontmatter) from page data using:
  - **Variables** — pre-populated page data.
  - **Filters** — transform the output of template variables.
  - **Template logic** — conditionals, loops, and set-variable operations.
- **Interpreter** — optional natural-language prompts to capture and modify data on a page (user-configured; may call an external model).
- **Privacy** — no data collection, no usage metrics; open source and auditable.

### 16.5 Platforms

Obsidian ships on **desktop** (Windows, macOS, Linux) and **mobile** (iOS, iPadOS, Android). Feature parity is broad, but runtime environments differ in a way that directly affects **plugin availability** — a critical rebuild constraint:

- **Desktop** exposes OS-level and filesystem/native capabilities to plugins (local file access, shell/child processes, network without browser CORS limits, native modules). A plugin may declare itself desktop-only.
- **Mobile** runs in a **sandboxed, browser-style environment**. Plugins that depend on OS/native APIs do not function there. A plugin manifest may set **`isDesktopOnly: true`**, which hides it on mobile. Mobile has a reduced UI (e.g., tab/pane management and some editor affordances) but retains core editing, linking, graph, Canvas, and support for compatible community plugins.

**Config/data file locations (REQUIRED INTERFACE FACTS):**

- **Per-vault** settings live in a hidden **`.obsidian`** folder inside the vault. It contains JSON config files and subfolders, including:
  - `app.json` — editor/file/link and general settings
  - `appearance.json` — theme/appearance settings
  - `core-plugins.json` — enabled core plugins
  - `community-plugins.json` — enabled community plugins
  - `hotkeys.json` — custom hotkey overrides
  - `graph.json` — graph view settings
  - `workspace.json` / `workspace-mobile.json` — open panes/layout
  - `plugins/` — installed community plugins (each with `manifest.json`, `main.js`, optional `styles.css`, `data.json`)
  - `themes/` — installed themes (each with `manifest.json`, `theme.css`)
  - `snippets/` — user CSS snippets
  The config folder name is user-configurable in settings (default `.obsidian`).
- **App-level** data (the registry of known vaults, `obsidian.json`) lives outside any vault, per OS:
  - Windows: `%APPDATA%\obsidian` (i.e. `C:\Users\<user>\AppData\Roaming\obsidian`)
  - macOS: `~/Library/Application Support/obsidian`
  - Linux: `~/.config/obsidian`
  - Mobile stores app data within the app's sandboxed container; the vault location is chosen through the OS file provider (iOS Files / Android storage).

### 16.6 Ecosystem & Community

- **Community plugins & themes** — Obsidian hosts an in-app directory of community-built plugins and themes, installable directly from Settings. Plugins are distributed as `manifest.json` + `main.js` (+ optional `styles.css`) and are reviewed before listing. Directory sizes are on the order of **~2,000+ plugins** and **hundreds of themes**, with cumulative plugin downloads reported in the **hundreds of millions**. *(Counts are approximate and version-sensitive — verify current numbers.)*
- **Official channels** — a community forum at `forum.obsidian.md`, an official Discord server, user help at `help.obsidian.md` (redirects to `obsidian.md/help`), and developer/API docs at `docs.obsidian.md`.
- **Company background** — Obsidian is developed by a small, independent team. Founders **Shida Li** (@licat, CTO) and **Erica Xu** (@silver, COO) started Obsidian in 2020; they previously made the outliner **Dynalist**. **Steph Ango** (@kepano) is CEO. The company is **100% user-supported and takes no outside investment** ("supported by our users, not investors").
- **Stated values (verified wording from `obsidian.md/about`):**
  - **Yours** — everyone should have the tools to think clearly and organize ideas effectively.
  - **Durable** — your data should be future-proof and easily accessible, using simple, open file formats.
  - **Private** — your thoughts and ideas belong to you and deserve complete privacy.
  - **Malleable** — tools should adapt to your way of thinking through customization.
  - **Independent** — 100% supported by users, not investors.

### 16.7 Brief differentiation vs. peers

Obsidian's defining stance is **local-first plain files**: notes are Markdown `.md` files in an ordinary folder on the user's disk, editable by any tool and never requiring a server or account. This contrasts with **Notion** and **Roam Research**, which are cloud-hosted, account-required, block-database products whose content lives in a proprietary online store. **Logseq** and **Anytype** are closer in local-first spirit (Logseq works over local Markdown/org files as an outliner; Anytype is a local-first, encrypted, object/block model), but Obsidian differs from Logseq by being a document/WYSIWYM Markdown editor rather than an outliner-first tool, and from Anytype/Notion by using human-readable flat Markdown files instead of a structured block database. The trade-off Obsidian chooses is durability and ownership (open, portable files) over built-in real-time cloud collaboration, which it offers only through the optional paid Sync/Publish services.


## Appendix A — Consolidated Interface & Format Facts (the "hard interfaces" checklist)

These are the Obsidian‑defined, externally‑observable formats and syntaxes a faithful clone **MUST** match to read/write real Obsidian vaults and behave recognizably like Obsidian. This is an index; each item is fully specified in the referenced section. (Matching an external format is not a tech‑stack choice — see §0.2/§0.3.)

| # | Interface / format fact | Specified in | One‑line summary |
|---|---|---|---|
| 1 | **Vault = a plain folder** of files on the local filesystem | §2 | The vault folder is the source of truth; the app is a lens over it. |
| 2 | **Notes = UTF‑8 `.md` files** | §2, §3 | Plain‑text Markdown, editable in any editor. |
| 3 | **Accepted attachment/file types** | §2 | Markdown, images, audio, video, PDF, plus `.canvas` and `.base`. |
| 4 | **`.obsidian/` config folder** and its files | §2, §14, §15 | Per‑vault settings: `app.json`, `appearance.json`, `core-plugins.json`, `community-plugins.json`, `hotkeys.json`, `graph.json`, `workspace.json`, `types.json`; plus `themes/`, `snippets/`, `plugins/<id>/`. (Config‑folder name is user‑overridable.) |
| 5 | **Obsidian Flavored Markdown** | §3 | CommonMark + GFM + extensions: `==highlight==`, callouts `> [!type]`, `%%comments%%`, `$…$`/`$$…$$` math, ```` ```mermaid ````, `^block-id`, footnotes, `- [ ]` tasks. |
| 6 | **Internal links** | §4 | Wikilinks `[[Note]]`, alias `[[Note\|Alias]]`, heading `[[Note#H]]`, block `[[Note#^id]]`; Markdown links `[t](path)`. |
| 7 | **Embeds / transclusion** | §4 | `![[Note]]`, `![[Note#H]]`, `![[Note#^id]]`, `![[image.png\|size]]`, `![[file.pdf#page=n]]`. |
| 8 | **Tags** | §5 | Inline `#tag`, nested `#a/b`; and the frontmatter `tags:` property. |
| 9 | **Properties (YAML frontmatter)** + type system | §5 | Leading `---` block; types: Text, List, Number, Checkbox, Date, Date & time; reserved keys `tags`, `aliases`, `cssclasses`. |
| 10 | **Search operator grammar** | §8 | `path:`, `file:`, `content:`, `match-case:`/`ignore-case:`, `tag:`, `line:()`, `block:()`, `section:()`, `task:`/`task-todo:`/`task-done:`, `property:`, `/regex/`, quoted phrases, `-`/`OR`/`()`. |
| 11 | **`.canvas` (JSON Canvas 1.0) schema** | §10 | `{nodes[], edges[]}`; node types `text`/`file`/`link`/`group`; edge sides + `fromEnd`/`toEnd`; `canvasColor` = hex or `"1"`–`"6"`. |
| 12 | **`.base` (Bases) YAML** | §13 | Views (table/cards), filters, formulas over note properties; also embeddable as a code block. (Newer, evolving — see Appendix B.) |
| 13 | **Plugin on‑disk layout + `manifest.json`** | §14 | `.obsidian/plugins/<id>/{manifest.json, main.js, styles.css?, data.json?}`; manifest fields `id, name, version, minAppVersion, description, author, isDesktopOnly` (+ `authorUrl?`, `fundingUrl?`). |
| 14 | **Plugin API capability surface** | §14 | Vault, Workspace, MetadataCache, commands, UI surfaces, editor extensions (CM6‑equivalent), Markdown post‑processors, `requestUrl`, `loadData/saveData`. |
| 15 | **Theme package + CSS‑variable contract** | §15 | Theme = `theme.css` + `manifest.json`; styling via documented CSS custom properties; `.theme-light`/`.theme-dark` scoping; user `snippets/`; `cssclasses` per‑note. |
| 16 | **Template variables** | §12 | `{{title}}`, `{{date}}`, `{{time}}`, with format overrides `{{date:FORMAT}}`. |

---

## Appendix B — Confidence & Open‑Questions Log (what to double‑check)

**Per‑section confidence** (post‑verification): all sections **High** except **§9 Graph View — Medium**. In addition, §6, §7, and §11 were drafted at Medium confidence and raised to High after the verify pass; treat their finer UI details as fidelity‑sensitive.

**Cross‑cutting caveats — re‑confirm these against live official sources before relying on them:**

1. **Volatile figures (time‑sensitive, mid‑2026 snapshot).** Subscription prices (Sync, Publish), the community‑directory counts (~5,610 plugins / ~619 themes), and cumulative plugin downloads (100M+) drift over time and differ slightly between trackers. Re‑verify at `obsidian.md/pricing` and the community directory. Prices and Catalyst tiers in §16 are as documented at compile time.
2. **Some `.obsidian` internals are community‑observed, not officially enumerated.** The internal type‑strings in `types.json`; the global cross‑vault list filename (`obsidian.json`) and its per‑entry keys (`path`/`ts`/`open`); the pasted‑image filename template; and the presence of files like `core-plugins-migration.json` / `workspace-mobile.json` are inferred from real vaults, not from official format docs. They are tagged `UNVERIFIED` inline in §2. The clone should treat only the officially‑documented files as a stable contract.
3. **Bases (§13) is a newer, still‑evolving core feature.** The `.base` YAML syntax and the available functions may change between versions. Re‑verify against the current `obsidian.md/help/bases` before implementing.
4. **`requestUrl` details (§14).** The exact `RequestUrlParam`/`RequestUrlResponse` field set and the default of the `throw` option were only partially confirmable from the live docs; re‑check `docs.obsidian.md`.
5. **Privacy must be stated per‑service (from adversarial verification).** Local notes never leave the device by default; **Sync** content is end‑to‑end encrypted (vendor cannot read it); **Publish** is intentionally a **public** website. Do **not** over‑generalize "all online services are E2E / inaccessible to the company."
6. **Company size.** A small team (reported ~7 people), not literally two; Erica Xu and Shida Li are co‑founders (Dynalist lineage). Obsidian's core app is **proprietary/closed‑source**, while its developer docs, API typings, and the JSON Canvas format are open.
7. **Docs host redirect.** `help.obsidian.md` now redirects to `obsidian.md/help`; both refer to the same official user help. Developer docs live at `docs.obsidian.md`.

**Open questions worth resolving for a production‑grade clone** (surfaced by Pass 1 and not fully closed here):
- Exact current Sync/Publish pricing tiers and what each tier includes, and the precise present‑day platform build matrix (Windows/macOS/Linux packaging variants; iOS/iPadOS/Android).
- The precise security model of Sync/Publish beyond "Sync is E2E‑encrypted" (key handling, version‑history retention).
- Any feature‑parity gaps between desktop and mobile beyond the plugin‑runtime sandbox difference.
- Current exact ecosystem counts and the newest core features shipped after this compile date.

---

## Appendix C — Sources

Primary/official sources dominate; a few secondary/community references were used only for cross‑checking (and are flagged as such where they informed `UNVERIFIED` items).

**Official — product, help & philosophy**
- `https://obsidian.md` · `https://obsidian.md/about` · `https://obsidian.md/pricing` · `https://obsidian.md/sync` · `https://obsidian.md/publish`
- `https://obsidian.md/help` (user help; `help.obsidian.md` redirects here) — Files and folders, Editing and formatting (Basic/Advanced syntax, Callouts, Math, Tags, Properties), Linking notes and files (Internal links, Embed files, Aliases), User interface (Workspace, Tabs, Sidebar), Plugins (Search, Quick switcher, Command palette, Graph view, Canvas, Backlinks, Outgoing links, Note composer, Unique note creator, File recovery, Web viewer, Bookmarks, Format converter, Slides, Workspaces, Daily notes, Templates, Audio recorder), Bases (+ syntax, functions), Web Clipper, Community plugins, Plugin security, Themes, CSS snippets, Catalyst
- `https://stephango.com/file-over-app` (the "file over app" philosophy, by Obsidian's CEO)
- `https://obsidian.md/changelog/` (version history)

**Official — developer docs & registry**
- `https://docs.obsidian.md` — Home, Manifest reference, Build a plugin, Editor/Editor extensions, TypeScript API (Plugin, WorkspaceLeaf, requestUrl), Submit your plugin, Defer views guide, CSS variables reference, Build a theme
- `https://github.com/obsidianmd/obsidian-releases` (public releases + community plugin/theme registry) · `https://github.com/obsidianmd/obsidian-api` · `https://github.com/obsidianmd/obsidian-help`

**Official — open file format**
- `https://jsoncanvas.org` and `https://jsoncanvas.org/spec/1.0/` (JSON Canvas; MIT‑licensed) · `https://github.com/obsidianmd/jsoncanvas`

**Secondary / community (cross‑check and context only)**
- `https://en.wikipedia.org/wiki/Obsidian_(software)` (dates, founding) · `https://nesslabs.com/obsidian-featured-tool` (founder interview) · `https://deepwiki.com/obsidianmd/obsidian-help` (structural cross‑reference) · community example vaults (e.g. `kepano-obsidian`) used only to observe `.obsidian` internals now flagged `UNVERIFIED`.

---

*End of specification. This document describes Obsidian's behavior and formats as of 2026‑07‑12. It intentionally prescribes no implementation technology; all engineering choices belong to the building agent.*