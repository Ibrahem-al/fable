/**
 * Pointer drag helper — OWNER: W3c workspace-shell.
 * Imperative (not React-effect) so it self-cleans: listeners are attached on
 * pointerdown and removed on pointerup regardless of re-renders — StrictMode
 * safe because nothing is registered at mount time.
 */
export function startDrag(
  e: { clientX: number; clientY: number; preventDefault: () => void },
  onMove: (dx: number, dy: number) => void,
  onEnd?: () => void,
): void {
  e.preventDefault();
  const startX = e.clientX;
  const startY = e.clientY;
  const move = (ev: PointerEvent): void => onMove(ev.clientX - startX, ev.clientY - startY);
  const up = (): void => {
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', up);
    document.body.classList.remove('is-resizing');
    onEnd?.();
  };
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', up);
  document.body.classList.add('is-resizing');
}
