/**
 * Template variable substitution tests — OWNER: W5g extras.
 */
import { describe, expect, it } from 'vitest';
import { applyTemplateVariables } from '../templates';

const ctx = {
  title: 'Weekly Review',
  date: new Date(2026, 6, 12, 9, 5, 0),
  dateFormat: 'YYYY-MM-DD',
  timeFormat: 'HH:mm',
};

describe('applyTemplateVariables', () => {
  it('substitutes {{title}}', () => {
    expect(applyTemplateVariables('# {{title}}', ctx)).toBe('# Weekly Review');
  });

  it('substitutes {{date}} and {{time}} with the default formats', () => {
    expect(applyTemplateVariables('{{date}} {{time}}', ctx)).toBe('2026-07-12 09:05');
  });

  it('honours inline format overrides {{date:FMT}} / {{time:FMT}}', () => {
    expect(applyTemplateVariables('{{date:YYYY}}', ctx)).toBe('2026');
    expect(applyTemplateVariables('{{date:MMMM D, YYYY}}', ctx)).toBe('July 12, 2026');
    expect(applyTemplateVariables('{{time:h:mm A}}', ctx)).toBe('9:05 AM');
  });

  it('leaves unknown variables untouched', () => {
    expect(applyTemplateVariables('{{author}} wrote {{title}}', ctx)).toBe('{{author}} wrote Weekly Review');
  });

  it('is case-insensitive and tolerates whitespace', () => {
    expect(applyTemplateVariables('{{ DATE }}', ctx)).toBe('2026-07-12');
    expect(applyTemplateVariables('{{Title}}', ctx)).toBe('Weekly Review');
  });

  it('does not touch single braces or empty placeholders', () => {
    expect(applyTemplateVariables('{ date } {{}}', ctx)).toBe('{ date } {{}}');
  });

  it('substitutes multiple occurrences in one document', () => {
    const tpl = '---\ncreated: {{date}}\n---\n# {{title}}\n\nStarted at {{time}}.';
    expect(applyTemplateVariables(tpl, ctx)).toBe(
      '---\ncreated: 2026-07-12\n---\n# Weekly Review\n\nStarted at 09:05.',
    );
  });
});
