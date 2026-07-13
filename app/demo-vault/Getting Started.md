---
tags:
  - fable/guide
order: 1
verified: true
---

# Getting Started

Fable keeps three promises:

1. **Files are the truth.** Notes are UTF-8 `.md` files. No database owns your words.
2. **Links are first-class.** `[[Wikilinks]]` connect notes; backlinks come free.
3. **Fast everywhere.** Cold start, keystrokes, search — speed is a feature.

## Your first link

Type `[[` and start typing a note name — try linking to [[Welcome to Fable|the Welcome note]] (that one used an *alias*).

## Formatting sampler

**Bold**, *italic*, ~~strikethrough~~, ==highlight==, `inline code`, and [an external link](https://jsoncanvas.org).

| Surface | Editable | Syntax visible |
| --- | :---: | :---: |
| Reading view | no | no |
| Live Preview | yes | active line only |
| Source mode | yes | always |

```ts
// Fenced code stays monospaced and highlighted
export function fable(): string {
  return 'notes, but fast';
}
```

%% This comment is visible while editing but hidden in Reading view. %%

Continue with [[Live Preview]] →
