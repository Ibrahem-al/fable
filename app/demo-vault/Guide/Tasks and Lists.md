---
tags:
  - fable/guide
  - tasks
order: 6
---

# Tasks and Lists

## Task states

- [ ] An open task #tasks
- [x] A completed task
- [/] In progress (custom state)
- [>] Forwarded (custom state)
- [-] Cancelled (custom state)
- [?] Question (custom state)

Any single character inside the brackets is valid; `x` and `X` mean done, everything else is a theme-styled custom state.

## Nested outline

1. First ordered item
2. Second item
    - Unordered child
    - Another child ^task-anchor
        1. Deep ordered grandchild
3. Third item

A loose list (blank lines between items) gets paragraph spacing:

- Loose item one

- Loose item two

## Footnotes

Referenced footnotes[^1] collect at the bottom in Reading view; inline footnotes^[like this one] render only there too.

[^1]: This is the footnote definition.
