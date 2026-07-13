/**
 * Recognized attachment types — OWNER: W3b editor (digest-core §1.3).
 * Used by embed rendering to decide image vs note vs other media.
 */
const IMAGE = new Set(['avif', 'bmp', 'gif', 'jpeg', 'jpg', 'png', 'svg', 'webp']);
const AUDIO = new Set(['flac', 'm4a', 'mp3', 'ogg', 'wav', 'webm', '3gp']);
const VIDEO = new Set(['mkv', 'mov', 'mp4', 'ogv', 'webm']);

function ext(path: string): string {
  const clean = path.split('#')[0] ?? path;
  const name = clean.split('/').pop() ?? clean;
  const i = name.lastIndexOf('.');
  return i <= 0 ? '' : name.slice(i + 1).toLowerCase();
}

export function isImagePath(path: string): boolean {
  return IMAGE.has(ext(path));
}
export function isAudioPath(path: string): boolean {
  return AUDIO.has(ext(path));
}
export function isVideoPath(path: string): boolean {
  return VIDEO.has(ext(path));
}
export function isPdfPath(path: string): boolean {
  return ext(path) === 'pdf';
}
export function isMediaPath(path: string): boolean {
  return isImagePath(path) || isAudioPath(path) || isVideoPath(path) || isPdfPath(path);
}
