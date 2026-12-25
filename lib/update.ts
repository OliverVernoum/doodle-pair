import { nativeBuildVersion } from 'expo-application';
import { Platform } from 'react-native';
import { isNewer } from './version';

// Set only in builds made by GitHub, as "owner/name". Other builds never look for updates.
const repo = process.env.EXPO_PUBLIC_UPDATE_REPO;

/** Where to download a newer Android build, or null. iPhone updates come through AltStore. */
export async function findUpdate() {
  if (Platform.OS !== 'android' || !repo) return null;
  const reply = await fetch(`https://api.github.com/repos/${repo}/releases/latest`);
  if (!reply.ok) return null;
  const { tag_name } = await reply.json();
  return isNewer(tag_name, nativeBuildVersion) ? `https://github.com/${repo}/releases/download/${tag_name}/doodle-pair.apk` : null;
}
