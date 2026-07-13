/**
 * Ribbon — OWNER: W3c workspace-shell (digest-ui §1.2).
 * The far-left icon strip. Data-driven from the ribbon-action registry
 * (addRibbonAction); an action is shown only when its command is registered, so
 * the strip honestly reflects which features are actually installed.
 */
import { useApp } from '@/ui/app-context';
import { Icon } from '@/ui/icon';
import { useWorkspaceStore } from '../workspace-store';

export function Ribbon() {
  const app = useApp();
  const actions = useWorkspaceStore((s) => s.ribbonActions);
  const top = actions.filter((a) => a.slot !== 'bottom' && app.commands.get(a.command));

  return (
    <nav className="fable-ribbon" aria-label="Ribbon">
      <div className="fable-ribbon-top">
        {top.map((a) => (
          <button
            key={a.id}
            className="fable-ribbon-btn"
            title={a.title}
            onClick={() => void app.commands.execute(a.command)}
          >
            <Icon name={a.icon} size={18} />
          </button>
        ))}
      </div>
      <div className="fable-ribbon-bottom">
        <button
          className="fable-ribbon-btn"
          title="Toggle light/dark"
          onClick={() => void app.commands.execute('theme:toggle-color-scheme')}
        >
          <Icon name="layers" size={18} />
        </button>
        <button
          className="fable-ribbon-btn"
          title="Settings"
          onClick={() => void app.commands.execute('app:open-settings')}
        >
          <Icon name="settings" size={18} />
        </button>
      </div>
    </nav>
  );
}
