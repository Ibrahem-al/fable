# W3a — vault-core — build report

**Agent:** W3a (vault-core) · **Date:** 2026-07-12
**Bar:** `npx tsc --noEmit` zero errors in W3a-owned files; `npx vitest run` green on W3a test paths.
**Result:** MET — and at report time the WHOLE project also typechecks, builds, and tests green (siblings landed).

---

## 1. What's implemented

### Storage adapters
- **`vault/fsa-adapter.ts`** — full File System Access implementation (was a throwing stub).
  - `FsaVaultAdapter.pick()` (`showDirectoryPicker({mode:'readwrite'})`) + `isSupported()`.
  - Recursive `list`/`listAll` collecting `{lastModified,size}` during iteration (ctime reported 0 — documented FSA degradation); config subtree excluded unless `includeConfig`.
  - `read`/`readBinary`/`write`/`writeBinary` (createWritable), `mkdir` (recursive parent creation), `exists`/`stat`.
  - **Case-insensitive resolution**: exact `getFileHandle`/`getDirectoryHandle` first, then a case-folded scan of the parent's entries (Windows-vault invariant); storage stays case-preserving.
  - `rename` uses `FileSystemHandle.move()` when present, else copy+delete (recursive for folders); `remove` via `removeEntry({recursive:true})`.
  - `watch` = ~2 s polling diff over a `(path,size,mtime)` snapshot → batched `AdapterEvent[]`; app-initiated writes/renames/removes also emit immediately.
  - `getResourceUrl` via `URL.createObjectURL` with a cache; `trashSystem` returns false (Vault falls back to `.trash/`).
  - Handle persistence helpers (`persistVaultHandle`/`loadPersistedVaultHandle`/`ensureReadWritePermission`) in IndexedDB for reopen-last-vault.
- **`vault/tauri-adapter.ts`** — JS-side desktop adapter (was a throwing stub).
  - **No static `@tauri-apps/*` import.** All native access goes through a `TauriBackend` seam; the default backend lazily loads plugins via **variable-specifier** `import(/* @vite-ignore */ spec)` so neither Vite nor tsc resolves the (uninstalled) packages. Confirmed: `vite build` stays green.
  - `listAll` = one `invoke('list_vault',…)` IPC round-trip (no per-dir recursion over IPC); read/write/stat/rename/remove via `plugin-fs`; `trashSystem` via `invoke('trash_path')`; `watch` via `listen('fable://vault-event')` mapping batched payloads; `getResourceUrl` via `convertFileSrc`. ctime/mtime coerced from Date|number.
  - The `TauriBackend` seam makes the logic unit-testable with mocked FS primitives (no Tauri runtime) — done.

### Vault store (`vault/vault.ts`)
- **Link auto-update on app-initiated rename/move** (the headline). Rewrites inbound **wikilinks, markdown links, and embeds** vault-wide, preserving alias/`#heading`/`#^block` suffix, embed `!`, link format, and **table-escaped pipes** (`[[Note\|Alias]]`). Backlinks are snapshotted *before* the move; sources rewritten after. Honors `alwaysUpdateLinks`; **external (watcher) renames never rewrite** (they bypass `Vault.rename`).
- Injected via `VaultImpl.setLinkUpdate(deps)` / `VaultOptions.linkUpdate` (the cache is built after the vault — see integrator request #2).
- **`getAvailablePath(folder, base, ext)`** — unique-name generation (`Untitled`, `Untitled 1`, … case-insensitive).
- Folder rename rewrites links to every moved descendant.

### Attachments (`vault/attachments.ts`, new)
- `resolveAttachmentFolder` for all four documented modes (`/`, fixed folder, `./`, `./sub`); `getAvailablePathForAttachment` (creates the folder on demand, de-dups the name); `pastedImageName` → `Pasted image YYYYMMDDHHMMSS.png`.

### OFM scanner (`metadata/ofm-scan.ts`) — fidelity hardening
- **Offset-preserving masking** of inline code spans and `%%comments%%` (inline **and** multi-line) → tags/links/block-ids inside them are not indexed (links inside code don't appear, §3.8).
- **Escapes**: `\#tag`, `\[[link]]`, `\[md](x)` rejected; `\|` inside wikilinks kept as the alias separator.
- **`stripDisplayText` fix**: a pipe (plain `|` or table-escaped `\|`) is *always* the alias separator — a literal pipe is forbidden in a target (§3.1). This is what makes table links like `[[Welcome to Fable\|Home]]` resolve.
- **Setext headings** (`===`/`---`) without breaking thematic breaks or frontmatter.
- **List-item parent nesting** by indentation; **standalone `^id` lines** attach to the previous block; footnotes (`[^1]`, `^[…]`) are not mistaken for block ids.
- Kept the frozen `scanMarkdown(text): CachedMetadata` signature. All prior traps retained (`#Heading`≠heading, `#1984`≠tag, non-numeric rule, nesting, fence-length pairing). Unicode + emoji tag chars.

### Metadata cache (`metadata/cache.ts`) — scale + new APIs
- **Chunked initial scan** (64-file batches, yields between chunks) with **`onProgress(indexed,total)`** for the W3c status bar.
- **`getUnlinkedMentions(file): Promise<Map<VaultPath, Pos[]>>`** — name+alias whole-word raw-text scan, skips already-linked ranges + frontmatter, excludes self and Excluded files (`userIgnoreFilters`). (W5c consumes.)
- **Targeted (not wholesale) re-resolution**: create/modify/rename re-resolve only sources whose unresolved targets match the changed file's name/basename/alias/path; modify also re-resolves inbound sources so a dropped alias/heading correctly un-resolves dependents.
- `fileToLinktext` now honors `omitMdExtension` for the unique-basename case (markdown links keep `.md`).
- Excluded-files matcher (`isExcludedPath`) supports plain-substring and `/regex/` filters.

### Property types + persistence (new)
- **`metadata/types-registry.ts`** — `PropertyTypesRegistry` (reads/writes `.obsidian/types.json`) + `inferPropertyType` for all 8 tokens (`text/multitext/number/checkbox/date/datetime/tags/aliases`), reserved-name handling, read-tolerant of junk.
- **`metadata/persist-idb.ts`** — IndexedDB warm-start persistence keyed by `(path,mtime,size)`, best-effort, returns `null` when IndexedDB is absent (Node). `isEntryFresh` stat-revalidation helper.

### Settings (`settings/settings-store.ts`)
- Added **`registerAppearanceHook(fn)`** — the sanctioned seam for W5e to layer theme.css/snippets/fonts onto `applyAppearanceToDom` without editing core.

---

## 2. Integrator requests

1. **`core/types.ts` — extend the `MetadataCache` interface** with two members I implemented on `MetadataCacheImpl` (they compile as a superset, but downstream can only call them through `app.metadataCache` once typed):
   ```ts
   getUnlinkedMentions(file: TFile): Promise<Map<VaultPath, Pos[]>>; // W5c
   onProgress?: (indexed: number, total: number) => void;            // W3c status bar
   ```
2. **`app.ts` (or `app-init.ts`) wiring** — after both vault + cache exist:
   ```ts
   const metadataCache = new MetadataCacheImpl(vault, {
     getNewLinkFormat: () => settings.app.newLinkFormat,
     getExcludedFilters: () => settings.app.userIgnoreFilters, // NEW (enables mention exclusion)
   });
   vault.setLinkUpdate({                                        // NEW (enables rename link-rewrite)
     isEnabled: () => settings.app.alwaysUpdateLinks,
     getBacklinks: (f) => metadataCache.getBacklinksForFile(f),
     fileToLinktext: (f, s, o) => metadataCache.fileToLinktext(f, s, o),
   });
   // optional: metadataCache.onProgress = (i, t) => /* feed W3c status bar */;
   ```
   Without `setLinkUpdate`, rename still works but does not rewrite links.
3. **Boot flag / FSA picker** (for the standalone FSA verify + real-vault QA): add a boot path that builds `await FsaVaultAdapter.pick()` (browser) or `new TauriVaultAdapter(root, name)` when `isTauri()`, e.g. a `window.__fableOpenFolder()` hook or an `initApp({adapter})` param. All adapter classes are exported and ready.
4. **No new/bumped dependencies, no tokens, no icons requested.** `VaultLinkUpdate`, `MetadataCacheOptions`, and `VaultOptions` all live in my owned files, so only request #1 touches `types.ts`.

---

## 3. Verification (commands + results)

Run from `app/`:

| Command | Result |
|---|---|
| `npx tsc --noEmit` (W3a-owned files) | **0 errors** in `src/core/{vault,metadata,settings}/**` + `src/core/__tests__/**` |
| `npx tsc --noEmit` (whole project) | **0 errors** (siblings green at report time) |
| `npx vitest run src/core` | **91 passed** (7 files) |
| `npx vitest run` (full suite) | **166 passed** (13 files) |
| `npm run build` (`tsc && vite build`) | **green**, exit 0 (chunk-size warning on the main bundle is a lazy-loading/integrator concern, not W3a) |
| `npx vite build --outDir .tmp-dist-w3a` | **green** — confirms the Tauri variable-specifier dynamic imports don't break the web build |

**W3a tests authored (84):**
- `ofm-scan.test.ts` (37) — every OFM trap: heading-vs-tag space rule, setext, numeric/char tag rules, inline-code + inline/multi-line comment masking, escapes, escaped-pipe tables, fenced-code (length pairing, tildes), block ids (EOL + standalone, footnote non-ids), task states + list nesting, frontmatter, `maskLine`.
- `cache.test.ts` (10) — resolution (wiki/md/frontmatter), aliases, `fileToLinktext` shortest/relative/absolute, deterministic ambiguity, tag union/case-fold/hierarchy/first-seen, incremental create/modify(add+remove alias)/delete/rename, `getUnlinkedMentions`, `onProgress`.
- `vault.test.ts` (11) — rename link-rewrite across all 7 link forms, off-switch, folder-rename resolution, **external-rename-does-not-rewrite**, unique names, attachment modes + placement, trash local/none, CI resolution.
- `adapters.test.ts` (10) — FSA against an in-memory mock handle (listAll+config exclusion, text round-trip + create/modify events, CI lookup, file/folder rename via copy+delete, **poll-diff with fake timers**); Tauri against a mock backend (abs-path join, stat ms mapping, `list_vault`, rename/remove/trash/resource-url, batched watcher events).
- `properties.test.ts` (6) — `inferPropertyType` (reserved + value shapes), registry load/override/round-trip/tolerance, persistence guards.
- `demo-vault-conformance.test.ts` (10) — the **real** `app/demo-vault` corpus through scanner+cache: 11 md notes, alias resolution, ghost links, `#fable/guide`×8 hierarchy, `#y2026`-not-`#2026` trap, frontmatter links, table-escaped-pipe + inline-code masking, block ids + heading links, non-md canvas link, every note parses with sections.

---

## 4. Stubbed / deferred (with reasons)

- **IndexedDB cache persistence is NOT auto-wired** into `cache.initialize()`. `persist-idb.ts` is complete and unit-guarded, but wiring warm-start into the hot path is P1 and browser-only (Node test env has no IndexedDB); left off to keep initialization deterministic. Integrator/W6 can opt in.
- **`types-registry.ts` is not wired into boot** — no consumer yet (Properties UI / Bases are later waves). It's a standalone, tested utility; ConfigStore name `types` is exported for when a consumer lands.
- **Tauri adapter is not e2e-verified** (no Rust side until W7). Its JS logic is unit-tested via the mocked backend; the Rust `list_vault`/watcher/`trash_path` contract is unchanged in `src-tauri/src/lib.rs`.

## 5. Known gaps / caveats

- **Relative-format unresolved links** re-resolve via name/basename keys, not the literal `../x` target, so a brand-new file only auto-satisfies a waiting *relative* link on the next edit to the source. Shortest-path (default) is unaffected. Low impact; documented.
- **FSA rename detection**: the polling watcher reports external renames as delete+create (FSA has no rename signal) — correct for our data flow (external renames must not rewrite links anyway).
- **Multi-line inline code spans** (backtick run opened on one line, closed on another) are treated as literal per line — Obsidian's cache behavior here is itself edge-y; single-line spans (the 99% case) are handled.
- **Indented (4-space) code blocks** are intentionally NOT treated as code by the scanner — doing so would misclassify deeply-nested list items (which the demo relies on). Fenced code is fully handled.
- CRLF files: link/tag offsets are computed against the `\n`-split buffer; the demo vault is LF. Fine for indexing; if byte-exact CRLF offsets are ever needed for editor round-trip, revisit.
