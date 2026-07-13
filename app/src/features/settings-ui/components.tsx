/**
 * Reusable settings controls — OWNER: W5e settings-theming.
 * Obsidian-style setting rows (name + description on the left, control on the
 * right) built entirely from the integrator's design tokens.
 */
import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import type { App } from '@/core/types';

/** Force a re-render whenever any settings slice changes (live reflection). */
export function useSettingsTick(app: App): void {
  const [, setTick] = useState(0);
  useEffect(() => app.settings.on('change', () => setTick((n) => n + 1)), [app]);
}

export function SettingsSection({ heading, children }: { heading?: ReactNode; children: ReactNode }) {
  return (
    <div className="fable-settings-section">
      {heading ? <div className="fable-settings-heading">{heading}</div> : null}
      {children}
    </div>
  );
}

export function SettingItem({
  name,
  description,
  control,
  vertical,
}: {
  name: ReactNode;
  description?: ReactNode;
  control?: ReactNode;
  vertical?: boolean;
}) {
  return (
    <div className={`fable-setting-item${vertical ? ' is-vertical' : ''}`}>
      <div className="fable-setting-info">
        <div className="fable-setting-name">{name}</div>
        {description ? <div className="fable-setting-desc">{description}</div> : null}
      </div>
      {control !== undefined ? <div className="fable-setting-control">{control}</div> : null}
    </div>
  );
}

export function Toggle({
  value,
  onChange,
  ariaLabel,
}: {
  value: boolean;
  onChange: (v: boolean) => void;
  ariaLabel?: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={value}
      aria-label={ariaLabel}
      className={`fable-toggle${value ? ' is-enabled' : ''}`}
      onClick={() => onChange(!value)}
    >
      <span className="fable-toggle-thumb" />
    </button>
  );
}

export function Dropdown<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: ReadonlyArray<{ value: T; label: string }>;
  onChange: (v: T) => void;
}) {
  return (
    <select
      className="fable-dropdown"
      value={value}
      onChange={(e) => onChange(e.target.value as T)}
    >
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  );
}

/** Text input that commits on a debounce (and immediately on blur/Enter). */
export function DebouncedTextInput({
  value,
  onCommit,
  placeholder,
  delay = 400,
  monospace,
}: {
  value: string;
  onCommit: (v: string) => void;
  placeholder?: string;
  delay?: number;
  monospace?: boolean;
}) {
  const [local, setLocal] = useState(value);
  const external = useRef(value);
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => {
    if (value !== external.current) {
      external.current = value;
      setLocal(value);
    }
  }, [value]);

  const schedule = (v: string): void => {
    setLocal(v);
    external.current = v;
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => onCommit(v), delay);
  };
  const flush = (v: string): void => {
    if (timer.current) window.clearTimeout(timer.current);
    onCommit(v);
  };

  return (
    <input
      type="text"
      className={`fable-text-input${monospace ? ' is-mono' : ''}`}
      value={local}
      placeholder={placeholder}
      onChange={(e) => schedule(e.target.value)}
      onBlur={(e) => flush(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') flush((e.target as HTMLInputElement).value);
      }}
    />
  );
}

/** Numeric stepper with clamp + debounced commit. */
export function NumberField({
  value,
  onCommit,
  min,
  max,
  step = 1,
  suffix,
}: {
  value: number;
  onCommit: (v: number) => void;
  min: number;
  max: number;
  step?: number;
  suffix?: string;
}) {
  // Local optimistic value so rapid clicks stack even before the async
  // settings write round-trips back into `value`.
  const [local, setLocal] = useState(value);
  const external = useRef(value);
  useEffect(() => {
    if (value !== external.current) {
      external.current = value;
      setLocal(value);
    }
  }, [value]);

  const clamp = (n: number): number => Math.max(min, Math.min(max, n));
  const bump = (delta: number): void => {
    setLocal((cur) => {
      const next = clamp(cur + delta);
      external.current = next;
      onCommit(next);
      return next;
    });
  };

  return (
    <div className="fable-number-field">
      <button type="button" className="fable-number-btn" aria-label="Decrease" onClick={() => bump(-step)}>
        −
      </button>
      <span className="fable-number-value">
        {local}
        {suffix ? <span className="fable-number-suffix">{suffix}</span> : null}
      </span>
      <button type="button" className="fable-number-btn" aria-label="Increase" onClick={() => bump(step)}>
        +
      </button>
    </div>
  );
}

export function TextButton({
  label,
  onClick,
  cta,
  warning,
}: {
  label: ReactNode;
  onClick: () => void;
  cta?: boolean;
  warning?: boolean;
}) {
  return (
    <button
      type="button"
      className={`fable-settings-button${cta ? ' mod-cta' : ''}${warning ? ' mod-warning' : ''}`}
      onClick={onClick}
    >
      {label}
    </button>
  );
}
