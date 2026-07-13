/**
 * Paste pipeline — OWNER: W3b editor (digest-ui §2.4 "Paste").
 *  - URL pasted over a non-empty selection  -> [selection](url)
 *  - image/file paste                        -> copied into the attachment
 *    folder (settings.app.attachmentFolderPath) + an embed inserted
 *  - everything else falls through to CM6's default paste
 *
 * Binary writes go through app.vault.adapter.writeBinary (the Vault CRUD surface
 * is string-only); the watcher echo then registers the new TFile.
 */
import type { EditorView } from '@codemirror/view';
import type { App, VaultPath } from '@/core/types';
import { joinPath, parentPath } from '@/core/paths';

const URL_RE = /^(https?:\/\/|obsidian:\/\/)[^\s]+$/;

export function handleEditorPaste(
  event: ClipboardEvent,
  view: EditorView,
  app: App,
  sourcePath: VaultPath,
): boolean {
  const data = event.clipboardData;
  if (!data) return false;

  // 1. Image / file paste.
  const files = Array.from(data.files ?? []);
  const imageFiles = files.filter((f) => f.type.startsWith('image/'));
  if (imageFiles.length > 0) {
    event.preventDefault();
    void pasteImages(imageFiles, view, app, sourcePath);
    return true;
  }

  // 2. URL over a selection.
  const text = data.getData('text/plain').trim();
  const sel = view.state.selection.main;
  if (!sel.empty && URL_RE.test(text)) {
    event.preventDefault();
    const selected = view.state.sliceDoc(sel.from, sel.to);
    view.dispatch({
      changes: { from: sel.from, to: sel.to, insert: `[${selected}](${text})` },
      userEvent: 'input.paste',
    });
    return true;
  }

  return false; // default paste
}

async function pasteImages(
  images: File[],
  view: EditorView,
  app: App,
  sourcePath: VaultPath,
): Promise<void> {
  const inserts: string[] = [];
  for (const file of images) {
    const ext = file.type.split('/')[1] || 'png';
    const base = `Pasted image ${timestamp()}`;
    const targetPath = await uniquePath(app, sourcePath, base, ext);
    try {
      const buffer = await file.arrayBuffer();
      const folder = parentPath(targetPath);
      if (folder && !(await app.vault.adapter.exists(folder))) {
        await app.vault.adapter.mkdir(folder);
      }
      await app.vault.adapter.writeBinary(targetPath, buffer);
      const link = app.settings.app.useMarkdownLinks
        ? `![](${encodeURI(targetPath)})`
        : `![[${targetPath}]]`;
      inserts.push(link);
    } catch (err) {
      console.error('[fable] image paste failed', err);
    }
  }
  if (inserts.length === 0) return;
  const sel = view.state.selection.main;
  view.dispatch({
    changes: { from: sel.from, to: sel.to, insert: inserts.join('\n') },
    userEvent: 'input.paste',
  });
}

/** Resolve the attachment folder per settings and return a non-colliding path. */
async function uniquePath(app: App, sourcePath: VaultPath, base: string, ext: string): Promise<VaultPath> {
  const setting = app.settings.app.attachmentFolderPath || '/';
  const noteDir = parentPath(sourcePath) ?? '';
  let folder: string;
  if (setting === '/' || setting === '') folder = '';
  else if (setting === './') folder = noteDir;
  else if (setting.startsWith('./')) folder = joinPath(noteDir, setting.slice(2));
  else folder = setting;

  let candidate = joinPath(folder, `${base}.${ext}`);
  let n = 1;
  while (await app.vault.adapter.exists(candidate)) {
    candidate = joinPath(folder, `${base} ${n}.${ext}`);
    n++;
  }
  return candidate;
}

function timestamp(): string {
  const d = new Date();
  const p = (n: number, w = 2): string => String(n).padStart(w, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}
