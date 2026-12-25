import { ExtensionStorage } from '@bacons/apple-targets';
import { requireOptionalNativeModule } from 'expo';
import { applicationId } from 'expo-application';
import { PermissionsAndroid, Platform } from 'react-native';

type AndroidWidget = {
  connect(url: string, apiKey: string, widgetKey: string): void;
  refresh(): void;
  pushToken(): Promise<string | null>;
};
const android = requireOptionalNativeModule<AndroidWidget>('DoodleWidget');

/** Gives the widget what it needs to fetch drawings on its own. */
export function connectWidget(url: string, apiKey: string, widgetKey: string) {
  android?.connect(url, apiKey, widgetKey);
  if (Platform.OS === 'ios') {
    // The installed ID, not the one in .env: AltStore renames the app and its group when it signs them.
    const shared = new ExtensionStorage(`group.${applicationId}`);
    shared.set('url', url);
    shared.set('apiKey', apiKey);
    shared.set('widgetKey', widgetKey);
  }
}

export function refreshWidget() {
  android?.refresh();
  if (Platform.OS === 'ios') ExtensionStorage.reloadWidget();
}

/** Android only: iPhone push needs the paid Apple account. */
export async function pushToken() {
  if (!android) return null;
  if (Number(Platform.Version) >= 33) {
    await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS);
  }
  return android.pushToken();
}
