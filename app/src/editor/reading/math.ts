/**
 * Math rendering — OWNER: W3b editor. KaTeX is loaded lazily (ARCHITECTURE §1:
 * "katex, lazy-chunk only") so it never enters the initial bundle. The KaTeX CSS
 * ships in the same lazy chunk via the dynamic import below.
 *
 * Every `.math[data-math]` placeholder emitted by md-plugins / the Live Preview
 * MathWidget is upgraded in place. Errors render inline (throwOnError:false).
 */

type KatexModule = {
  default: { render(tex: string, el: HTMLElement, opts: Record<string, unknown>): void };
};

let katexPromise: Promise<KatexModule | null> | null = null;

async function loadKatex(): Promise<KatexModule | null> {
  if (!katexPromise) {
    katexPromise = (async () => {
      try {
        // CSS + engine both land in this lazy chunk.
        await import('katex/dist/katex.min.css');
        return (await import('katex')) as unknown as KatexModule;
      } catch (err) {
        console.warn('[fable] KaTeX unavailable', err);
        return null;
      }
    })();
  }
  return katexPromise;
}

/** Render a single element's `data-math` content (display = block). */
export async function renderMathElement(el: HTMLElement, display: boolean): Promise<void> {
  const tex = el.getAttribute('data-math');
  if (tex == null) return;
  const katex = await loadKatex();
  if (!katex) {
    el.textContent = tex;
    return;
  }
  try {
    el.textContent = '';
    katex.default.render(tex, el, { displayMode: display, throwOnError: false, output: 'html' });
    el.classList.add('is-loaded');
  } catch (err) {
    el.textContent = tex;
    el.classList.add('math-error');
    void err;
  }
}

/** Upgrade all `.math` placeholders inside a container. */
export async function renderMathIn(root: HTMLElement): Promise<void> {
  const nodes = root.querySelectorAll<HTMLElement>('.math[data-math]');
  if (nodes.length === 0) return;
  for (const node of nodes) {
    await renderMathElement(node, node.classList.contains('math-block'));
  }
}
