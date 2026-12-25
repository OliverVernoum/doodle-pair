import { useEffect, useState } from 'react';
import { ScrollView, Text, TextInput } from 'react-native';
import { createCode, deleteMyData, isPaired, redeemCode } from '../lib/api';
import { Button, INK, styles } from './ui';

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

  return (
    <ScrollView contentContainerStyle={[styles.screen, { flex: 0 }]} keyboardShouldPersistTaps="handled">
      <Text style={styles.title} accessibilityRole="header">Pair with someone</Text>
      <Text style={styles.text}>One of you makes a code. The other types it in.</Text>

      {mine ? (
        <>
          <Text
            selectable
            accessibilityLabel={`Your code is ${mine.split('').join(' ')}`}
            style={{ fontSize: 44, fontWeight: '700', letterSpacing: 6, color: INK, textAlign: 'center' }}
          >
            {mine}
          </Text>
          <Text style={[styles.text, { textAlign: 'center' }]}>Runs out in 10 minutes. Waiting for them…</Text>
        </>
      ) : (
        <Button label="Make a code" disabled={busy} onPress={() => run(async () => setMine(await createCode()))} />
      )}

      <Text style={[styles.text, { marginTop: 24 }]}>Have a code?</Text>
      <TextInput
        value={theirs}
        onChangeText={(text) => setTheirs(text.toUpperCase().replace(/\s/g, ''))}
        accessibilityLabel="Their code"
        placeholder="Type it here"
        placeholderTextColor="#6B6B80"
        autoCapitalize="characters"
        autoCorrect={false}
        maxLength={6}
        style={{ minHeight: 56, borderWidth: 2, borderColor: INK, borderRadius: 14, paddingHorizontal: 16, fontSize: 22, color: INK }}
      />
      <Button
        label="Pair"
        disabled={busy || theirs.length !== 6}
        onPress={() =>
          run(async () => {
            const reply = await redeemCode(theirs);
            if (reply === 'ok') props.onPaired();
            else setMessage(REPLIES[reply]);
          })
        }
      />
      <Text style={styles.text} accessibilityLiveRegion="polite">{message}</Text>

      {confirming ? (
        <Button quiet label="Tap again to delete everything" disabled={busy} onPress={() => run(async () => { await deleteMyData(); props.onDeleted(); })} />
      ) : (
        <Button quiet label="Delete my data" disabled={busy} onPress={() => setConfirming(true)} />
      )}
    </ScrollView>
  );
}
