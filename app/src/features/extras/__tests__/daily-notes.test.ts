/**
 * Daily-note path tests — OWNER: W5g extras.
 */
import { describe, expect, it } from 'vitest';
import { dailyNotePath, DEFAULT_DAILY_NOTES_SETTINGS } from '../daily-notes';

const date = new Date(2026, 6, 12); // 12 Jul 2026

describe('dailyNotePath', () => {
  it('builds a note path inside the configured folder', () => {
    expect(dailyNotePath({ ...DEFAULT_DAILY_NOTES_SETTINGS, folder: 'Daily Notes' }, date)).toBe(
      'Daily Notes/2026-07-12.md',
    );
  });

  it('puts notes at the vault root when no folder is set', () => {
    expect(dailyNotePath({ ...DEFAULT_DAILY_NOTES_SETTINGS, folder: '' }, date)).toBe('2026-07-12.md');
  });

  it('nests subfolders when the format contains slashes', () => {
    expect(dailyNotePath({ format: 'YYYY/MM/DD', folder: 'Journal', template: '' }, date)).toBe(
      'Journal/2026/07/12.md',
    );
  });
});
