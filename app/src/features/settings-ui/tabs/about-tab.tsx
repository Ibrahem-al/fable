/**
 * About tab — OWNER: W5e settings-theming.
 * Version + credits + an honest scope statement (what Fable v1 does and does
 * NOT include). No telemetry, no accounts — matching Obsidian's stated values.
 */
import type { App } from '@/core/types';
import { SettingItem, SettingsSection } from '../components';

export const FABLE_VERSION = '0.1.0';

export function AboutTab({ app }: { app: App }) {
  return (
    <>
      <SettingsSection>
        <div className="fable-about-hero">
          <div className="fable-about-title">Fable</div>
          <div className="fable-about-tagline u-muted">
            An open re-creation of Obsidian for local Markdown vaults.
          </div>
        </div>
        <SettingItem name="Version" control={<code>{FABLE_VERSION}</code>} />
        <SettingItem name="Current vault" control={<code>{app.vault.name}</code>} />
        <SettingItem
          name="Config folder"
          description="Where per-vault settings live."
          control={<code>{app.vault.configDir}</code>}
        />
      </SettingsSection>

      <SettingsSection heading="Scope">
        <p className="fable-about-copy">
          Fable is file-format compatible with Obsidian: it reads and writes{' '}
          <code>[[wikilinks]]</code>, Obsidian Flavored Markdown, YAML frontmatter, JSON Canvas, and
          the <code>.obsidian/</code> config directory. A real Obsidian vault opens in Fable, and
          Fable’s notes open in Obsidian.
        </p>
        <p className="fable-about-copy">
          <strong>Included in v1:</strong> vault management, the live-preview editor, wikilinks and
          autocomplete, backlinks, tags, full-text search, quick switcher, command palette, graph
          view, canvas, properties, themes and CSS snippets, settings and hotkeys.
        </p>
        <p className="fable-about-copy">
          <strong>Out of scope in v1 (and honest about it):</strong> the third-party community
          plugin and theme marketplaces, and the paid Obsidian Sync and Publish services. Fable is
          not affiliated with or endorsed by Obsidian.
        </p>
      </SettingsSection>

      <SettingsSection heading="Values">
        <p className="fable-about-copy u-muted">
          Yours · Durable · Private · Malleable · Independent. No account, no ads, no telemetry —
          your notes are plain-text files in a folder you control.
        </p>
      </SettingsSection>
    </>
  );
}
