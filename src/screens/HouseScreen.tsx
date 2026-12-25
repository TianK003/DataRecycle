import { type ComponentRef, useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaFrame, useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import type { Cause } from '../../modules/burn-engine/give';
import { RoundButton } from '../components/Icon';
import { ClosedRoom, OpenRoom } from '../components/Room';
import { Sheet } from '../components/Sheet';
import { CAUSE_INFO, CAUSES, networkInUse, nothingToGive, RELAY_COUNTRY, roofHeadline } from '../domain/causes';
import type { Give } from '../hooks/useGive';
import { colors } from '../theme';

const GABLE = 90;
/** How much of the next room shows on a small screen, as a sign that there is more. */
const PEEK = 40;
/** The roof and the open room, with a scene of a good size. */
const FIRST_SCREEN = 540;

type Props = {
  give: Give;
  /** A Burn run is going on. */
  burning: boolean;
  /** Opens the agreement of a cause. */
  onAgree: (cause: Cause) => void;
  onOpenBurn: () => void;
  onOpenSettings: () => void;
  onOpenStats: () => void;
};

/** Loop's house, the home screen: a room for every cause, and Burn mode on the ground floor. */
export function HouseScreen({ give, burning, onAgree, onOpenBurn, onOpenSettings, onOpenStats }: Props) {
  const { status, choices, agreements, relayCountry, starting, error } = give;
  const [question, setQuestion] = useState<'nothing to give' | Cause | null>(null);
  const active = status.phase === 'off' ? null : status.cause;
  const network = networkInUse(status);

  // On a small screen the open room fills the space below the roof, and the other rooms are further down. That way, Stop
  // giving never has to be looked for. A tall screen shows everything.
  const { height } = useSafeAreaFrame();
  const { top, bottom } = useSafeAreaInsets();
  const firstScreen = active && { minHeight: Math.min(height - top - bottom - PEEK, FIRST_SCREEN) };

  // A room further down may have been picked.
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  useEffect(() => scroll.current?.scrollTo({ y: 0, animated: false }), [active]);

  function pick(cause: Cause) {
    if (!agreements.includes(cause)) onAgree(cause);
    else if (nothingToGive(choices)) setQuestion('nothing to give');
    else if (active) setQuestion(cause);
    else void give.start(cause);
  }

  const hint = (cause: Cause) => {
    if (!agreements.includes(cause)) return 'Tells you more first';
    return active ? 'Asks before Loop moves' : 'Starts giving';
  };

  return (
    <>
      <ScrollView ref={scroll} contentContainerStyle={styles.house}>
        <View style={[active && styles.first, firstScreen]} testID="first screen">
          <View style={styles.roof}>
            {/* The gable keeps its shape, and the part below it grows with the text. */}
            <View style={styles.gable}>
              <Svg width="100%" height="100%" viewBox="0 0 390 90" preserveAspectRatio="none">
                <Path d="M0 90 L195 8 L390 90 Z" fill={colors.coral} />
              </Svg>
            </View>
            <View style={styles.eaves} />
            <View style={styles.buttons}>
              <RoundButton icon="stats" label="Statistics" onPress={onOpenStats} />
              <RoundButton icon="settings" label="Settings" onPress={onOpenSettings} />
            </View>
            <Text style={styles.headline} accessibilityRole="header" accessibilityLiveRegion="polite">
              {roofHeadline(status.phase)}
            </Text>
          </View>
          {/* Always mounted: screen readers are more likely to announce what appears inside a live region.
              Not collapsable: Android would otherwise leave out this View, and the live region with it. */}
          <View accessibilityLiveRegion="polite" collapsable={false}>
            {error && <Text style={styles.error}>{error}</Text>}
          </View>

          {active && (
            <OpenRoom
              key={active}
              cause={active}
              status={status}
              choices={choices}
              busy={starting}
              onStop={give.stop}
              onCarryOn={() => void give.carryOn()}
            />
          )}
        </View>

        {CAUSES.map((cause, i) => {
          if (cause === active) return null;
          const country = cause === 'relay' ? relayCountry : 'ok';
          return (
            <ClosedRoom
              key={cause}
              name={cause}
              {...CAUSE_INFO[cause]}
              note={country === 'ok' ? undefined : RELAY_COUNTRY[country]}
              hint={hint(cause)}
              network={network}
              small={active !== null}
              mirrored={i % 2 === 1}
              disabled={country === 'off'}
              onPress={() => pick(cause)}
            />
          );
        })}
        <ClosedRoom
          name="burn"
          title="Burn"
          about="Use up leftover data, fast."
          expected={burning ? 'A run is going on' : 'Up to 100 GB'}
          hint="Opens Burn mode"
          network={network}
          small={active !== null}
          mirrored
          onPress={onOpenBurn}
        />
      </ScrollView>

      {question === 'nothing to give' ? (
        <Sheet
          title="Both allowances are off"
          lines={['Loop needs some mobile data or Wi-Fi to give. Pick an amount in settings first.']}
          confirm="Open settings"
          network={network}
          onConfirm={onOpenSettings}
          onClose={() => setQuestion(null)}
        />
      ) : (
        question && (
          <Sheet
            title={`Move Loop to ${CAUSE_INFO[question].title}?`}
            lines={[
              ...(active ? [`Loop can only be in one room, so it leaves ${CAUSE_INFO[active].title}.`] : []),
              'Your allowances stay the same.',
            ]}
            confirm="Yes, move Loop"
            network={network}
            onConfirm={() => {
              setQuestion(null);
              void give.start(question);
            }}
            onClose={() => setQuestion(null)}
          />
        )
      )}
      {give.batteryQuestion && (
        <Sheet
          title="Keep Loop awake?"
          lines={[
            'Android puts apps to sleep to save battery, and then Loop cannot help anyone. You can let DataRecycle keep ' +
              'running in the background.',
            'Some phones need one more step in their own settings. Xiaomi: turn on Autostart for DataRecycle. Samsung: ' +
              'add it to the apps that never sleep.',
          ]}
          confirm="Allow it"
          network={network}
          onConfirm={() => give.answerBatteryQuestion(true)}
          onClose={() => give.answerBatteryQuestion(false)}
        />
      )}
    </>
  );
}

const styles = StyleSheet.create({
  // Fills a tall screen, and scrolls on a small one or with large text.
  house: { flexGrow: 1 },
  first: { flexGrow: 1 },
  roof: { minHeight: 116, paddingTop: 10 },
  gable: { position: 'absolute', top: 0, left: 0, right: 0, height: GABLE },
  // One pixel of overlap, so that no line shows between the two.
  eaves: { position: 'absolute', top: GABLE - 1, left: 0, right: 0, bottom: 0, backgroundColor: colors.coral },
  buttons: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 12 },
  headline: {
    marginTop: 14,
    paddingHorizontal: 12,
    paddingBottom: 12,
    fontSize: 24,
    fontWeight: '800',
    color: colors.ink,
    textAlign: 'center',
  },
  error: { padding: 16, fontSize: 16, fontWeight: '600', color: '#B3261E', textAlign: 'center' },
});
