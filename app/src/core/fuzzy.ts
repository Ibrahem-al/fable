/**
 * Fuzzy matching — core utility (scaffold: DONE, do not rewrite).
 * Shared by the quick switcher, command palette (W5f) and link autocomplete (W3b).
 * Subsequence matcher with word-start / consecutive-run bonuses, in the spirit
 * of Obsidian's prepareFuzzySearch.
 */

export interface FuzzyMatch {
  /** Higher is better. Rough range 0..~3 per matched char cluster. */
  score: number;
  /** Matched [start, end) ranges in the candidate text. */
  ranges: Array<[number, number]>;
}

export type FuzzyMatcher = (candidate: string) => FuzzyMatch | null;

function isWordStart(text: string, i: number): boolean {
  if (i === 0) return true;
  const prev = text.charCodeAt(i - 1);
  // after space, punctuation, path separators
  if (prev === 32 || prev === 47 || prev === 45 || prev === 95 || prev === 46) return true;
  // camelCase boundary
  const a = text[i - 1] ?? '';
  const b = text[i] ?? '';
  return a === a.toLowerCase() && b !== b.toLowerCase();
}

/**
 * Build a reusable matcher for a query. Empty query matches everything with
 * score 0 (callers show recency-ordered results for empty queries).
 */
export function prepareFuzzySearch(query: string): FuzzyMatcher {
  const q = query.trim().toLowerCase();
  if (q.length === 0) {
    return () => ({ score: 0, ranges: [] });
  }
  return (candidate: string): FuzzyMatch | null => {
    const text = candidate.toLowerCase();
    let qi = 0;
    let score = 0;
    let lastMatch = -2;
    const ranges: Array<[number, number]> = [];

    for (let ti = 0; ti < text.length && qi < q.length; ti++) {
      if (text[ti] !== q[qi]) continue;
      let bonus = 1;
      if (isWordStart(candidate, ti)) bonus += 1.5;
      if (ti === lastMatch + 1) bonus += 1; // consecutive run
      score += bonus;
      const last = ranges[ranges.length - 1];
      if (last && last[1] === ti) last[1] = ti + 1;
      else ranges.push([ti, ti + 1]);
      lastMatch = ti;
      qi++;
    }

    if (qi < q.length) return null; // not all query chars found
    // Prefer shorter candidates and earlier first match.
    const first = ranges[0]?.[0] ?? 0;
    score += Math.max(0, 2 - first * 0.05);
    score += Math.max(0, 1 - candidate.length * 0.005);
    return { score, ranges };
  };
}

/** Convenience: match once. */
export function fuzzyMatch(query: string, candidate: string): FuzzyMatch | null {
  return prepareFuzzySearch(query)(candidate);
}
