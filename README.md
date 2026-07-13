# Fable

**A fast, local-first, Obsidian-compatible knowledge base.** Fable is a full replica of [Obsidian](https://obsidian.md) built from the ground up against the specification in [`OBSIDIAN_SPECIFICATION.md`](OBSIDIAN_SPECIFICATION.md) by an orchestrated fleet of Claude agents. Your notes are plain Markdown files in folders on your disk — a real Obsidian vault opens in Fable unchanged, and a Fable vault opens in Obsidian.

- **Live site:** https://ibrahem-al.github.io/fable/
- **Downloads (Windows installer · portable · self-hosted web):** https://ibrahem-al.github.io/fable/downloads.html
- **Try it in your browser (demo vault, nothing to install):** https://ibrahem-al.github.io/fable/demo/
- **Documentation:** https://ibrahem-al.github.io/fable/docs/index.html

## Quickstart

**Easiest:** grab `Fable-1.0.0-x64-setup.exe` (3.49 MB) from the downloads page above, run it, and point Fable at a folder of Markdown files. A portable zip and a self-hosted web build are also published, with SHA-256 checksums.

**From source:**

```
cd app
npm install
npm run dev
```

That starts the pure web build with a bundled demo vault. `npm run build` produces the production bundle; the desktop app is a Tauri 2 shell (`npm run tauri:build`).

## Features

Live-preview Markdown editing (Obsidian Flavored Markdown) alongside a rendered reading view; `[[wikilinks]]` with autocomplete, backlinks and unlinked-mention conversion; YAML frontmatter edited as typed property fields and written back byte-conservatively; tags, full-text search, quick switcher, and a command palette; interactive graph view (global and local); JSON Canvas (`.canvas`) boards; outline, bookmarks, daily notes, and templates; light/dark themes with accent colors and CSS snippets; configurable hotkeys; and full on-disk compatibility with Obsidian's vault format, including the `.obsidian` config directory.

## Scope, honestly

Fable 1.0 targets local, single-user vaults on desktop and web. It does not include sync or publish services, a community plugin marketplace, or mobile apps, and a few Obsidian features (e.g. Mermaid diagrams, MathJax, pop-out windows, saved workspaces) are not in 1.0. The docs on the live site describe exactly what shipped. Shipped binaries are Windows x64; other platforms can use the web build.

## Repository layout

- `app/` — the application (React 19 + CodeMirror 6 + Vite; Tauri 2 desktop shell in `app/src-tauri/`), with the bundled demo vault in `app/demo-vault/`.
- `website/` — the static marketing/docs/downloads site that is deployed to GitHub Pages, including the published binaries in `website/downloads/` and the in-browser demo in `website/demo/`.
- `.build/` — build provenance from the agent fleet: orchestration plan, architecture, per-wave reports, QA evidence, and screenshots.
- `OBSIDIAN_SPECIFICATION.md` — the source-of-truth specification Fable was built from.

## License

[MIT](LICENSE) © 2026 Ibrahem-al. Fable is an independent project and is not affiliated with or endorsed by Obsidian.md / Dynalist Inc.
