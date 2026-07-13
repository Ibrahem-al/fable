---
tags:
  - fable/guide
  - editor
order: 2
---

# Live Preview

Fable has two **views** — Reading and Editing — and Editing has two **modes**: Live Preview and Source.

## The rule that makes it feel magic

In Live Preview, markup hides behind its rendered result *except on the line your cursor touches*. Move the cursor into a **bold** word and the `**` fences reappear; move away and they collapse again.

> [!info]- Fold me
> This callout is foldable (note the `-` after the type). Its body renders full Markdown: `code`, [[Getting Started|links]], even math like $e^{i\pi}+1=0$.

## Things to try

- Click a rendered checkbox in [[Tasks and Lists]]
- Reveal a heading's `#` marks by clicking into it
- Math blocks:

$$
\int_0^\infty e^{-x^2}\,dx = \frac{\sqrt{\pi}}{2}
$$

A block worth referencing has an anchor. ^live-preview-rule

You can link to that exact block as `[[Live Preview#^live-preview-rule]]` — see [[Wikilinks and Embeds#Block references]].
