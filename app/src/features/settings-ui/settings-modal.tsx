/**
 * Settings modal shell — OWNER: W5e settings-theming.
 * Left-nav tab layout (Obsidian-style) mounted via app.workspace.openModal.
 * Escape / the scrim close it; every tab reads and writes app.settings.* live.
 */
import { useEffect, useState } from 'react';
import type { ComponentType } from 'react';
import type { App } from '@/core/types';
import { useApp } from '@/ui/app-context';
import { Icon } from '@/ui/icon';
import { popKeyboardScope, pushKeyboardScope } from '@/features/commands/keymap';
import { EditorTab } from './tabs/editor-tab';
import { FilesTab } from './tabs/files-tab';
import { AppearanceTab } from './tabs/appearance-tab';
import { HotkeysTab } from './tabs/hotkeys-tab';
import { CorePluginsTab } from './tabs/core-plugins-tab';
import { AboutTab } from './tabs/about-tab';

interface TabDef {
  id: string;
  name: string;
  icon: string;
  Component: ComponentType<{ app: App }>;
}

const TABS: TabDef[] = [
  { id: 'editor', name: 'Editor', icon: 'square-pen', Component: EditorTab },
  { id: 'files', name: 'Files and links', icon: 'link', Component: FilesTab },
  { id: 'appearance', name: 'Appearance', icon: 'layout-grid', Component: AppearanceTab },
  { id: 'hotkeys', name: 'Hotkeys', icon: 'command', Component: HotkeysTab },
  { id: 'core-plugins', name: 'Core plugins', icon: 'layers', Component: CorePluginsTab },
  { id: 'about', name: 'About', icon: 'book-open', Component: AboutTab },
];

export function SettingsModal({ close, initialTab }: { close: () => void; initialTab?: string }) {
  const app = useApp();
  const [activeId, setActiveId] = useState(initialTab ?? TABS[0]!.id);
  const active = TABS.find((t) => t.id === activeId) ?? TABS[0]!;
  const ActiveTab = active.Component;

  // While Settings owns the screen it captures the keyboard scope, so global
  // command hotkeys (Ctrl+P palette, Ctrl+O switcher, …) are suppressed instead
  // of opening another modal stacked on top (QF-5).
  useEffect(() => {
    pushKeyboardScope();
    return () => popKeyboardScope();
  }, []);

  // Escape closes the modal. Runs in the bubble phase, so the Hotkeys tab's
  // capture-phase rebind listener can intercept Escape first (to cancel a
  // rebind) without also closing the modal.
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        e.preventDefault();
        close();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [close]);

  return (
    <div className="fable-settings" role="dialog" aria-label="Settings" aria-modal="true">
      <nav className="fable-settings-nav">
        <div className="fable-settings-nav-title">Settings</div>
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            className={`fable-settings-tab${t.id === activeId ? ' is-active' : ''}`}
            onClick={() => setActiveId(t.id)}
          >
            <Icon name={t.icon} size={16} />
            <span>{t.name}</span>
          </button>
        ))}
      </nav>
      <section className="fable-settings-panel">
        <header className="fable-settings-panel-header">
          <h2 className="fable-settings-panel-title">{active.name}</h2>
          <button
            type="button"
            className="fable-settings-close"
            aria-label="Close settings"
            onClick={close}
          >
            <Icon name="x" size={18} />
          </button>
        </header>
        <div className="fable-settings-content">
          <ActiveTab app={app} />
        </div>
      </section>
    </div>
  );
}
