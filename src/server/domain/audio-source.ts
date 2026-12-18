/** Public-domain BSB "david" recording used as the remote fallback (ADR-0009, Amendment 1). */
export const BSB_AUDIO_BASE_URL = "https://openbible.com/audio/david/";

const ORIGIN = "https://openbible.com";
const PATH_PREFIX = "/audio/david/";

/** Builds the provider URL for a chapter file; throws unless it stays on the expected origin and path. */
export function remoteAudioUrl(file: string): string {
  const url = new URL(BSB_AUDIO_BASE_URL + file);
  if (/[/\\:?#%]/.test(file) || url.origin !== ORIGIN || url.pathname !== PATH_PREFIX + file) {
    throw new Error(`Unsafe audio file name: ${file}`);
  }
  return url.href;
}
