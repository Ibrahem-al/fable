/**
 * Reading surface — OWNER: W3b editor. Thin React wrapper that renders markdown
 * through app.renderer (the shared OFM pipeline). Used by markdown-view's
 * Reading mode and reusable by any feature that wants rendered OFM.
 */
import { useEffect, useRef } from 'react';
import type { VaultPath } from '@/core/types';
import { useApp } from '@/ui/app-context';

export function ReadingSurface({
  markdown,
  sourcePath,
  className,
  onAfterRender,
}: {
  markdown: string;
  sourcePath: VaultPath;
  className?: string;
  /** Called with the rendered container after each successful render (W6: lets
   *  the host apply a precise eState scroll once the DOM exists). */
  onAfterRender?: (el: HTMLDivElement) => void;
}) {
  const app = useApp();
  const ref = useRef<HTMLDivElement | null>(null);
  const afterRef = useRef(onAfterRender);
  afterRef.current = onAfterRender;

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let disposed = false;
    void app.renderer
      .render(markdown, el, sourcePath)
      .then(() => {
        if (!disposed) afterRef.current?.(el);
      })
      .catch((err) => {
        if (!disposed) console.error('[fable] render failed', sourcePath, err);
      });
    return () => {
      disposed = true;
      el.innerHTML = '';
    };
  }, [app, markdown, sourcePath]);

  return <div ref={ref} className={`markdown-preview-sizer markdown-rendered${className ? ' ' + className : ''}`} />;
}
