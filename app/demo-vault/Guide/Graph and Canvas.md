---
tags:
  - fable/guide
  - graph
order: 8
---

# Graph and Canvas

## Graph view

Every wikilink in this vault is an edge in the graph. Notes with many backlinks — like [[Welcome to Fable]] — grow larger. Unwritten notes such as [[Roadmap 2027]] appear as ghost nodes.

Tags can join the graph too: toggle **Tags** in the graph filters and #fable/guide becomes a hub.

## Canvas

Spatial thinking lives in `.canvas` files — open [[Fable Board.canvas]] to see one. A canvas holds:

- **Text cards** — free Markdown, not tied to a file
- **File cards** — live embeds of vault notes like [[Getting Started]]
- **Web cards** — embedded pages
- **Groups** — labeled containers

The format is open (JSON Canvas 1.0) and diff-friendly: plain JSON, versionable, portable.

> [!example] Try it
> Drag this note onto a canvas to create a file card pointing at it.
