import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient, FunctionsHttpError } from '@supabase/supabase-js';
import { Platform } from 'react-native';
import { connectWidget, pushToken, refreshWidget } from './widget';

const url = process.env.EXPO_PUBLIC_SUPABASE_URL!;
const key = process.env.EXPO_PUBLIC_SUPABASE_KEY!;
const supabase = createClient(url, key, { auth: { storage: AsyncStorage, detectSessionInUrl: false } });

async function rpc<T>(name: string, args?: object): Promise<T> {
  const { data, error } = await supabase.rpc(name, args);
  if (error) throw new Error(error.message);
  return data;
}

/** Signs in (silently, no account) and says whether this phone is paired. Throws when offline. */
export async function start() {
  const { data, error } = await supabase.auth.getSession();
  if (error) throw error; // never fall through to a new identity: that would lose the pairing
  if (!data.session) {
    const signIn = await supabase.auth.signInAnonymously();
    if (signIn.error) throw signIn.error;
    await AsyncStorage.removeItem('widgetKey');
  }
  if (Platform.OS === 'web' && location.hash.length > 1) {
    // A private link: this browser now acts as the phone the link was made for.
    await rpc('use_web_link', { key: location.hash.slice(1) });
    history.replaceState(null, '', location.pathname);
  }
  if (!(await AsyncStorage.getItem('widgetKey'))) {
    const widgetKey = await rpc<string>('new_widget_key');
    connectWidget(url, key, widgetKey);
    await AsyncStorage.setItem('widgetKey', widgetKey);
  }
  refreshWidget();
  return isPaired();
}

export async function isPaired() {
  const paired = await rpc<boolean>('is_paired');
  await AsyncStorage.setItem('paired', String(paired));
  return paired;
}

/** Last known answer, so drawing still works with no signal. */
export const wasPaired = async () => (await AsyncStorage.getItem('paired')) === 'true';

export async function registerForPush() {
  const token = await pushToken();
  if (token) await rpc('set_push_token', { token });
}

/** iPhone: new drawings are announced on this ntfy topic. Returns the topic to subscribe to in the ntfy app. */
export async function announceOnNtfy() {
  const { data } = await supabase.auth.getSession();
  // Topics are public to anyone who knows the name, so it is the unguessable user ID, and drawings never go there.
  const topic = `doodle-${data.session!.user.id}`;
  await rpc('set_push_token', { token: `ntfy:${topic}` });
  return topic;
}

export const createCode = () => rpc<string>('create_code');
export const redeemCode = (code: string) => rpc<'ok' | 'wrong' | 'locked'>('redeem_code', { code });

export async function unpair() {
  await rpc('unpair');
  await AsyncStorage.setItem('paired', 'false');
  refreshWidget();
}

export async function deleteMyData() {
  await rpc('delete_me');
  await supabase.auth.signOut({ scope: 'local' });
  await AsyncStorage.clear();
  refreshWidget();
}

/** A random earlier drawing from the partner, or null when there are none yet. */
export const oldDrawing = () => rpc<{ png: string; sent_at: number } | null>('old_drawing');

export async function sendDrawing(png: string) {
  const { data, error } = await supabase.functions.invoke('super-endpoint', { body: { png } });
  if (error instanceof FunctionsHttpError) {
    const body = await error.context.json().catch(() => null);
    throw new Error(body?.error ?? error.message);
  }
  if (error) throw error;
  if (data.ntfy) {
    // Not awaited: the drawing is already delivered, and the widget's timer still works without this.
    fetch('https://ntfy.sh', {
      method: 'POST',
      body: JSON.stringify({ topic: data.ntfy, title: 'New doodle', message: 'Tap to open', click: 'doodlepair://' }),
    }).catch(() => {});
  }
}
