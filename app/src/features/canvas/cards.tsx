/**
 * Canvas node rendering — OWNER: W5d canvas.
 *  - text  : Markdown rendered read-only via app.renderer; double-click edits
 *            in a plain textarea (no CM6 seam is exposed to features; choice
 *            documented in MODULES verify + the report), re-rendered on blur.
 *  - file  : the vault file embedded read-only through the shared renderer
 *            (`![[path#subpath]]`) with a header that opens the file on click.
 *  - link  : a static URL card (title = hostname, clickable link) — no live
 *            iframe, per the mandate.
 *  - group : a labelled container drawn behind its member cards.
 * Selection outline, 8 resize handles, and 4 edge-creation ports are drawn as
 * counter-scaled chrome so they stay a constant size on screen.
 */
import { useEffect, useRef } from 'react';
import { ExternalLink, Globe } from 'lucide-react';
import type { App, VaultPath } from '@/core/types';
import { useApp } from '@/ui/app-context';
import { canvasColorToCss } from './canvas-format';
import type { CanvasNode } from './canvas-format';
import { SIDES } from './board';
import type { Handle, Side } from './board';

const HANDLES: Handle[] = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];

export interface NodeCallbacks {
  onPointerDown: (id: string, e: React.PointerEvent) => void;
  onDoubleClick: (id: string, e: React.MouseEvent) => void;
  onHandleDown: (id: string, handle: Handle, e: React.PointerEvent) => void;
  onPortDown: (id: string, side: Side, e: React.PointerEvent) => void;
  onCommitText: (id: string, value: string) => void;
  onOpenFile: (path: VaultPath, subpath: string | undefined, e: React.MouseEvent) => void;
}

export function NodeView({
  node,
  scale,
  sourcePath,
  selected,
  showHandles,
  editing,
  cb,
}: {
  node: CanvasNode;
  scale: number;
  sourcePath: VaultPath;
  selected: boolean;
  showHandles: boolean;
  editing: boolean;
  cb: NodeCallbacks;
}) {
  const color = canvasColorToCss(node.color);
  const style: React.CSSProperties = {
    left: node.x,
    top: node.y,
    width: node.width,
    height: node.height,
  };
  if (color) (style as Record<string, string>)['--node-color'] = color;

  return (
    <div
      className={`canvas-node canvas-node-${node.type}${selected ? ' is-selected' : ''}${color ? ' is-colored' : ''}`}
      style={style}
      data-node-id={node.id}
      onPointerDown={(e) => cb.onPointerDown(node.id, e)}
      onDoubleClick={(e) => cb.onDoubleClick(node.id, e)}
    >
      <div className="canvas-node-content">
        <NodeBody node={node} sourcePath={sourcePath} editing={editing} cb={cb} />
      </div>

      {/* edge-creation ports (constant screen size) */}
      {node.type !== 'group' && (
        <div className="canvas-ports" aria-hidden>
          {SIDES.map((side) => (
            <div
              key={side}
              className={`canvas-port canvas-port-${side}`}
              style={{ transform: `translate(-50%, -50%) scale(${1 / scale})` }}
              onPointerDown={(e) => {
                e.stopPropagation();
                cb.onPortDown(node.id, side, e);
              }}
            />
          ))}
        </div>
      )}

      {/* resize handles for a single selected node */}
      {showHandles && (
        <div className="canvas-handles" aria-hidden>
          {HANDLES.map((h) => (
            <div
              key={h}
              className={`canvas-handle canvas-handle-${h}`}
              style={{ transform: `translate(-50%, -50%) scale(${1 / scale})` }}
              onPointerDown={(e) => {
                e.stopPropagation();
                cb.onHandleDown(node.id, h, e);
              }}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function NodeBody({
  node,
  sourcePath,
  editing,
  cb,
}: {
  node: CanvasNode;
  sourcePath: VaultPath;
  editing: boolean;
  cb: NodeCallbacks;
}) {
  const app = useApp();
  switch (node.type) {
    case 'text':
      return editing ? (
        <TextEditor
          initial={node.text}
          onCommit={(v) => cb.onCommitText(node.id, v)}
        />
      ) : (
        <RenderedMarkdown markdown={node.text || '_Empty note_'} sourcePath={sourcePath} className="canvas-text-content" />
      );
    case 'file':
      return <FileBody node={node} app={app} cb={cb} />;
    case 'link':
      return <LinkBody url={node.url} />;
    case 'group':
      return editing ? (
        <GroupLabelEditor initial={node.label ?? ''} onCommit={(v) => cb.onCommitText(node.id, v)} />
      ) : node.label ? (
        <div className="canvas-group-label">{node.label}</div>
      ) : null;
  }
}

/* -- text ------------------------------------------------------------------- */

function RenderedMarkdown({
  markdown,
  sourcePath,
  className,
}: {
  markdown: string;
  sourcePath: VaultPath;
  className?: string;
}) {
  const app = useApp();
  const ref = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    void app.renderer.render(markdown, el, sourcePath).catch((err) => {
      console.error('[fable] canvas render failed', err);
    });
    return () => {
      el.innerHTML = '';
    };
  }, [app, markdown, sourcePath]);
  return <div ref={ref} className={`markdown-rendered${className ? ' ' + className : ''}`} />;
}

function TextEditor({ initial, onCommit }: { initial: string; onCommit: (v: string) => void }) {
  const ref = useRef<HTMLTextAreaElement | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.focus();
    el.setSelectionRange(el.value.length, el.value.length);
  }, []);
  return (
    <textarea
      ref={ref}
      className="canvas-text-editor"
      defaultValue={initial}
      spellCheck={false}
      onPointerDown={(e) => e.stopPropagation()}
      onBlur={(e) => onCommit(e.currentTarget.value)}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.currentTarget.value = initial;
          e.currentTarget.blur();
        }
        // Cmd/Ctrl+Enter commits; plain Enter inserts a newline (multi-line notes).
        if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) e.currentTarget.blur();
      }}
    />
  );
}

/* -- file ------------------------------------------------------------------- */

function FileBody({ node, app, cb }: { node: CanvasNode; app: App; cb: NodeCallbacks }) {
  const file = node.type === 'file' ? node.file : '';
  const subpath = node.type === 'file' ? node.subpath : undefined;
  const resolved = app.vault.getFileByPath(file);
  const name = resolved?.basename ?? file.replace(/\.[^./]+$/, '');
  const embed = `![[${file}${subpath ?? ''}]]`;
  return (
    <div className="canvas-file-card">
      <div
        className="canvas-file-header"
        title={`Open ${file}`}
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => cb.onOpenFile(file, subpath, e)}
      >
        <span className="canvas-file-name">
          {name}
          {subpath ? <span className="canvas-file-subpath"> {subpath}</span> : null}
        </span>
        <ExternalLink className="canvas-file-open" size={14} strokeWidth={1.75} />
      </div>
      <div className="canvas-file-body">
        <RenderedMarkdown markdown={embed} sourcePath={file || node.id} className="canvas-file-embed" />
      </div>
    </div>
  );
}

/* -- link ------------------------------------------------------------------- */

function LinkBody({ url }: { url: string }) {
  let host = url;
  try {
    host = new URL(url).hostname.replace(/^www\./, '');
  } catch {
    /* keep raw */
  }
  return (
    <div className="canvas-link-card">
      <div className="canvas-link-header">
        <Globe size={14} strokeWidth={1.75} />
        <span className="canvas-link-host">{host}</span>
      </div>
      <a
        className="canvas-link-url"
        href={url}
        target="_blank"
        rel="noopener noreferrer"
        onPointerDown={(e) => e.stopPropagation()}
      >
        {url}
      </a>
    </div>
  );
}

/* -- group ------------------------------------------------------------------ */

function GroupLabelEditor({ initial, onCommit }: { initial: string; onCommit: (v: string) => void }) {
  const ref = useRef<HTMLInputElement | null>(null);
  useEffect(() => {
    ref.current?.focus();
    ref.current?.select();
  }, []);
  return (
    <input
      ref={ref}
      className="canvas-group-label is-editing"
      defaultValue={initial}
      onPointerDown={(e) => e.stopPropagation()}
      onBlur={(e) => onCommit(e.currentTarget.value)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur();
        if (e.key === 'Escape') {
          e.currentTarget.value = initial;
          e.currentTarget.blur();
        }
      }}
    />
  );
}
