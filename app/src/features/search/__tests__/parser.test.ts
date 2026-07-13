/**
 * Query parser (W5a) — grammar fidelity: precedence, nesting, operators, regex
 * edges, property types, and tolerance of half-typed input.
 */
import { describe, expect, it } from 'vitest';
import { parseQuery, explainQuery, isEmptyQuery, type QueryNode } from '../query';

const term = (text: string): QueryNode => ({ kind: 'term', text });
const phrase = (text: string): QueryNode => ({ kind: 'phrase', text });
const and = (...children: QueryNode[]): QueryNode => ({ kind: 'and', children });
const or = (...children: QueryNode[]): QueryNode => ({ kind: 'or', children });
const not = (child: QueryNode): QueryNode => ({ kind: 'not', child });

describe('terms, phrases, boolean precedence', () => {
  it('ANDs bare words', () => {
    expect(parseQuery('meeting work')).toEqual(and(term('meeting'), term('work')));
  });

  it('returns a bare single term unwrapped', () => {
    expect(parseQuery('meeting')).toEqual(term('meeting'));
  });

  it('whitespace binds tighter than OR', () => {
    // (meeting AND work) OR (meetup AND personal)
    expect(parseQuery('meeting work OR meetup personal')).toEqual(
      or(and(term('meeting'), term('work')), and(term('meetup'), term('personal'))),
    );
  });

  it('parses quoted phrases and unescapes \\"', () => {
    expect(parseQuery('"star wars"')).toEqual(phrase('star wars'));
    expect(parseQuery('"they said \\"hi\\""')).toEqual(phrase('they said "hi"'));
  });

  it('negates a term and a group', () => {
    expect(parseQuery('meeting -work')).toEqual(and(term('meeting'), not(term('work'))));
    expect(parseQuery('meeting -(work meetup)')).toEqual(
      and(term('meeting'), not(and(term('work'), term('meetup')))),
    );
  });

  it('honours explicit parentheses and nesting', () => {
    expect(parseQuery('meeting (work OR meetup) personal')).toEqual(
      and(term('meeting'), or(term('work'), term('meetup')), term('personal')),
    );
  });

  it('lowercase "or" is a literal term, only uppercase OR is the operator', () => {
    expect(parseQuery('cats or dogs')).toEqual(and(term('cats'), term('or'), term('dogs')));
  });
});

describe('scoped operators', () => {
  it('file: / path: / content: with bare, phrase args', () => {
    expect(parseQuery('file:.jpg')).toEqual({ kind: 'op', op: 'file', arg: term('.jpg') });
    expect(parseQuery('path:"Daily notes/2022-07"')).toEqual({
      kind: 'op',
      op: 'path',
      arg: phrase('Daily notes/2022-07'),
    });
    expect(parseQuery('content:"happy cat"')).toEqual({
      kind: 'op',
      op: 'content',
      arg: phrase('happy cat'),
    });
  });

  it('tag: keeps the # and nested path', () => {
    expect(parseQuery('tag:#fable/guide')).toEqual({
      kind: 'op',
      op: 'tag',
      arg: term('#fable/guide'),
    });
  });

  it('line:/block:/section: take a parenthesised nested query', () => {
    expect(parseQuery('line:(mix flour)')).toEqual({
      kind: 'op',
      op: 'line',
      arg: and(term('mix'), term('flour')),
    });
    expect(parseQuery('task:(call OR email)')).toEqual({
      kind: 'op',
      op: 'task',
      arg: or(term('call'), term('email')),
    });
  });

  it('task variants and empty-arg negation', () => {
    expect(parseQuery('task-todo:call')).toEqual({
      kind: 'op',
      op: 'task-todo',
      arg: term('call'),
    });
    // -task-done: (no argument) => exclude files that have any completed task
    expect(parseQuery('-task-done:')).toEqual(not({ kind: 'op', op: 'task-done', arg: term('') }));
  });

  it('match-case: / ignore-case: wrap their argument', () => {
    expect(parseQuery('match-case:HappyCat')).toEqual({
      kind: 'op',
      op: 'match-case',
      arg: term('HappyCat'),
    });
  });

  it('a colon after a non-operator word stays part of the term', () => {
    expect(parseQuery('http://example.com')).toEqual(term('http://example.com'));
  });
});

describe('regular expressions', () => {
  it('parses /pattern/ with escapes and flags', () => {
    expect(parseQuery('/\\d{4}-\\d{2}-\\d{2}/')).toEqual({
      kind: 'regex',
      source: '\\d{4}-\\d{2}-\\d{2}',
      flags: '',
    });
    expect(parseQuery('/foo\\/bar/i')).toEqual({ kind: 'regex', source: 'foo\\/bar', flags: 'i' });
  });

  it('combines regex with operators', () => {
    expect(parseQuery('path:/\\d{4}/')).toEqual({
      kind: 'op',
      op: 'path',
      arg: { kind: 'regex', source: '\\d{4}', flags: '' },
    });
    expect(parseQuery('file:/^\\d/')).toEqual({
      kind: 'op',
      op: 'file',
      arg: { kind: 'regex', source: '^\\d', flags: '' },
    });
  });

  it('a lone slash is a literal term, not a broken regex', () => {
    expect(parseQuery('and/or')).toEqual(term('and/or'));
  });
});

describe('property queries', () => {
  it('[name] = has property', () => {
    expect(parseQuery('[aliases]')).toEqual({ kind: 'property', name: 'aliases' });
  });
  it('[name:value] = equals', () => {
    expect(parseQuery('[status:Draft]')).toEqual({
      kind: 'property',
      name: 'status',
      value: term('Draft'),
    });
  });
  it('[name:null] = present but empty', () => {
    expect(parseQuery('[aliases:null]')).toEqual({
      kind: 'property',
      name: 'aliases',
      matchNull: true,
    });
  });
  it('numeric comparisons', () => {
    expect(parseQuery('[duration:<5]')).toEqual({
      kind: 'property',
      name: 'duration',
      compare: '<',
      number: 5,
    });
    expect(parseQuery('[rating:>4]')).toEqual({
      kind: 'property',
      name: 'rating',
      compare: '>',
      number: 4,
    });
  });
  it('value OR sub-query', () => {
    expect(parseQuery('[status:Draft OR Published]')).toEqual({
      kind: 'property',
      name: 'status',
      value: or(term('Draft'), term('Published')),
    });
  });
});

describe('combined + tolerant parsing', () => {
  it('parses the digest combined example', () => {
    const q = parseQuery('tag:#project (path:"Work/" OR path:"Clients/") -task-done: content:"due"');
    expect(q).toEqual(
      and(
        { kind: 'op', op: 'tag', arg: term('#project') },
        or(
          { kind: 'op', op: 'path', arg: phrase('Work/') },
          { kind: 'op', op: 'path', arg: phrase('Clients/') },
        ),
        not({ kind: 'op', op: 'task-done', arg: term('') }),
        { kind: 'op', op: 'content', arg: phrase('due') },
      ),
    );
  });

  it('never throws on half-typed input', () => {
    expect(() => parseQuery('"unterminated')).not.toThrow();
    expect(() => parseQuery('[open:')).not.toThrow();
    expect(() => parseQuery('(a OR')).not.toThrow();
    expect(() => parseQuery('/regex-no-close')).not.toThrow();
    expect(() => parseQuery('---')).not.toThrow();
  });

  it('detects empty queries', () => {
    expect(isEmptyQuery(parseQuery(''))).toBe(true);
    expect(isEmptyQuery(parseQuery('   '))).toBe(true);
    expect(isEmptyQuery(parseQuery('""'))).toBe(true);
    expect(isEmptyQuery(parseQuery('hello'))).toBe(false);
  });
});

describe('explainQuery', () => {
  it('renders a readable precedence tree', () => {
    const text = explainQuery(parseQuery('meeting work OR meetup'));
    expect(text).toContain('ANY of:');
    expect(text).toContain('ALL of:');
    expect(text).toContain('term "meeting"');
  });

  it('describes operators and properties', () => {
    expect(explainQuery(parseQuery('tag:#work'))).toContain('tag:');
    expect(explainQuery(parseQuery('[rating:>4]'))).toContain('[rating] > 4');
    expect(explainQuery(parseQuery('-work'))).toContain('EXCLUDE:');
  });
});
