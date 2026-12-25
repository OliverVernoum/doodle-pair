import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { createCode, deleteMyData, isPaired, redeemCode } from '../lib/api';
import { BLUSH, Button, PAPER, PETAL, styles, Tiles } from './ui';

const REPLIES = {
  wrong: "That code didn't work. Ask for a new one.",
  locked: 'Too many wrong codes. Try again in an hour.',
};

export function PairScreen(props: { onPaired: () => void; onDeleted: () => void }) {
  const [mine, setMine] = useState('');
  const [theirs, setTheirs] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);

  // While a code is showing, watch for the other person using it.
  useEffect(() => {
    if (!mine) return;
    const expiresAt = Date.now() + 10 * 60_000;
    const timer = setInterval(async () => {
      if (await isPaired().catch(() => false)) props.onPaired();
      else if (Date.now() > expiresAt) setMine('');
    }, 3000);
    return () => clearInterval(timer);
  }, [mine]);

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setMessage('');
    try {
      await action();
    } catch (error) {
      // the other person may have paired with us a moment ago
      if ((error as Error).message === 'already_paired') props.onPaired();
      else setMessage("Couldn't reach the server. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  };

  const ready = !busy && theirs.length === 6;
  const pair = () =>
    run(async () => {
      const reply = await redeemCode(theirs);
      if (reply === 'ok') props.onPaired();
      else setMessage(REPLIES[reply]);
    });

  return (
    <ScrollView style={{ backgroundColor: BLUSH }} contentContainerStyle={{ flexGrow: 1 }} keyboardShouldPersistTaps="handled">
      <View style={{ backgroundColor: PETAL, paddingBottom: 28 }}>
        <View style={[styles.screen, { flex: 0 }]}>
          <Text style={styles.title} accessibilityRole="header">Pair with someone</Text>
          {mine ? (
            <>
              <Text style={styles.text}>Read this out to them. It runs out in 10 minutes.</Text>
              <View accessible accessibilityLabel={`Your code is ${mine.split('').join(' ')}`}>
                <Tiles code={mine} />
              </View>
              <Text style={styles.text}>Waiting for them…</Text>
            </>
          ) : (
            <>
              <Text style={styles.text}>Make a code and read it out to them.</Text>
              <Button label="Make a code" disabled={busy} onPress={() => run(async () => setMine(await createCode()))} />
            </>
          )}
        </View>
      </View>

      <View style={[styles.screen, { paddingTop: 28 }]}>
        <Text style={styles.text}>Or type in the code they made.</Text>
        <View>
          <Tiles code={theirs} />
          {/* The real input lies over the tiles, unseen, so typing, pasting and screen readers all work. */}
          <TextInput
            value={theirs}
            onChangeText={(text) => setTheirs(text.toUpperCase().replace(/\s/g, ''))}
            accessibilityLabel="Their code"
            autoCapitalize="characters"
            autoCorrect={false}
            caretHidden
            returnKeyType="go"
            onSubmitEditing={() => ready && pair()} // the keyboard covers the button on small phones
            maxLength={6}
            style={[StyleSheet.absoluteFill, { color: PAPER, opacity: 0.02 }]}
          />
        </View>
        <Button
          label="Pair"
          disabled={!ready}
          onPress={pair}
        />
        <Text style={styles.text} accessibilityLiveRegion="polite">{message}</Text>
        <View style={{ flex: 1 }} />
        {confirming ? (
          <Button quiet label="Tap again to delete everything" disabled={busy} onPress={() => run(async () => { await deleteMyData(); props.onDeleted(); })} />
        ) : (
          <Button quiet label="Delete my data" disabled={busy} onPress={() => setConfirming(true)} />
        )}
      </View>
    </ScrollView>
  );
}
