import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { ActivityIndicator, AppState, Text, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { registerForPush, start, wasPaired } from './lib/api';
import { DrawScreen } from './screens/DrawScreen';
import { PairScreen } from './screens/PairScreen';
import { Button, INK, PAPER, styles } from './screens/ui';

export default function App() {
  const [view, setView] = useState<'loading' | 'offline' | 'pair' | 'draw'>('loading');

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
    if (view === 'draw') registerForPush().catch(() => {}); // the widget's timer still works without it
  }, [view]);

  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      <SafeAreaView style={{ flex: 1, backgroundColor: PAPER }}>
        {view === 'draw' && <DrawScreen onUnpaired={() => setView('pair')} />}
        {view === 'pair' && <PairScreen onPaired={() => setView('draw')} onDeleted={open} />}
        {view === 'loading' && <ActivityIndicator style={{ flex: 1 }} color={INK} />}
        {view === 'offline' && (
          <View style={[styles.screen, { justifyContent: 'center' }]}>
            <Text style={styles.text}>Couldn't reach the server. Check your connection.</Text>
            <Button label="Try again" onPress={open} />
          </View>
        )}
      </SafeAreaView>
    </SafeAreaProvider>
  );
}
