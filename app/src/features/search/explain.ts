/**
 * Query explainer — OWNER: W5a search. Powers the "Explain search term" toggle
 * (digest-ui §4.4): renders how a query parsed, so users can debug precedence
 * and nesting. Returns a plain-text indented tree (the view shows it in a
 * white-space:pre block).
 */
import type { QueryNode } from './query';

export function explainQuery(node: QueryNode): string {
  const lines: string[] = [];
  walk(node, 0, lines);
  return lines.join('\n');
}

function walk(node: QueryNode, depth: number, out: string[]): void {
  const pad = '  '.repeat(depth);
  switch (node.kind) {
    case 'and':
      if (node.children.length === 0) {
        out.push(`${pad}(empty)`);
        return;
      }
      out.push(`${pad}ALL of:`);
      for (const c of node.children) walk(c, depth + 1, out);
      return;
    case 'or':
      out.push(`${pad}ANY of:`);
      for (const c of node.children) walk(c, depth + 1, out);
      return;
    case 'not':
      out.push(`${pad}EXCLUDE:`);
      walk(node.child, depth + 1, out);
      return;
    case 'term':
      out.push(`${pad}term "${node.text}"`);
      return;
    case 'phrase':
      out.push(`${pad}phrase "${node.text}"`);
      return;
    case 'regex':
      out.push(`${pad}regex /${node.source}/${node.flags}`);
      return;
    case 'op':
      out.push(`${pad}${node.op}:`);
      walk(node.arg, depth + 1, out);
      return;
    case 'property':
      out.push(`${pad}property ${describeProperty(node)}`);
      return;
  }
}

function describeProperty(node: Extract<QueryNode, { kind: 'property' }>): string {
  if (node.matchNull) return `[${node.name}] is empty`;
  if (node.compare && node.number !== undefined) {
    return `[${node.name}] ${node.compare} ${node.number}`;
  }
  if (node.value) return `[${node.name}] matches (${explainInline(node.value)})`;
  return `[${node.name}] exists`;
}

function explainInline(node: QueryNode): string {
  switch (node.kind) {
    case 'and':
      return node.children.map(explainInline).join(' AND ');
    case 'or':
      return node.children.map(explainInline).join(' OR ');
    case 'not':
      return `NOT ${explainInline(node.child)}`;
    case 'term':
    case 'phrase':
      return `"${node.text}"`;
    case 'regex':
      return `/${node.source}/`;
    case 'op':
      return `${node.op}:${explainInline(node.arg)}`;
    case 'property':
      return describeProperty(node);
  }
}
