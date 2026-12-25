import { Pressable, StyleSheet, Text, View } from 'react-native';

export const BERRY = '#5A1F38'; // text
export const ROSE = '#C92A60'; // the one main action on a screen
export const PETAL = '#FFD3E0'; // frames and quiet fills
export const BLUSH = '#FFF0F4'; // background
export const PAPER = '#FFFFFF';

export function Button(props: { label: string; onPress: () => void; disabled?: boolean; quiet?: boolean }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !!props.disabled }}
      disabled={props.disabled}
      onPress={props.onPress}
      style={({ pressed }) => [
        styles.button,
        props.quiet ? styles.quiet : props.disabled && { backgroundColor: PETAL },
        { opacity: pressed ? 0.7 : 1 },
      ]}
    >
      <Text style={[styles.label, (props.quiet || props.disabled) && { color: BERRY }, props.quiet && props.disabled && { opacity: 0.45 }]}>
        {props.label}
      </Text>
    </Pressable>
  );
}

/** Six paper tiles, for reading a code out or typing one in. */
export function Tiles({ code }: { code: string }) {
  return (
    <View style={[styles.row, { gap: 6 }]}>
      {Array.from({ length: 6 }, (_, i) => (
        <View key={i} style={[styles.tile, i === code.length && { borderColor: ROSE }]}>
          <Text style={styles.letter}>{code[i]}</Text>
        </View>
      ))}
    </View>
  );
}

export const styles = StyleSheet.create({
  screen: { flex: 1, paddingHorizontal: 20, paddingTop: 12, gap: 12, width: '100%', maxWidth: 480, alignSelf: 'center' },
  title: { fontFamily: 'Mali_700Bold', fontSize: 25, lineHeight: 34, color: BERRY },
  text: { fontFamily: 'Mali_500Medium', fontSize: 16, lineHeight: 24, color: BERRY },
  row: { flexDirection: 'row', alignItems: 'center' },
  button: { minHeight: 52, borderRadius: 26, paddingHorizontal: 24, justifyContent: 'center', alignItems: 'center', backgroundColor: ROSE },
  quiet: { minHeight: 48, paddingHorizontal: 12, backgroundColor: 'transparent' },
  label: { fontFamily: 'Mali_700Bold', fontSize: 17, color: PAPER },
  tile: { flex: 1, height: 60, borderRadius: 10, borderWidth: 2, borderColor: PETAL, backgroundColor: PAPER, alignItems: 'center', justifyContent: 'center' },
  letter: { fontFamily: 'Mali_700Bold', fontSize: 28, lineHeight: 38, color: BERRY },
});
