# QA-COMPAT — Compatibility Bug Report

**Agent:** QA-COMPAT · **Date:** 2026-07-12
**Fixtures:** `.build/qa/torture-vault/` (30 notes + canvas ×2 + `.base` + attachments + full `.obsidian/`, incl. BOM note, CRLF note, unicode/emoji deep paths, legacy-array `core-plugins.json`, unknown keys in every config file).
**Harness:** `app/src/qa-compat/__tests__/torture-vault.test.ts` (+ `_dump.ts` loader) — 50 tests, loads the on-disk torture vault through the same `MemoryVaultAdapter → VaultImpl → MetadataCacheImpl` path the app and existing conformance tests use. Every QC-N below is locked by an `it.fails(...)` test that will flip red the moment the bug is fixed (convert it to plain `it` then). Expected counts were hand-derived from the fixtures before running the code.
**Browser pass:** dev server (`npx vite --port 5199`) + Playwright MCP against the **demo-vault mechanism** (a scripted FSA directory-pick is not automatable; the demo vault boots the identical vault/cache/render stack). Reading/LP spot-checks ran there; zero console errors. Note: the Playwright browser was shared with another concurrent agent session — evidence was captured via single atomic `evaluate` calls plus screenshots taken immediately after.
**Not re-filed:** everything in `.build/reports/w6-integration.md` §5 (stale leaf on delete, graph content-filter degradation, Reading match-scroll, FSA reload permission, `onEditorMenu`).

Do not fix by editing the harness or fixtures; they encode Obsidian's contract.

---

## QC-1 — Links, tags, and embeds on ATX heading lines are never indexed

- **Severity:** P1 (wrong index → missing backlinks, graph edges, tag hits)
- **Repro:** `torture-vault/Heading Constructs.md` — `# See also [[Basics]]` and `## Tagged heading #headingtag`. Load vault, inspect cache.
- **Expected (digest-core §2.1 heading row, §3.8, §6):** a heading is `<h1>–<h6>` *content-wise*; the metadata cache tracks links/tags wherever they appear in the body. Real Obsidian shows `[[Basics]]`-in-a-heading under Basics' backlinks and counts `#headingtag`.
- **Actual:** `resolvedLinks['Heading Constructs.md']` = `{"Lists and Tasks.md":1}` only; `#headingtag` absent from the tag index. The same link/tag written in a body paragraph of the same note indexes fine (isolating test included).
- **Root cause (for the fixer):** `core/metadata/ofm-scan.ts` — the ATX-heading branch (~line 304) pushes the heading then `continue`s **before** the wikilink/mdlink/tag extraction runs on that line.
- **Evidence:** `torture-vault.test.ts` → `QC-1a`, `QC-1b` (it.fails) + `QC-1 evidence` (green).

## QC-2 — Indented (4-space) code blocks are not masked; their links/tags leak into the index

- **Severity:** P1 (wrong index; digest: "links inside code blocks do NOT appear")
- **Repro:** `torture-vault/Code and Comments.md` line `    indented code block [[AlsoNotALink]] #notag`.
- **Expected (digest-core §2.1 "Indented code block: 4-space / 1-tab indent — CommonMark-valid", §3.8):** content inside any code block is not parsed for links/tags. Fenced/inline/`%%` masking is correct (green tests).
- **Actual:** `unresolvedLinks['Code and Comments.md']` = `{"AlsoNotALink":1}` (ghost node appears in graph) and `#notag` enters the vault tag list.
- **Root cause:** `ofm-scan.ts` handles ``` fences but has no 4-space/tab indented-code state; `maskLine` only masks inline spans.
- **Evidence:** `QC-2a`, `QC-2b` (it.fails).

## QC-3 — Reading-view checkbox click writes to the WRONG file line on any note with frontmatter

- **Severity:** **P0** (data corruption / silent no-op with UI desync — an ordinary click)
- **Repro (browser, demo vault):** open `Guide/Tasks and Lists.md` (6-line frontmatter) → Reading view → click "An open task". The rendered checkbox carries `data-line="5"`, but the task lives at **full-file line 11**.
- **Expected (digest-ui §2.4):** "clicking a rendered checkbox toggles `- [ ]` ↔ `- [x]` … writing back to Markdown" — on the clicked task's line.
- **Actual:**
  - The renderer feeds markdown-it `stripFrontmatter(text)` (`editor/reading/renderer.ts` line 56), so every task's `data-line` is **body-relative**; `toggleTaskLine` (line 295) indexes `data.split('\n')[line]` on the **full file**. Every note with frontmatter is off by (frontmatter lines + trailing newline handling).
  - When the shifted line is not a task (typical): regex no-match → silent no-op, **but the DOM checkbox stays flipped** — verified in-browser: `beforeChecked:false → afterClick:true → afterWait:true` while the source still holds `- [ ]` (screenshot `qc-3-reading-checkbox-desync.png`: "An open task" shown checked; file unchanged). State silently reverts on reopen.
  - When the shifted line IS another task (e.g. `torture-vault/Lists and Tasks.md`, 3-line frontmatter, 7 contiguous tasks): clicking `- [/] in progress` (body 18) rewrites full line 18 = `- [ ] open task` → **a different task is marked done in the user's file**.
- **Root cause:** line-space mismatch between the stripped render input and the full-file write-back. (Live Preview checkboxes are position-based and correct.)
- **Evidence:** `QC-3` (it.fails) + `QC-3 evidence` (green, shows the mutated line is `tags:`); browser JSON trace in this report; `.build/qa/qc-3-reading-checkbox-desync.png`.

## QC-4 — Legacy `core-plugins.json` (array shape): plugins omitted from the array remain ENABLED

- **Severity:** P1 (wrong read of a REQUIRED external contract)
- **Repro:** `torture-vault/.obsidian/core-plugins.json` is the legacy array and deliberately omits `graph` and `tag-pane`. Load settings.
- **Expected (digest-ecosystem §1.1):** "Legacy: JSON array of enabled internal ids **only**" — the array is the complete enabled set; an omitted id is disabled.
- **Actual:** `settings-store.ts` line 149 merges the array over `DEFAULT_CORE_PLUGINS` (`{...DEFAULT_CORE_PLUGINS, ...readCorePluginsShape(rawCore)}`), so `graph`/`tag-pane` read enabled. A real vault where the user disabled a default-on plugin gets it force-re-enabled, and the next settings write persists that wrong state in the object shape. (Merging defaults is correct for the *object* shape; wrong for the array shape.)
- **Evidence:** `QC-4` (it.fails) + `QC-4 evidence` (green). Writing the object shape on save is confirmed correct (green).

## QC-5 — UTF-8 BOM defeats frontmatter parsing (properties, tags, aliases lost; YAML renders as body)

- **Severity:** P1 (wrong parse; BOM files are common from Windows tooling)
- **Repro:** `torture-vault/BOM Note.md` = `EF BB BF` + `---\ntitle: BOM Note\ntags: [bommed]\naliases: [BOM Alias]…`.
- **Expected (digest-core §1.1 "UTF-8 plain-text", §4.1):** the frontmatter block "MUST be the very first content in the file" — a BOM is an encoding artifact, not content; Obsidian reads such files' properties.
- **Actual:** `extractFrontmatter` and `stripFrontmatter` both use `text.startsWith('---')` → BOM fails the check → note has **no properties**, `#bommed`/`BOM Alias` never index (`getFilesWithTag('#bommed')` = `[]`), and in Reading view the raw `---` YAML renders as a thematic break + visible text. Body constructs still parse (heading/link/tag green), so the failure is isolated to the leading-BOM check.
- **Evidence:** `QC-5` (it.fails) + `QC-5 evidence` (green).

## QC-6 — `[[#Heading]]` self-links emit phantom tags

- **Severity:** P1 (index pollution: fake tags appear in tag pane / search / graph)
- **Repro:** `torture-vault/Links.md` contains `[[#Linking]]` and no `#Linking` tag anywhere.
- **Expected (digest-core §5.1):** a tag requires `#` at line start or after whitespace (Obsidian also accepts opening punctuation), but text *inside a wikilink* is a link, never a tag. Real Obsidian indexes `[[#H]]` as a self-link only.
- **Actual:** the tag index gains `#Linking:1`. The TAG regex prefix class `[\s([{"'>]` matches the second `[` of `[[`, and tag extraction runs over the same masked line **without excluding the wikilink spans** already captured. (The link itself also correctly resolves as a self-link — both entries coexist.)
- **Root cause:** `ofm-scan.ts` tag pass (~line 388) does not skip ranges consumed by WIKILINK/MDLINK matches.
- **Evidence:** `QC-6` (it.fails); green Links.md resolution test pins the correct self-link behavior.

## QC-7 — `appearance.json`: changing one setting dumps Fable's whole internal object (empty-string fonts, Fable-only keys)

- **Severity:** P2 (write churn / cosmetic divergence; unknown keys ARE preserved)
- **Repro:** load torture vault settings, `updateAppearance({accentColor:'#112233'})`, read `appearance.json`.
- **Expected (digest-ecosystem §4.3, core §1.5 write-conservative):** Obsidian writes only meaningful appearance keys; observed files hold `theme`, `accentColor`, `cssTheme`, `enabledCssSnippets`, fonts *when set*.
- **Actual:** the file gains `interfaceFontFamily:""`, `textFontFamily:""`, `monospaceFontFamily:""`, `showInlineTitle`, `showViewHeader`, `baseColorScheme`-mapped `theme` (correct) — i.e. `mergeSave('appearance', {...this.appearance})` serializes the entire internal state on every change (`settings-store.ts` line 183). Unknown foreign keys survive (green), so this is churn, not loss.
- **Evidence:** `QC-7` (it.fails) + `QC-7 evidence` (green).

## QC-8 — A `.canvas` not in Fable's exact JSON style is wholesale-reformatted by the first edit

- **Severity:** P2 (formatting churn; violates "only the intended bytes changed") — *indent style of real Obsidian canvases is UNVERIFIED in the digests; flagged accordingly*
- **Repro:** `torture-vault/BoardTabs.canvas` (tab-indented, a shape seen in the wild). Parse → move node → `serializeCanvas`.
- **Expected (digest-ui §7.6):** unknown/extra fields preserved (they are — green: `Board.canvas` round-trips byte-identically and a node move changes exactly the 2 x/y lines, presets + hex colors + unknown keys at node/edge/top level intact). A byte-conservative writer would also preserve untouched lines.
- **Actual:** `serializeCanvas` always re-emits `JSON.stringify(data, null, 2)`, so every line of a tab-indented (or minified) canvas churns on the first node move; `parse→serialize` alone is already non-identical.
- **Evidence:** `QC-8` (it.fails) + `QC-8 evidence` (green).

## QC-9 — CRLF notes: one editor save rewrites every line ending to LF

- **Severity:** P2 (whole-file churn for diff/sync tools; no content loss) — *whether real Obsidian preserves CRLF is UNVERIFIED; filed as a byte-fidelity observation*
- **Repro:** `torture-vault/CRLF Note.md` (all-CRLF). The editor saves `view.state.doc.toString()` (`editor/markdown-view.tsx` line 156); CodeMirror 6 normalizes separators on load.
- **Expected:** untouched lines keep their bytes; a one-character edit should not rewrite the whole file.
- **Actual:** `EditorState.create({doc: crlf}).doc.toString()` drops every `\r` — the first debounced save after any keystroke converts the entire file. Parsing/indexing of CRLF files is correct (green: frontmatter, tags, links, headings), and rename link-rewrite uses string splicing so it preserves CRLF (green).
- **Evidence:** `QC-9` (it.fails).

---

## Verified-conforming highlights (green locks, 39 tests)

Ingest of all 30 notes incl. BOM/CRLF/unicode-emoji deep paths without a crash · `#Heading-no-space`/`#1984`/`#y1984`/emoji/unicode/nested tag rules · tag-property union + text-property hashtags inert · case-insensitive link resolution (4 casings → 1 file) · alias resolution + backlinks (`[[Woofer]]`) · table-escaped-pipe `[[Note\|Alias]]` split + rename-rewrite preserving `\|` · quoted frontmatter links indexed AND rewritten on rename · markdown links `%20`-decoded; `https://`/`obsidian://` excluded · ghost links tracked per-target · block ids on paragraph/blockquote/list/table · sized/heading/block/canvas embeds · fenced/inline-code/`%%` masking · frontmatter 7-type parsing + inference + `types.json` all 8 tokens · rename rewrites exactly the 6 link-bearing lines (`[2,6,7,8,9,10]`) across wiki/alias/heading/table/markdown/frontmatter forms · `Board.canvas` byte-identical round-trip; node move touches exactly 2 lines; unknown keys at every level survive · `app.json` non-defaults-only + unknown-key preservation · legacy→object `core-plugins.json` write shape · `hotkeys.json` foreign-id preservation · `workspace.json`/`graph.json` unknown-key preservation · `.base` ignored gracefully; empty canvas valid · `[[## h]]`/`[[^^b]]`/escaped/`[[   ]]` degrade without crashing.

**Browser (demo mechanism, port 5199):** boot clean; Reading view renders tag pills (incl. `#Heading-no-space`), leaves `#1984` plain, folded `[!tip]-` callout collapsed with custom title, table cell with escaped-pipe link "Home" + `<mark>`, `%%comment%%` hidden — `qc-render-spotcheck.png`; zero console errors. QC-3 reproduced live — `qc-3-reading-checkbox-desync.png`.

## For the fix wave

- Keep `.build/qa/torture-vault/` and `app/src/qa-compat/__tests__/` intact; run `npx vitest run src/qa-compat` — every `it.fails` that starts failing means that bug is fixed; convert it to `it`.
- Fix order suggestion: QC-3 (P0) → QC-1/QC-2/QC-6 (one scanner file) → QC-4/QC-5 (one-line-ish reads) → QC-7/QC-8/QC-9 (write-style decisions; check real-Obsidian bytes first for 8/9).
