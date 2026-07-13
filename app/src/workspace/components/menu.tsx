/**
 * Context menu layer — OWNER: W3c workspace-shell.
 * A single popup menu driven by the workspace store (tabs, file explorer and
 * view headers all open it). Positioned at the click point, clamped to the
 * viewport, dismissed on outside-click / Escape / item selection.
 */
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Icon } from '@/ui/icon';
import type { MenuItem } from '../workspace-store';
import { useWorkspaceStore } from '../workspace-store';

/** Open the context menu at a mouse event's location. */
export function menuFromEvent(e: { clientX: number; clientY: number }, items: MenuItem[]): void {
  useWorkspaceStore.getState().openMenu({ x: e.clientX, y: e.clientY, items });
}

export function ContextMenuLayer() {
  const menu = useWorkspaceStore((s) => s.menu);
  const closeMenu = useWorkspaceStore((s) => s.closeMenu);
  const ref = useRef<HTMLDivElement | null>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);

  // Clamp to viewport once the menu has measured itself.
  useLayoutEffect(() => {
    if (!menu || !ref.current) {
      setPos(null);
      return;
    }
    const rect = ref.current.getBoundingClientRect();
    const left = Math.min(menu.x, window.innerWidth - rect.width - 8);
    const top = Math.min(menu.y, window.innerHeight - rect.height - 8);
    setPos({ left: Math.max(4, left), top: Math.max(4, top) });
  }, [menu]);

  useEffect(() => {
    if (!menu) return;
    const onDown = (e: MouseEvent): void => {
      if (ref.current && !ref.current.contains(e.target as Node)) closeMenu();
    };
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') closeMenu();
    };
    // Defer to skip the opening click.
    const id = window.setTimeout(() => {
      window.addEventListener('mousedown', onDown, true);
      window.addEventListener('contextmenu', onDown, true);
      window.addEventListener('keydown', onKey, true);
    }, 0);
    return () => {
      window.clearTimeout(id);
      window.removeEventListener('mousedown', onDown, true);
      window.removeEventListener('contextmenu', onDown, true);
      window.removeEventListener('keydown', onKey, true);
    };
  }, [menu, closeMenu]);

  if (!menu) return null;
  return (
    <div
      ref={ref}
      className="fable-menu"
      style={{ left: pos?.left ?? menu.x, top: pos?.top ?? menu.y, visibility: pos ? 'visible' : 'hidden' }}
      role="menu"
    >
      {menu.items.map((item, i) =>
        item.separator ? (
          <div key={i} className="fable-menu-sep" role="separator" />
        ) : (
          <button
            key={i}
            type="button"
            role="menuitem"
            className={`fable-menu-item${item.danger ? ' is-danger' : ''}${item.disabled ? ' is-disabled' : ''}`}
            disabled={item.disabled}
            onClick={() => {
              closeMenu();
              item.onClick?.();
            }}
          >
            <span className="fable-menu-icon">
              {item.iconNode ?? (item.icon ? <Icon name={item.icon} size={15} /> : null)}
            </span>
            <span className="fable-menu-label">{item.label}</span>
            {item.checked ? <span className="fable-menu-check">✓</span> : null}
          </button>
        ),
      )}
    </div>
  );
}
