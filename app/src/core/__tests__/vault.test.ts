/**
 * Vault store fidelity — W3a. CRUD, case-insensitive resolution, trash modes,
 * unique-name generation, attachment placement, and the headline feature:
 * link auto-update on app-initiated rename (external renames must NOT rewrite).
 */
import { describe, expect, it } from 'vitest';
import { MemoryVaultAdapter } from '../vault/memory-adapter';
import { VaultImpl } from '../vault/vault';
import { MetadataCacheImpl } from '../metadata/cache';
import {
  getAvailablePathForAttachment,
  pastedImageName,
  resolveAttachmentFolder,
} from '../vault/attachments';

const tick = (): Promise<void> => new Promise((r) => setTimeout(r, 0));

/** A vault + cache with link auto-update wired the way app.ts will wire it. */
async function withCache(
  files: Record<string, string>,
  alwaysUpdate = true,
): Promise<{ vault: VaultImpl; cache: MetadataCacheImpl }> {
  const adapter = new MemoryVaultAdapter('t', files);
  const vault = new VaultImpl(adapter, { getTrashOption: () => 'local' });
  await vault.load();
  const cache = new MetadataCacheImpl(vault, { getNewLinkFormat: () => 'shortest' });
  await cache.initialize();
  vault.setLinkUpdate({
    isEnabled: () => alwaysUpdate,
    getBacklinks: (f) => cache.getBacklinksForFile(f),
    fileToLinktext: (f, s, omit) => cache.fileToLinktext(f, s, omit),
  });
  return { vault, cache };
}

describe('link auto-update on rename', () => {
  const SOURCE = [
    'Bare [[Target]]',
    'Alias [[Target|My Alias]]',
    'Embed ![[Target]]',
    'Heading [[Target#Section]]',
    'Block [[Target#^abc]]',
    'Markdown [md](Target.md)',
    '| [[Target\\|Cell]] | x |',
    '',
  ].join('\n');

  it('rewrites every inbound link form, preserving alias/subpath/embed/escaping', async () => {
    const { vault } = await withCache({ 'Source.md': SOURCE, 'Target.md': '# Target\n' });
    await vault.rename(vault.getFileByPath('Target.md')!, 'Renamed.md');
    const out = await vault.read(vault.getFileByPath('Source.md')!);

    expect(out).toContain('Bare [[Renamed]]');
    expect(out).toContain('Alias [[Renamed|My Alias]]');
    expect(out).toContain('Embed ![[Renamed]]');
    expect(out).toContain('Heading [[Renamed#Section]]');
    expect(out).toContain('Block [[Renamed#^abc]]');
    expect(out).toContain('Markdown [md](Renamed.md)');
    expect(out).toContain('| [[Renamed\\|Cell]] | x |'); // escaped pipe preserved
    expect(out).not.toContain('Target');
  });

  it('does nothing when alwaysUpdateLinks is off', async () => {
    const { vault } = await withCache(
      { 'Source.md': '[[Target]]\n', 'Target.md': '# T\n' },
      false,
    );
    await vault.rename(vault.getFileByPath('Target.md')!, 'Renamed.md');
    expect(await vault.read(vault.getFileByPath('Source.md')!)).toContain('[[Target]]');
  });

  it('rewrites links to a file moved by a FOLDER rename (links stay resolved)', async () => {
    const { vault, cache } = await withCache({
      'Ref.md': '[[Deep]] and [[Old/Deep|d]]\n',
      'Old/Deep.md': '# Deep\n',
    });
    await vault.rename(vault.getFolderByPath('Old')!, 'New');
    await tick(); // let the rewrite's modify events settle in the cache
    expect(vault.getFileByPath('New/Deep.md')).not.toBeNull();
    // both inbound links continue to resolve to the moved file (shortest-path
    // collapses the explicit "Old/Deep" to the now-unique basename "Deep")
    expect(cache.resolvedLinks['Ref.md']?.['New/Deep.md']).toBe(2);
    const out = await vault.read(vault.getFileByPath('Ref.md')!);
    expect(out).not.toContain('Old/Deep');
  });

  it('does NOT rewrite links on an EXTERNAL rename (adapter-driven)', async () => {
    const adapter = new MemoryVaultAdapter('t', {
      'Source.md': '[[Target]]\n',
      'Target.md': '# T\n',
    });
    const vault = new VaultImpl(adapter);
    await vault.load();
    const cache = new MetadataCacheImpl(vault);
    await cache.initialize();
    vault.setLinkUpdate({
      isEnabled: () => true,
      getBacklinks: (f) => cache.getBacklinksForFile(f),
      fileToLinktext: (f, s, o) => cache.fileToLinktext(f, s, o),
    });

    // Simulate an outside tool renaming the file: go straight through the adapter,
    // which fires the watcher (the vault's rename() is never called).
    await adapter.rename('Target.md', 'Ext.md');
    await tick();
    expect(vault.getFileByPath('Ext.md')).not.toBeNull();
    expect(await vault.read(vault.getFileByPath('Source.md')!)).toContain('[[Target]]'); // untouched
  });
});

describe('unique-name generation', () => {
  it('appends " 1", " 2" on collision (case-insensitive)', async () => {
    const { vault } = await withCache({ 'Untitled.md': 'a\n', 'untitled 1.md': 'b\n' });
    expect(vault.getAvailablePath('', 'Untitled', 'md')).toBe('Untitled 2.md');
    expect(vault.getAvailablePath('', 'Fresh', 'md')).toBe('Fresh.md');
  });
});

describe('attachments', () => {
  it('resolves the four attachment-location modes', () => {
    expect(resolveAttachmentFolder('/', 'Notes/A.md')).toBe('');
    expect(resolveAttachmentFolder('Attachments', 'Notes/A.md')).toBe('Attachments');
    expect(resolveAttachmentFolder('./', 'Notes/A.md')).toBe('Notes');
    expect(resolveAttachmentFolder('./assets', 'Notes/A.md')).toBe('Notes/assets');
  });

  it('places an attachment uniquely and creates the folder on demand', async () => {
    const { vault } = await withCache({ 'Notes/A.md': 'x\n', 'Attachments/pic.png': 'old\n' });
    const path = await getAvailablePathForAttachment(vault, 'pic.png', 'Notes/A.md', 'Attachments');
    expect(path).toBe('Attachments/pic 1.png'); // deduped

    const sub = await getAvailablePathForAttachment(vault, 'new.png', 'Notes/A.md', './media');
    expect(sub).toBe('Notes/media/new.png');
    expect(vault.getFolderByPath('Notes/media')).not.toBeNull(); // created on demand
  });

  it('formats a pasted-image name as "Pasted image YYYYMMDDHHMMSS.png"', () => {
    const d = new Date(2026, 6, 12, 9, 5, 3); // 2026-07-12 09:05:03 local
    expect(pastedImageName('png', d)).toBe('Pasted image 20260712090503.png');
  });
});

describe('trash + CRUD', () => {
  it('moves to local .trash when trashOption is local', async () => {
    const { vault } = await withCache({ 'Doomed.md': 'bye\n' });
    await vault.delete(vault.getFileByPath('Doomed.md')!);
    expect(vault.getFileByPath('Doomed.md')).toBeNull(); // .trash is hidden from the tree
    expect(await vault.adapter.exists('.trash/Doomed.md')).toBe(true);
  });

  it('permanently removes when trashOption is none', async () => {
    const adapter = new MemoryVaultAdapter('t', { 'Gone.md': 'x\n' });
    const vault = new VaultImpl(adapter, { getTrashOption: () => 'none' });
    await vault.load();
    await vault.delete(vault.getFileByPath('Gone.md')!);
    expect(await adapter.exists('Gone.md')).toBe(false);
    expect(await adapter.exists('.trash/Gone.md')).toBe(false);
  });

  it('resolves paths case-insensitively while preserving stored casing', async () => {
    const { vault } = await withCache({ 'Sub/Note.md': 'x\n' });
    expect(vault.getFileByPath('sub/note.md')?.path).toBe('Sub/Note.md');
  });
});

describe('case-only rename (QF-2)', () => {
  it('renames a note to a case-only variant (the capability the UI guard now allows)', async () => {
    const { vault } = await withCache({ 'casetest.md': '# hi\n' });
    await vault.rename(vault.getFileByPath('casetest.md')!, 'CaseTest.md');
    // The case-insensitive key is unchanged, but the stored PATH now carries the
    // new casing — proving the vault handles a case-only rename that the
    // file-explorer guard used to silently swallow.
    expect(vault.getFileByPath('casetest.md')?.path).toBe('CaseTest.md');
    expect(vault.getAbstractFileByPath('CaseTest.md')?.path).toBe('CaseTest.md');
  });
});
