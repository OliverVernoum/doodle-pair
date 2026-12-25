import { Mali_500Medium } from '@expo-google-fonts/mali/500Medium';
import { Mali_700Bold } from '@expo-google-fonts/mali/700Bold';
import { useFonts } from 'expo-font';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { ActivityIndicator, AppState, Text, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { registerForPush, start, wasPaired } from './lib/api';
import { refreshWidget } from './lib/widget';
import { DrawScreen } from './screens/DrawScreen';
import { PairScreen } from './screens/PairScreen';
import { BLUSH, Button, PETAL, ROSE, styles } from './screens/ui';

export default function App() {
  const [view, setView] = useState<'loading' | 'offline' | 'pair' | 'draw'>('loading');
  const [fontsLoaded, fontError] = useFonts({ Mali_500Medium, Mali_700Bold });

  const open = async () => {
    try {
      setView((await start()) ? 'draw' : 'pair');
    } catch {
      setView((await wasPaired()) ? 'draw' : 'offline');
    }
  };

  useEffect(() => {
    open();
    // Coming back to the app refreshes the widget and notices if the partner unpaired.
    const listener = AppState.addEventListener('change', (state) => state === 'active' && open());
    return () => listener.remove();
  }, []);

  useEffect(() => {
    if (view !== 'draw') return;
    refreshWidget(); // just paired: it still says "Pair to start"
    registerForPush().catch(() => {}); // the widget's timer still works without it
  }, [view]);

  if (!fontsLoaded && !fontError) return null; // on an error, carry on in the system font

  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      {/* The pairing screen's pink band runs up behind the status bar, but not down behind the home bar. */}
      <SafeAreaView edges={['top', 'left', 'right']} style={{ flex: 1, backgroundColor: view === 'pair' ? PETAL : BLUSH }}>
        <SafeAreaView edges={['bottom']} style={{ flex: 1, backgroundColor: BLUSH }}>
          {view === 'draw' && <DrawScreen onUnpaired={() => setView('pair')} />}
          {view === 'pair' && <PairScreen onPaired={() => setView('draw')} onDeleted={open} />}
          {view === 'loading' && <ActivityIndicator style={{ flex: 1 }} color={ROSE} />}
          {view === 'offline' && (
            <View style={[styles.screen, { justifyContent: 'center' }]}>
              <Text style={styles.text}>Couldn't reach the server. Check your connection.</Text>
              <Button label="Try again" onPress={open} />
            </View>
          )}
        </SafeAreaView>
      </SafeAreaView>
    </SafeAreaProvider>
  );
}
