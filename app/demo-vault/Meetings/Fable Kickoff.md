---
tags:
  - meeting
  - fable/build
attendees:
  - Architect
  - Vault Core
  - Editor
  - Workspace
date: 2026-07-12
---

# Fable Kickoff

Kickoff for the build fleet. Agenda drafted in [[2026-07-12]].

## Decisions

1. Web-first core; desktop shell is additive (Tauri, packaged in W7)
2. CodeMirror 6 for the editor — decorations drive Live Preview
3. File formats are sacred: `.md`, `.canvas`, `.obsidian/*.json` round-trip byte-faithfully

## Action items

- [ ] W3a: vault adapters + metadata cache #fable/build
- [ ] W3b: Live Preview reveal-on-cursor semantics
- [ ] W3c: workspace shell + layout persistence
- [>] W5 fleet briefed after integration checkpoint

> [!quote] Prime invariant ^prime-invariant
> The user's files are the source of truth; the app is a lens.

That block is linkable as [[Fable Kickoff#^prime-invariant]].
