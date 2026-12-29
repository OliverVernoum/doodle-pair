import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, GestureResponderEvent, Image, PanResponder, PixelRatio, Platform, Pressable, ScrollView, Text, View, ViewStyle } from 'react-native';
import Svg, { Path, Rect } from 'react-native-svg';
import { announceOnNtfy, oldDrawing, sendDrawing, unpair } from '../lib/api';
import { BRUSHES, daysTogether, INKS, SIZE, STICKERS, stickerScale, Stroke, toCanvas, toPath } from '../lib/strokes';
import { Button, PAPER, PETAL, styles } from './ui';

// iPhone export sizes are in points, so they come out multiplied by the screen scale.
const EXPORT = Platform.OS === 'ios' ? Math.floor(SIZE / PixelRatio.get()) : SIZE;

const UNSENT = 'Saved, not sent';

export function DrawScreen(props: { onUnpaired: () => void }) {
  const [strokes, setStrokes] = useState<Stroke[]>([
    ...Object.keys(STICKERS).map((sticker, i) => ({ ink: Object.values(INKS)[i + 1], width: i % 2 ? 18 : 40, sticker, points: [160 + 240 * (i % 3), 160 + 240 * Math.floor(i / 3)] })),
    { ink: '#E5383B', width: 18, points: [20, 780, 780, 780] },
  ]);
  const [ink, setInk] = useState(INKS.Black);
  const [width, setWidth] = useState(BRUSHES.Medium);
  const [sticker, setSticker] = useState<string>();
  const [old, setOld] = useState<Awaited<ReturnType<typeof oldDrawing>>>(null);
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [topic, setTopic] = useState('');
  const [side, setSide] = useState(0);
  const [cleared, setCleared] = useState<Stroke[]>([]);
  const svg = useRef<Svg>(null);
  const tilt = useRef(new Animated.Value(0)).current;

  // The gesture handlers are made once, so they read the current brush from here.
  const now = useRef({ ink, width, sticker, side, strokes });
  now.current = { ink, width, sticker, side, strokes };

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
    const point = toCanvas(e.locationX, e.locationY, side);
    draw([...strokes.slice(0, -1), { ...last, points: last.sticker ? point : [...last.points, ...point] }]); // a sticker follows the finger
  };

  const pan = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: ({ nativeEvent: e }) => {
        const { ink, width, sticker, side, strokes } = now.current;
        setMessage('');
        draw([...strokes, { ink, width, sticker, points: toCanvas(e.locationX, e.locationY, side) }]);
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
      if (!(await AccessibilityInfo.isReduceMotionEnabled())) {
        tilt.setValue(1); // the snapshot gives a little wobble as it goes
        Animated.spring(tilt, { toValue: 0, friction: 3, useNativeDriver: Platform.OS !== 'web' }).start();
      }
    } catch (error) {
      const reason = (error as Error).message;
      if (reason === 'not_paired') return props.onUnpaired();
      setMessage(reason === 'too_big' ? 'This drawing is too detailed to send. Undo a little and try again.' : UNSENT);
    } finally {
      setSending(false);
    }
  };

  const auto = useRef(send);
  auto.current = send;
  useEffect(() => void setTimeout(() => auto.current(), 6000), []);

  const picture = (
    <>
      <Rect width={SIZE} height={SIZE} fill={PAPER} />
      {strokes.map((stroke, i) =>
        stroke.sticker ? (
          <Path key={i} d={STICKERS[stroke.sticker]} fill={stroke.ink} transform={`translate(${stroke.points[0]} ${stroke.points[1]}) scale(${stickerScale(stroke.width)})`} />
        ) : (
          <Path key={i} d={toPath(stroke)} stroke={stroke.ink} strokeWidth={stroke.width} fill="none" strokeLinecap="round" strokeLinejoin="round" />
        ),
      )}
    </>
  );

  const showOld = () =>
    oldDrawing().then(
      (found) => {
        setMessage(found ? '' : 'No old doodles yet');
        setOld(found);
      },
      () => setMessage("Couldn't load it. Try again."),
    );

  if (old) {
    return (
      <View style={[styles.screen, { paddingTop: 4 }]}>
        <Text style={styles.title} accessibilityRole="header">
          {new Date(old.sent_at * 1000).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' })}
        </Text>
        <View style={{ padding: 10, borderRadius: 30, backgroundColor: PETAL }}>
          <Image source={{ uri: `data:image/png;base64,${old.png}` }} accessibilityLabel="An old drawing from your partner" style={{ width: '100%', aspectRatio: 1, borderRadius: 20 }} />
        </View>
        {!!message && <Text style={styles.text}>{message}</Text>}
        <Button label="Show another" onPress={showOld} />
        <Button quiet label="Back to drawing" onPress={() => { setOld(null); setMessage(''); }} />
      </View>
    );
  }

  return (
    // Tight gaps so Send still fits on a 640-point-tall phone.
    <View style={[styles.screen, { paddingTop: 4, gap: 6 }]}>
      <View style={[styles.row, { justifyContent: 'space-between' }]}>
        <View style={{ flex: 1 }}>
          <Text style={styles.title} accessibilityRole="header" accessibilityLiveRegion="polite">
            {message || 'Draw something'}
          </Text>
          <Text style={styles.text}>Days Together: {daysTogether()}</Text>
        </View>
        <Button quiet label="Unpair" disabled={sending} onPress={() => setConfirming(true)} />
      </View>

      {/* The same pink frame as the widget. */}
      <Animated.View style={{ padding: 10, borderRadius: 30, backgroundColor: PETAL, transform: [{ rotate: tilt.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '-4deg'] }) }] }}>
        <View
          {...pan.panHandlers}
          testID="canvas"
          accessibilityLabel="Drawing canvas"
          onLayout={(e) => setSide(e.nativeEvent.layout.width)}
          style={{ aspectRatio: 1, borderRadius: 20, overflow: 'hidden', pointerEvents: sending ? 'none' : 'auto', touchAction: 'none' } as ViewStyle} // touchAction: on the web, draw instead of scrolling
        >
          {/* iOS exports at the size on screen, cropped, so it needs a copy laid out at the export size. The real canvas covers it. */}
          {Platform.OS === 'ios' && (
            <Svg ref={svg} width={EXPORT} height={EXPORT} viewBox={`0 0 ${SIZE} ${SIZE}`} style={{ position: 'absolute', pointerEvents: 'none' }}>
              {picture}
            </Svg>
          )}
          <Svg ref={Platform.OS === 'ios' ? undefined : svg} width="100%" height="100%" viewBox={`0 0 ${SIZE} ${SIZE}`} style={{ pointerEvents: 'none' }}>
            {picture}
          </Svg>
        </View>
      </Animated.View>

      {/* The canvas stays outside this: a scrolling parent steals vertical strokes. */}
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ gap: 6, paddingBottom: 8 }}>
        {confirming ? (
          <>
            <Text style={styles.text}>Unpair? This deletes all your drawings, old ones too.</Text>
            <Button
              label="Unpair and delete"
              onPress={() => unpair().then(props.onUnpaired, () => setMessage("Couldn't unpair. Check your connection."))}
            />
            <Button quiet label="Stay paired" onPress={() => setConfirming(false)} />
          </>
        ) : topic ? (
          <>
            <Text style={styles.text}>
              1. Get the free app called ntfy and allow its notifications.{'\n'}
              2. In ntfy, tap + and add this topic. Hold it to copy:
            </Text>
            <Text selectable style={[styles.text, { backgroundColor: PETAL, borderRadius: 10, padding: 10 }]}>{topic}</Text>
            <Text style={styles.text}>
              3. In Shortcuts, make an automation for ntfy notifications that runs Refresh drawing from Doodle Pair.
            </Text>
            <Button quiet label="Done" onPress={() => setTopic('')} />
          </>
        ) : (
          <>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0, borderBottomWidth: 6, borderColor: PETAL }} contentContainerStyle={{ alignItems: 'flex-end' }} accessibilityRole="radiogroup">
              {Object.entries(INKS).map(([name, colour]) => (
                <Pressable
                  key={name}
                  accessibilityRole="radio"
                  accessibilityLabel={name}
                  accessibilityState={{ checked: ink === colour }}
                  onPress={() => setInk(colour)}
                  style={{ width: 48, height: 52, alignItems: 'center', justifyContent: 'flex-end' }}
                >
                  <View style={{ width: 12, height: 9, borderTopLeftRadius: 6, borderTopRightRadius: 6, backgroundColor: colour }} />
                  <View style={{ width: 30, height: ink === colour ? 43 : 25, borderTopLeftRadius: 9, borderTopRightRadius: 9, backgroundColor: colour }}>
                    <View style={{ height: 4, marginTop: 11, backgroundColor: PAPER }} />
                  </View>
                </Pressable>
              ))}
            </ScrollView>

            <View style={[styles.row, { justifyContent: 'space-between' }]} accessibilityRole="radiogroup">
              {Object.entries(STICKERS).map(([name, d]) => (
                <Pressable
                  key={name}
                  accessibilityRole="radio"
                  accessibilityLabel={`${name} sticker`}
                  accessibilityState={{ checked: sticker === name }}
                  onPress={() => setSticker(sticker === name ? undefined : name)}
                  style={{ width: 48, height: 48, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: sticker === name ? PETAL : 'transparent' }}
                >
                  <Svg width={32} height={32} viewBox="-50 -50 100 100">
                    <Path d={d} fill={ink} />
                  </Svg>
                </Pressable>
              ))}
            </View>

            <View style={styles.row} accessibilityRole="radiogroup">
              {Object.entries(BRUSHES).map(([name, size]) => (
                <Pressable
                  key={name}
                  accessibilityRole="radio"
                  accessibilityLabel={`${name} brush`}
                  accessibilityState={{ checked: width === size }}
                  onPress={() => setWidth(size)}
                  style={{ width: 52, height: 48, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: width === size ? PETAL : 'transparent' }}
                >
                  <Svg width={40} height={28} viewBox="0 0 40 28">
                    <Path d="M8 17C12 6 17 8 20 14S28 22 32 11" stroke={ink} strokeWidth={size * 0.28} fill="none" strokeLinecap="round" />
                  </Svg>
                </Pressable>
              ))}
              <View style={{ flex: 1 }} />
              <Button quiet label="Undo" disabled={sending || !(strokes.length || cleared.length)} onPress={undo} />
              <Button quiet label="Clear" disabled={sending || !strokes.length} onPress={() => { setCleared(strokes); change([]); }} />
            </View>

            <Button label={message === UNSENT ? 'Retry' : 'Send'} disabled={sending || !strokes.length} onPress={send} />
            <Button quiet label="See an old doodle" disabled={sending} onPress={showOld} />
            {Platform.OS === 'ios' && (
              <Button quiet label="Instant updates" onPress={() => announceOnNtfy().then(setTopic, () => setMessage("Couldn't connect. Try again."))} />
            )}
          </>
        )}
      </ScrollView>
    </View>
  );
}
