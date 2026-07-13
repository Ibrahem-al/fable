# Docs Content Inventory — Fable User Documentation Site

**Purpose:** proposed table of contents for Fable's user-facing documentation website, modeled on how `docs.obsidian.md` / `help.obsidian.md` organizes help (Getting started → Editing & formatting → Linking → Organizing → Navigation → Views → Plugins → Customization → Services). Each page maps to `OBSIDIAN_SPECIFICATION.md` sections.

**Priority key (which docs to write first):** **P0** = launch-critical, documents a shipped v1 feature · **P1** = write soon after launch / documents a P1 feature · **P2** = write when the feature ships or for completeness (often an out-of-v1-scope service).

**Scope honesty (must be reflected in copy):** per `ORCHESTRATION.md`, v1 ships local-vault features; **Sync, Publish, community-plugin marketplace, and mobile are out of v1 scope.** Those pages should either be omitted at launch or clearly labeled "not available in Fable v1 / on the roadmap." Do not imply parity that doesn't exist.

**Top-level nav (10 groups, 24 pages):** Getting Started · Writing & Formatting · Linking & Organizing · Finding & Navigating · Views & Visualization · Capture Workflows · Customization · Plugins & Extensibility · Services & Platforms · Reference.

---

## Group 1 — Getting Started

| # | Page title | What it covers | Source spec §§ | Priority |
|---|---|---|---|---|
| 1 | **Introduction to Fable** | What Fable is (local-first plain-Markdown knowledge base), the "your files, your folder" philosophy, non-goals, who it's for, how it compares to Notion/Roam/Logseq | §1.1–1.5, §16.1, §16.7 | **P0** |
| 2 | **Create or open a vault** | What a vault is (a plain folder), creating/opening/switching vaults, the vault switcher, new-vault default files, the `.obsidian` config folder concept | §2.1, §2.7, §2.11, §2.4 (intro) | **P0** |
| 3 | **Tour of the interface** | Window anatomy: ribbon, sidebars, tabs, status bar, editor pane; opening core views; the reduced mobile layout | §7.1, §7.10, §7.14 | **P0** |

## Group 2 — Writing & Formatting

| # | Page title | What it covers | Source spec §§ | Priority |
|---|---|---|---|---|
| 4 | **Files, folders & attachments** | Recognized file types, creating/renaming/moving/deleting notes & folders, the File explorer, attachment location settings, trash/deleted-files handling | §2.2, §2.3, §2.8, §2.9, §11.2 (File explorer) | **P0** |
| 5 | **Editing & reading modes** | Live Preview vs Source vs Reading view; toggling modes; global defaults (Settings → Editor); editor affordances (auto-pair, lists, folding, paste, spellcheck) | §6.1–6.6 | **P0** |
| 6 | **Basic formatting syntax** | Obsidian Flavored Markdown core: headings, emphasis, highlight, blockquotes, lists, tasks, tables, code, horizontal rules, escaping | §3.1–3.11, §3.16, §3.20 | **P0** |
| 7 | **Advanced syntax** | Callouts, math (LaTeX/MathJax), Mermaid diagrams, footnotes, comments, block identifiers, raw HTML, emoji | §3.5, §3.12–3.15, §3.17, §3.18, §3.15 | **P1** |

## Group 3 — Linking & Organizing

| # | Page title | What it covers | Source spec §§ | Priority |
|---|---|---|---|---|
| 8 | **Internal links & embeds** | Wikilinks vs Markdown links, aliases, heading/block links, embeds/transclusion, link resolution, automatic link updating on rename | §4.1–4.7 | **P0** |
| 9 | **Backlinks & outgoing links** | Linked vs unlinked mentions, converting mentions to links, the Backlinks & Outgoing links panes, how link data derives from the metadata cache | §4.8–4.10, §11.3 | **P0** |
| 10 | **Tags** | Inline `#tag`, nested tags, the `tags:` frontmatter property, the Tags view, tag search | §5.1, §11.3 (Tags view) | **P0** |
| 11 | **Properties (frontmatter)** | YAML frontmatter, property types, reserved keys (`tags`/`aliases`/`cssclasses`), the Properties editor/view, `types.json`, Properties-in-document display modes | §5.2, §2.6, §11.3 (Properties view) | **P0** |

## Group 4 — Finding & Navigating

| # | Page title | What it covers | Source spec §§ | Priority |
|---|---|---|---|---|
| 12 | **Search** | Full-text search, boolean/nesting/quotes/regex, the typed operator grammar (`file:`/`path:`/`content:`/`tag:`/`line:`/`block:`/`section:`/`task*:`), property comparison, embedded query blocks, find & replace | §8.3–8.6, §11.2 (Search) | **P0** |
| 13 | **Quick switcher, command palette & bookmarks** | Fuzzy jump to notes, running commands, pinning, hotkey hints; saving & organizing bookmarks (files/folders/searches/headings/blocks) into groups | §8.1, §8.2, §11.2, §11.6 (Bookmarks) | **P0** |
| 14 | **Panes, tabs, sidebars & workspaces** | The leaf/pane/split model, tabs (open/close/reopen), opening links into panes (modifier matrix), pinning/stacking, linked panes, pop-out windows, saved workspaces | §7.2–7.9, §7.12 | **P1** |

## Group 5 — Views & Visualization

| # | Page title | What it covers | Source spec §§ | Priority |
|---|---|---|---|---|
| 15 | **Graph view** | Global & local graph, nodes/edges, the Filters/Groups/Display/Forces panels, depth slider, performance on large vaults | §9 | **P1** |
| 16 | **Canvas** | Infinite canvas, card kinds (text/file/link/group), edges, colors, the `.canvas` JSON Canvas format | §10 | **P1** |
| 17 | **Bases (database views)** | Table/cards/list views over note properties, filters, formulas & functions, the `.base` file format (label as newer/evolving) | §13 | **P2** |

## Group 6 — Capture Workflows

| # | Page title | What it covers | Source spec §§ | Priority |
|---|---|---|---|---|
| 18 | **Daily notes, templates & capture** | Date/time format tokens; Templates (variables + `{{date:FMT}}` override); Daily notes (create/open, subfolder formats, templates); Unique note creator (Zettelkasten ids); Audio recorder; composed capture flows | §12.1–12.6, §11.4 | **P1** |

## Group 7 — Customization

| # | Page title | What it covers | Source spec §§ | Priority |
|---|---|---|---|---|
| 19 | **Appearance, themes & CSS** | Base color scheme (light/dark/adapt), accent color, fonts, readable line length; installing/managing themes; CSS snippets (folder + toggle + reload); the `cssclasses` per-note property; the CSS-variable design-token model | §15.1–15.7 | **P1** |
| 20 | **Hotkeys** | Viewing/remapping keyboard shortcuts, the modifier model, per-platform defaults, `hotkeys.json` | §6, §7.13, §8 (hotkey notes), Settings → Hotkeys | **P1** |

## Group 8 — Plugins & Extensibility

| # | Page title | What it covers | Source spec §§ | Priority |
|---|---|---|---|---|
| 21 | **Core plugins** | What core plugins are, enabling/disabling at Settings → Core plugins, the full roster & what each does, per-plugin options | §11.1–11.7 | **P1** |
| 22 | **Community plugins & security** | Installing from the directory, Restricted Mode / trust warning, manual updates, plugin security posture, BRAT beta channel (mark marketplace out-of-v1 if not shipped) | §14.4, §14.5 | **P2** |
| 23 | **Developer reference: build plugins & themes** | Plugin on-disk layout, `manifest.json` schema, lifecycle (onload/onunload/register pattern), the API capability surface (Vault/Workspace/MetadataCache/commands/UI/editor extensions/post-processors/`requestUrl`), theme package format & CSS-variable contract | §14.1–14.5, §15.2–15.6 | **P2** |

## Group 9 — Services & Platforms

| # | Page title | What it covers | Source spec §§ | Priority |
|---|---|---|---|---|
| 24 | **Sync, Publish, Web Clipper, mobile & pricing** | Honest overview of the paid/optional add-ons and platform reach: Sync (E2E, selective sync, tiers), Publish (per-site hosted site), Web Clipper, mobile capabilities & limits, pricing/licensing, config/data file locations. **Label clearly what is NOT in Fable v1.** | §16.1–16.6, §7.14, §14.5 | **P2** |

---

## Reference / cross-cutting (candidate appendices, not standalone nav pages)

These map to the spec's hard-interface appendices and can live as reference appendices or be woven into the pages above:

| Reference | Covers | Source | Priority |
|---|---|---|---|
| **Keyboard shortcut cheat sheet** | Consolidated default hotkeys across features | §6, §7, §8 | P1 |
| **File format reference** | `.md`, `.canvas`, `.base`, `.obsidian/` config files, `manifest.json` — the compatibility contract | Appendix A, §2.4, §10.6, §13.2, §14.1 | P1 |
| **Obsidian URI (`obsidian://`)** | Deep-link scheme — spec only documents `obsidian://open?vault=&file=`; expand only if Fable implements more (mark UNVERIFIED) | §3.19, §4 | P2 |

---

## Rollout recommendation

- **Launch set (write first, P0 — 13 pages):** #1–6, #8–13. This documents everything a user can actually do in a v1 local vault (create/open vaults, files, editing, basic syntax, links, backlinks, tags, properties, search, navigation).
- **Fast-follow (P1 — 8 pages):** #7, #14–16, #18–21 + the two P1 reference sheets. Documents P1 features (advanced syntax, workspaces, graph, canvas, capture, customization, core plugins) as they land.
- **Completeness / roadmap (P2 — 4 pages):** #17, #22–24 + URI reference. Bases, community-plugin marketplace, developer reference, and the services/platforms overview — several describe out-of-v1-scope surfaces and MUST be honest about availability.

**Total: 24 primary pages + 3 reference appendices** (within the 15–25 target). Structure mirrors Obsidian's help IA so users migrating from Obsidian find content where they expect it.
