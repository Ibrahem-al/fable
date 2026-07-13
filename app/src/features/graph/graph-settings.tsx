/**
 * Graph settings overlay — OWNER: W5b graph.
 *
 * The four collapsible panels from digest-ui §6.4 (Filters / Groups / Display /
 * Forces) plus the local-graph controls (§6.5). A controlled component: it reads
 * `settings`/`local` and reports edits through `onChange`/`onLocalChange`; the
 * view persists (global) and pushes values into the controller.
 */
import type { ReactElement, ReactNode } from 'react';
import { Icon } from '@/ui/icon';
import {
  DISPLAY_RANGES,
  FORCE_RANGES,
  type ColorGroup,
  type GraphSettings,
  type LocalGraphState,
} from './graph-json';

type GraphMode = 'global' | 'local';

interface Props {
  mode: GraphMode;
  settings: GraphSettings;
  local: LocalGraphState;
  onChange: (s: GraphSettings) => void;
  onLocalChange: (l: LocalGraphState) => void;
  onRestoreDefaults: () => void;
  onClose: () => void;
}

const GROUP_PALETTE = ['#e05252', '#e0a24c', '#d9c04a', '#5bb56e', '#4cc7d4', '#9a7af4'];

export function SettingsOverlay({
  mode,
  settings,
  local,
  onChange,
  onLocalChange,
  onRestoreDefaults,
  onClose,
}: Props): ReactElement {
  const patch = (p: Partial<GraphSettings>): void => onChange({ ...settings, ...p });

  return (
    <div className="fable-graph-overlay" onWheel={(e) => e.stopPropagation()}>
      <div className="fable-graph-overlay-head">
        <span>{mode === 'local' ? 'Local graph' : 'Graph'} settings</span>
        <button className="fable-graph-x" title="Close settings" onClick={onClose}>
          <Icon name="x" size={14} />
        </button>
      </div>

      {mode === 'local' ? (
        <Section title="Local" collapsed={false} onToggle={null}>
          <SliderRow
            label="Depth"
            value={local.depth}
            min={1}
            max={3}
            step={1}
            onChange={(v) => onLocalChange({ ...local, depth: v })}
          />
          <ToggleRow label="Incoming links" value={local.incoming} onChange={(v) => onLocalChange({ ...local, incoming: v })} />
          <ToggleRow label="Outgoing links" value={local.outgoing} onChange={(v) => onLocalChange({ ...local, outgoing: v })} />
        </Section>
      ) : null}

      <Section title="Filters" collapsed={settings.collapseFilter} onToggle={() => patch({ collapseFilter: !settings.collapseFilter })}>
        <div className="fable-graph-field">
          <input
            type="search"
            className="fable-graph-search"
            placeholder="Search files…"
            value={settings.search}
            onChange={(e) => patch({ search: e.target.value })}
          />
        </div>
        <ToggleRow label="Tags" value={settings.showTags} onChange={(v) => patch({ showTags: v })} />
        <ToggleRow label="Attachments" value={settings.showAttachments} onChange={(v) => patch({ showAttachments: v })} />
        <ToggleRow
          label="Existing files only"
          value={settings.hideUnresolved}
          onChange={(v) => patch({ hideUnresolved: v })}
        />
        <ToggleRow label="Orphans" value={settings.showOrphans} onChange={(v) => patch({ showOrphans: v })} />
      </Section>

      <Section
        title="Groups"
        collapsed={settings.collapseColorGroups}
        onToggle={() => patch({ collapseColorGroups: !settings.collapseColorGroups })}
      >
        {settings.colorGroups.map((g, i) => (
          <div className="fable-graph-group-row" key={i}>
            <input
              type="text"
              className="fable-graph-group-query"
              placeholder="query"
              value={g.query}
              onChange={(e) => patch({ colorGroups: replaceAt(settings.colorGroups, i, { ...g, query: e.target.value }) })}
            />
            <input
              type="color"
              className="fable-graph-group-color"
              value={g.color}
              onChange={(e) => patch({ colorGroups: replaceAt(settings.colorGroups, i, { ...g, color: e.target.value }) })}
            />
            <button
              className="fable-graph-group-remove"
              title="Remove group"
              onClick={() => patch({ colorGroups: settings.colorGroups.filter((_, j) => j !== i) })}
            >
              <Icon name="x" size={13} />
            </button>
          </div>
        ))}
        <button
          className="fable-graph-add-group"
          onClick={() =>
            patch({
              colorGroups: [
                ...settings.colorGroups,
                { query: '', color: GROUP_PALETTE[settings.colorGroups.length % GROUP_PALETTE.length]! } as ColorGroup,
              ],
            })
          }
        >
          <Icon name="plus" size={13} /> New group
        </button>
      </Section>

      <Section
        title="Display"
        collapsed={settings.collapseDisplay}
        onToggle={() => patch({ collapseDisplay: !settings.collapseDisplay })}
      >
        <ToggleRow label="Arrows" value={settings.showArrow} onChange={(v) => patch({ showArrow: v })} />
        <SliderRow
          label="Text fade threshold"
          value={settings.textFadeMultiplier}
          {...DISPLAY_RANGES.textFadeMultiplier}
          onChange={(v) => patch({ textFadeMultiplier: v })}
        />
        <SliderRow
          label="Node size"
          value={settings.nodeSizeMultiplier}
          {...DISPLAY_RANGES.nodeSizeMultiplier}
          onChange={(v) => patch({ nodeSizeMultiplier: v })}
        />
        <SliderRow
          label="Link thickness"
          value={settings.lineSizeMultiplier}
          {...DISPLAY_RANGES.lineSizeMultiplier}
          onChange={(v) => patch({ lineSizeMultiplier: v })}
        />
      </Section>

      <Section
        title="Forces"
        collapsed={settings.collapseForces}
        onToggle={() => patch({ collapseForces: !settings.collapseForces })}
      >
        <SliderRow
          label="Center force"
          value={settings.centerStrength}
          {...FORCE_RANGES.centerStrength}
          onChange={(v) => patch({ centerStrength: v })}
        />
        <SliderRow
          label="Repel force"
          value={settings.repelStrength}
          {...FORCE_RANGES.repelStrength}
          onChange={(v) => patch({ repelStrength: v })}
        />
        <SliderRow
          label="Link force"
          value={settings.linkStrength}
          {...FORCE_RANGES.linkStrength}
          onChange={(v) => patch({ linkStrength: v })}
        />
        <SliderRow
          label="Link distance"
          value={settings.linkDistance}
          {...FORCE_RANGES.linkDistance}
          onChange={(v) => patch({ linkDistance: v })}
        />
      </Section>

      <button className="fable-graph-restore" onClick={onRestoreDefaults}>
        Restore default settings
      </button>
    </div>
  );
}

/* -- primitives ------------------------------------------------------------- */

function Section({
  title,
  collapsed,
  onToggle,
  children,
}: {
  title: string;
  collapsed: boolean;
  onToggle: (() => void) | null;
  children: ReactNode;
}): ReactElement {
  return (
    <div className={`fable-graph-section${collapsed ? ' is-collapsed' : ''}`}>
      <button className="fable-graph-section-head" onClick={onToggle ?? undefined} disabled={!onToggle}>
        <Icon name={collapsed ? 'chevron-right' : 'chevron-down'} size={13} />
        <span>{title}</span>
      </button>
      {collapsed ? null : <div className="fable-graph-section-body">{children}</div>}
    </div>
  );
}

function ToggleRow({ label, value, onChange }: { label: string; value: boolean; onChange: (v: boolean) => void }): ReactElement {
  return (
    <label className="fable-graph-row">
      <span className="fable-graph-row-label">{label}</span>
      <span className={`fable-graph-switch${value ? ' is-on' : ''}`} onClick={() => onChange(!value)} role="switch" aria-checked={value}>
        <span className="fable-graph-switch-thumb" />
      </span>
    </label>
  );
}

function SliderRow({
  label,
  value,
  min,
  max,
  step,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (v: number) => void;
}): ReactElement {
  return (
    <label className="fable-graph-row is-slider">
      <span className="fable-graph-row-label">{label}</span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </label>
  );
}

function replaceAt<T>(arr: T[], index: number, value: T): T[] {
  const next = arr.slice();
  next[index] = value;
  return next;
}
