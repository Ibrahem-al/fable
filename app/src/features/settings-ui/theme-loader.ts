/**
 * Theme + snippet DOM orchestration — OWNER: W5e settings-theming.
 *
 * Registers ONE appearance hook (the sanctioned seam in
 * core/settings/settings-store.ts — do NOT edit core directly) that layers, on
 * top of the core's scheme / accent / font application:
 *   - the active theme's theme.css              -> <style data-fable-theme>
 *   - enabled CSS snippets in load order        -> <style data-fable-snippet="name">
 *
 * File contents are cached in module state; the hook reconciles the DOM
 * synchronously from that cache, and async (re)loads refresh the cache then
 * reconcile again. Re-initializing (a vault switch re-runs the module's
 * register entry) tears the previous binding down first, so nothing leaks.
 *
 * All DOM access is guarded (`hasDom`) so the module is import-safe in the
 * node test env; the pure ordering logic lives in snippets.ts.
 */
import type { App, AppearanceSettings } from '@/core/types';
import { registerAppearanceHook } from '@/core/settings/settings-store';
import {
  computeSnippetStyles,
  listSnippetNames,
  listThemeNames,
  readSnippet,
  readTheme,
} from './snippets';

const SNIPPET_ATTR = 'data-fable-snippet';
const THEME_ATTR = 'data-fable-theme';

let snippetContents = new Map<string, string>();
let themeContents = new Map<string, string>();
let unhook: (() => void) | null = null;

function hasDom(): boolean {
  return typeof document !== 'undefined';
}

/** (Re)initialize theming for `app`. Idempotent across vault switches. */
export function initTheming(app: App): void {
  if (unhook) {
    unhook();
    unhook = null;
  }
  clearInjected();
  snippetContents = new Map();
  themeContents = new Map();

  unhook = registerAppearanceHook((appearance) => reconcile(appearance));
  // Core already applied scheme/accent/fonts before we hooked; reconcile now
  // (cache is empty, so nothing extra yet) then fill the cache and reconcile.
  reconcile(app.settings.appearance);
  void refreshAll(app);
}

/** Re-scan snippet + theme files, refresh the cache, reconcile. */
export async function refreshAll(app: App): Promise<void> {
  await Promise.all([refreshSnippets(app), refreshThemes(app)]);
  reconcile(app.settings.appearance);
}

async function refreshSnippets(app: App): Promise<void> {
  const names = await listSnippetNames(app);
  const next = new Map<string, string>();
  await Promise.all(
    names.map(async (name) => {
      try {
        next.set(name, await readSnippet(app, name));
      } catch {
        /* unreadable snippet — skip */
      }
    }),
  );
  snippetContents = next;
}

async function refreshThemes(app: App): Promise<void> {
  const names = await listThemeNames(app);
  const next = new Map<string, string>();
  await Promise.all(
    names.map(async (name) => {
      try {
        next.set(name, await readTheme(app, name));
      } catch {
        /* theme folder without a theme.css — skip */
      }
    }),
  );
  themeContents = next;
}

/** Snippet names currently cached (for the Appearance tab list). */
export function knownSnippetNames(): string[] {
  return [...snippetContents.keys()].sort((a, b) => a.localeCompare(b));
}

/** Theme names currently cached (installed themes beyond the built-in default). */
export function knownThemeNames(): string[] {
  return [...themeContents.keys()].sort((a, b) => a.localeCompare(b));
}

function reconcile(appearance: AppearanceSettings): void {
  if (!hasDom()) return;
  applyTheme(appearance.cssTheme);
  applySnippets(appearance.enabledCssSnippets);
}

function applyTheme(themeName: string): void {
  const head = document.head;
  const existing = head.querySelector(`style[${THEME_ATTR}]`);
  const css = themeName ? themeContents.get(themeName) : undefined;
  if (!themeName || css === undefined) {
    existing?.remove();
    return;
  }
  const el = (existing as HTMLStyleElement | null) ?? document.createElement('style');
  el.setAttribute(THEME_ATTR, themeName);
  if (el.textContent !== css) el.textContent = css;
  if (!existing) head.appendChild(el);
}

function applySnippets(enabled: string[]): void {
  const head = document.head;
  // Remove all snippet styles, then re-append in load order — the simplest way
  // to guarantee the cascade order matches `enabled` exactly.
  head.querySelectorAll(`style[${SNIPPET_ATTR}]`).forEach((el) => el.remove());
  for (const { name, css } of computeSnippetStyles(enabled, snippetContents)) {
    const el = document.createElement('style');
    el.setAttribute(SNIPPET_ATTR, name);
    el.textContent = css;
    head.appendChild(el);
  }
}

function clearInjected(): void {
  if (!hasDom()) return;
  document.head
    .querySelectorAll(`style[${SNIPPET_ATTR}],style[${THEME_ATTR}]`)
    .forEach((el) => el.remove());
}
