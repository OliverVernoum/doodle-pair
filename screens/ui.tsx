import { Pressable, StyleSheet, Text } from 'react-native';

export const INK = '#22223B';
export const PAPER = '#FFFDF7';

export function Button(props: { label: string; onPress: () => void; disabled?: boolean; quiet?: boolean }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !!props.disabled }}
      disabled={props.disabled}
      onPress={props.onPress}
      style={({ pressed }) => [
        styles.button,
        props.quiet && styles.quiet,
        { opacity: props.disabled ? 0.4 : pressed ? 0.7 : 1 },
      ]}
    >
      <Text style={[styles.label, props.quiet && { color: INK }]}>{props.label}</Text>
    </Pressable>
  );
}

export const styles = StyleSheet.create({
  screen: { flex: 1, padding: 20, gap: 16, width: '100%', maxWidth: 520, alignSelf: 'center' },
  title: { fontSize: 28, fontWeight: '700', color: INK },
  text: { fontSize: 16, lineHeight: 22, color: INK },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  button: { minHeight: 48, borderRadius: 14, paddingHorizontal: 18, justifyContent: 'center', alignItems: 'center', backgroundColor: INK },
  quiet: { backgroundColor: 'transparent' },
  label: { color: PAPER, fontSize: 16, fontWeight: '600' },
});
