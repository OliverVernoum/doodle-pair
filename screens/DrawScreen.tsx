import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useRef, useState } from 'react';
import { GestureResponderEvent, PanResponder, PixelRatio, Platform, Pressable, ScrollView, Text, View } from 'react-native';
import Svg, { Path, Rect } from 'react-native-svg';
import { sendDrawing, unpair } from '../lib/api';
import { BRUSHES, INKS, SIZE, Stroke, toCanvas, toPath } from '../lib/strokes';
import { Button, INK, PAPER, styles } from './ui';

// iPhone export sizes are in points, so they come out multiplied by the screen scale.
const EXPORT = Platform.OS === 'ios' ? Math.floor(SIZE / PixelRatio.get()) : SIZE;

const UNSENT = 'Saved. Not sent yet.';

export function DrawScreen(props: { onUnpaired: () => void }) {
  const [strokes, setStrokes] = useState<Stroke[]>([]);
  const [ink, setInk] = useState(INKS.Black);
  const [width, setWidth] = useState(BRUSHES.Medium);
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [side, setSide] = useState(0);
  const [cleared, setCleared] = useState<Stroke[]>([]);
  const svg = useRef<Svg>(null);

  // The gesture handlers are made once, so they read the current brush from here.
  const now = useRef({ ink, width, side, strokes });
  now.current = { ink, width, side, strokes };

  const save = (next: Stroke[], unsent = false) =>
    AsyncStorage.setItem('draft', JSON.stringify({ strokes: next, unsent }));

  useEffect(() => {
    AsyncStorage.getItem('draft').then((saved) => {
      if (!saved) return;
      const draft = JSON.parse(saved);
      setStrokes((drawn) => (drawn.length ? drawn : draft.strokes));
      if (draft.unsent) setMessage(UNSENT);
    });
  }, []);

  const draw = (next: Stroke[]) => {
    now.current.strokes = next; // several touches can land before the next render
    setStrokes(next);
  };
  const extend = ({ nativeEvent: e }: GestureResponderEvent) => {
    const { strokes, side } = now.current;
    const last = strokes[strokes.length - 1];
    draw([...strokes.slice(0, -1), { ...last, points: [...last.points, ...toCanvas(e.locationX, e.locationY, side)] }]);
  };

  const pan = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: ({ nativeEvent: e }) => {
        const { ink, width, side, strokes } = now.current;
        setMessage('');
        draw([...strokes, { ink, width, points: toCanvas(e.locationX, e.locationY, side) }]);
      },
      onPanResponderMove: extend,
      onPanResponderRelease: (e) => {
        extend(e); // a quick flick can end well past its last move
        save(now.current.strokes);
      },
      onPanResponderTerminate: () => save(now.current.strokes),
    }),
  ).current;

  const change = (next: Stroke[]) => {
    setStrokes(next);
    setMessage('');
    save(next);
  };

  const undo = () => {
    if (strokes.length) return change(strokes.slice(0, -1));
    change(cleared);
    setCleared([]);
  };

  const send = async () => {
    setSending(true);
    setMessage('Sending…');
    await save(strokes, true); // before the upload, so closing the app can't lose it
    try {
      const png = await new Promise<string>((done) => svg.current!.toDataURL(done, { width: EXPORT, height: EXPORT }));
      await sendDrawing(png);
      await save(strokes);
      setMessage('Sent!');
    } catch (error) {
      const reason = (error as Error).message;
      if (reason === 'not_paired') return props.onUnpaired();
      setMessage(reason === 'too_big' ? 'This drawing is too detailed to send. Undo a little and try again.' : UNSENT);
    } finally {
      setSending(false);
    }
  };

  return (
    <View style={[styles.screen, { paddingBottom: 0 }]}>
      <Text style={styles.title} accessibilityRole="header">Draw them something</Text>

      <View
        {...pan.panHandlers}
        testID="canvas"
        accessibilityLabel="Drawing canvas"
        onLayout={(e) => setSide(e.nativeEvent.layout.width)}
        style={{ aspectRatio: 1, borderRadius: 18, overflow: 'hidden', borderWidth: 2, borderColor: INK, pointerEvents: sending ? 'none' : 'auto' }}
      >
        <Svg ref={svg} width="100%" height="100%" viewBox={`0 0 ${SIZE} ${SIZE}`} style={{ pointerEvents: 'none' }}>
          <Rect width={SIZE} height={SIZE} fill={PAPER} />
          {strokes.map((stroke, i) => (
            <Path key={i} d={toPath(stroke)} stroke={stroke.ink} strokeWidth={stroke.width} fill="none" strokeLinecap="round" strokeLinejoin="round" />
          ))}
        </Svg>
      </View>

      {/* The canvas stays outside this: a scrolling parent steals vertical strokes. */}
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ gap: 16, paddingBottom: 20 }}>
        <View style={[styles.row, { justifyContent: 'space-between', gap: 0 }]} accessibilityRole="radiogroup">
          {Object.entries(INKS).map(([name, colour]) => (
            <Pressable
              key={name}
              accessibilityRole="radio"
              accessibilityLabel={name}
              accessibilityState={{ checked: ink === colour }}
              onPress={() => setInk(colour)}
              style={{ width: 48, height: 48, borderRadius: 24, borderWidth: 3, borderColor: ink === colour ? INK : 'transparent', padding: 4 }}
            >
              <View style={{ flex: 1, borderRadius: 20, backgroundColor: colour }} />
            </Pressable>
          ))}
        </View>

        <View style={styles.row}>
          {Object.entries(BRUSHES).map(([name, size]) => (
            <Pressable
              key={name}
              accessibilityRole="radio"
              accessibilityLabel={`${name} brush`}
              accessibilityState={{ checked: width === size }}
              onPress={() => setWidth(size)}
              style={{ width: 48, height: 48, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: width === size ? '#E9E6DA' : 'transparent' }}
            >
              <View style={{ width: size * 0.6, height: size * 0.6, borderRadius: size, backgroundColor: ink }} />
            </Pressable>
          ))}
          <View style={{ flex: 1 }} />
          <Button quiet label="Undo" disabled={sending || !(strokes.length || cleared.length)} onPress={undo} />
          <Button quiet label="Clear" disabled={sending || !strokes.length} onPress={() => { setCleared(strokes); change([]); }} />
        </View>

        <Button label={message === UNSENT ? 'Retry' : 'Send'} disabled={sending || !strokes.length} onPress={send} />
        <Text style={[styles.text, { textAlign: 'center' }]} accessibilityLiveRegion="polite">{message}</Text>

        {confirming ? (
          <View style={{ gap: 8 }}>
            <Text style={[styles.text, { textAlign: 'center' }]}>Unpair? This deletes both drawings.</Text>
            <Button
              label="Unpair"
              onPress={() => unpair().then(props.onUnpaired, () => setMessage("Couldn't unpair. Check your connection."))}
            />
            <Button quiet label="Stay paired" onPress={() => setConfirming(false)} />
          </View>
        ) : (
          <Button quiet label="Unpair" onPress={() => setConfirming(true)} />
        )}
      </ScrollView>
    </View>
  );
}
