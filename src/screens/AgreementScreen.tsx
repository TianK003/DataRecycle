import { useState } from 'react';
import { Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { Cause } from '../../modules/burn-engine/give';
import { Allowances, ShelfSize } from '../components/Allowances';
import { Button } from '../components/Controls';
import { Mascot } from '../components/Mascot';
import { CAUSE_INFO, networkInUse, nothingToGive, RELAY_COUNTRY } from '../domain/causes';
import type { Give } from '../hooks/useGive';
import { useBackButton } from '../hooks/useBackButton';
import { colors } from '../theme';

type Props = { cause: Cause; give: Give; onClose: () => void };

/** What a cause means for the user. Shown once per cause, before its first start. */
export function AgreementScreen({ cause, give, onClose }: Props) {
  useBackButton(onClose);
  const [choices, setChoices] = useState(give.choices);
  const { title, about, points, links } = CAUSE_INFO[cause];
  const network = networkInUse(give.status);
  const leaving = give.status.phase === 'off' ? null : give.status.cause;

  async function agree() {
    if (await give.agreeAndStart(cause, choices)) onClose();
  }

  return (
    <ScrollView contentContainerStyle={styles.screen}>
      <View style={styles.top}>
        <Text style={styles.headline} accessibilityRole="header">
          {title}
        </Text>
        <Mascot mood="hungry" network={network} outfit={cause} size={130} />
        <Text style={styles.about}>{about}</Text>
      </View>

      <View style={styles.card}>
        {cause === 'relay' && give.relayCountry === 'warn' && <Text style={styles.warning}>{RELAY_COUNTRY.warn}</Text>}
        {points.map((point) => (
          <View key={point.title} style={styles.point}>
            <Text style={styles.title} accessibilityRole="header">
              {point.title}
            </Text>
            <Text style={styles.text}>{point.text}</Text>
          </View>
        ))}
        {links.length > 0 && (
          <View>
            {links.map(({ label, url }) => (
              <Pressable
                key={url}
                accessibilityRole="link"
                // Without a browser there is nothing to open it with.
                onPress={() => void Linking.openURL(url).catch(() => {})}
                style={styles.link}
              >
                <Text style={styles.linkText}>{label}</Text>
              </Pressable>
            ))}
          </View>
        )}
      </View>

      <Allowances value={choices} onChange={setChoices} />
      {cause === 'library' && (
        <View>
          <ShelfSize value={choices} onChange={setChoices} />
          <View accessibilityLiveRegion="polite" collapsable={false}>
            {choices.wifiBytes === 0 && (
              <Text style={[styles.warning, styles.below]}>
                Files are only fetched over Wi-Fi. With Wi-Fi off, the shelf stays empty.
              </Text>
            )}
          </View>
        </View>
      )}

      <View style={styles.actions}>
        <Text style={styles.hint}>
          You can stop at any time and change the allowances in settings.
          {leaving && ` Loop then leaves ${CAUSE_INFO[leaving].title}.`}
        </Text>
        <View accessibilityLiveRegion="polite" collapsable={false}>
          {give.error && <Text style={styles.warning}>{give.error}</Text>}
        </View>
        <Button
          label="Agree and start"
          network={network}
          onPress={() => void agree()}
          disabled={give.starting || nothingToGive(choices)}
        />
        <Button label="Not now" kind="plain" onPress={onClose} />
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { gap: 28, padding: 24 },
  top: { alignItems: 'center', gap: 8 },
  headline: { fontSize: 30, fontWeight: '800', color: colors.ink, textAlign: 'center' },
  about: { fontSize: 17, color: colors.ink, textAlign: 'center' },
  card: { gap: 16, padding: 20, borderRadius: 24, backgroundColor: colors.card },
  point: { gap: 2 },
  title: { fontSize: 17, fontWeight: '700', color: colors.ink },
  text: { fontSize: 16, lineHeight: 23, color: colors.muted },
  link: { minHeight: 48, justifyContent: 'center' },
  linkText: { fontSize: 16, fontWeight: '700', color: colors.ink, textDecorationLine: 'underline' },
  warning: { fontSize: 16, fontWeight: '600', color: '#B3261E' },
  below: { marginTop: 12 },
  hint: { fontSize: 14, color: colors.muted, textAlign: 'center' },
  actions: { gap: 8 },
});
