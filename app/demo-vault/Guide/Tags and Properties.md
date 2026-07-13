---
title: Tags and Properties
tags:
  - fable/guide
  - metadata
  - inbox/to-read
year: 2026
rating: 4.5
favorite: true
created: 2026-07-01
reviewed: 2026-07-12T09:30:00
cast:
  - Parser
  - Cache
  - Indexer
related:
  - "[[Wikilinks and Embeds]]"
  - "[[Search and Queries]]"
---

# Tags and Properties

## Inline tags

Tags live anywhere in text: #fable/demo #metadata #camelCaseTag #snake_case_tag #kebab-case-tag.

Nested tags build hierarchies — #inbox/to-read sits under #inbox. Searching a parent tag matches all descendants.

Note: `#2026` alone is *not* a tag (all numeric), but #y2026 is.

## Properties

This note's frontmatter exercises every property type:

- **Text** — `title`
- **List** — `cast`, `tags`, `related` (quoted wikilinks in `related` are indexed as real links!)
- **Number** — `year`, `rating`
- **Checkbox** — `favorite`
- **Date** — `created`
- **Date & time** — `reviewed`

The `tags` property and inline `#tags` share one namespace: this note carries both kinds.
