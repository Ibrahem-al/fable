---
tags:
  - fable/guide
  - linking
order: 3
related: "[[Tags and Properties]]"
---

# Wikilinks and Embeds

## Link forms

- Plain: [[Getting Started]]
- Alias display: [[Getting Started|the five-minute tour]]
- Heading link: [[Live Preview#The rule that makes it feel magic]]
- Subheading path: [[Callouts Gallery#Built-in types#Warnings]]
- Markdown form (also valid): [Getting Started](Getting%20Started.md)
- Unresolved (click to create): [[Plugin API]]

## Block references

Link to a specific block with `#^id`: [[Live Preview#^live-preview-rule]].

## Embeds

Embed a whole note:

![[Callouts Gallery#Quotes]]

Embed an image (this one ships with the demo vault):

![[fable-logo.svg|120]]

External image with width: ![100](https://example.com/placeholder.png)

> [!note] Pipe escaping in tables
> Inside tables, alias pipes must be escaped: `[[Getting Started\|tour]]` renders as [[Getting Started\|tour]] in a cell.

| Link | Purpose |
| --- | --- |
| [[Welcome to Fable\|Home]] | Hub note |
| [[Search and Queries\|Search]] | Finding things |
