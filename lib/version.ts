/** Release tags look like "build-12", and 12 is also that build's Android version code. */
export function isNewer(tag: unknown, installed: string | null) {
  const latest = /^build-(\d+)$/.exec(String(tag));
  return !!latest && !!installed && Number(latest[1]) > Number(installed);
}
