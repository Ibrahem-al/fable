---
tags:
  - fable/guide
  - search
order: 7
---

# Search and Queries

Global search (`Ctrl+Shift+F`) understands a real grammar, not just words.

## Cheat sheet

| Query | Finds |
| --- | --- |
| `meeting work` | both words (AND) |
| `meeting OR work` | either word |
| `"star wars"` | the exact phrase |
| `meeting -(work meetup)` | meeting, excluding a group |
| `tag:#fable/guide` | notes tagged guide (children too) |
| `path:"Guide"` | files under the Guide folder |
| `file:.canvas` | canvas files |
| `line:(cache index)` | both words on one line |
| `task-todo:call` | open tasks mentioning call |
| `[rating:>4]` | property comparison |
| `/\d{4}-\d{2}-\d{2}/` | regex: ISO dates |

## Embedded queries

A note can host a live search:

```query
tag:#fable/guide
```

That block re-runs as the vault changes — the results are rendered, not stored.

See also [[Tags and Properties]] for how `tag:` and `[property]` resolve, and [[Fable Kickoff#Decisions]] for a heading link into a meeting note.
