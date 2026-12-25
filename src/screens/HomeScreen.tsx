import * as Haptics from 'expo-haptics';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { BurnStatus, NetworkKind } from '../../modules/burn-engine';
import { Confetti } from '../components/Confetti';
import { ConfirmSheet } from '../components/ConfirmSheet';
import { Button } from '../components/Controls';
import { DataRain } from '../components/DataRain';
import { Icon } from '../components/Icon';
import { KartRace } from '../components/KartRace';
import { Mascot, type Mood } from '../components/Mascot';
import { NetworkSwitch } from '../components/NetworkSwitch';
import { Ring } from '../components/Ring';
import { describeReason, funFact, headline, NETWORK_NAMES } from '../domain/messages';
import { isValidSourceUrl, type Settings } from '../domain/settings';
import { formatBytes, formatDuration, formatSpeed, gbToBytes } from '../domain/units';
import { useBackButton } from '../hooks/useBackButton';
import type { useBurn } from '../hooks/useBurn';
import { colors } from '../theme';

const MOODS: Record<BurnStatus['phase'], Mood> = {
  idle: 'hungry',
  running: 'eating',
  waiting: 'resting',
  done: 'full',
  stopped: 'resting',
  failed: 'sad',
};

const QUIPS = ['Boop!', 'That tickles!', 'Got any gigabytes?', 'I run on leftovers.', 'Mmm, packets.'];
const QUIP_MS = 3000;
/** Carry on takes the place of Stop, so a second tap must not start the run again. */
const AFTER_STOP_MS = 800;
/** Keeps a line free, so that the screen does not move when its text comes and goes. */
const EMPTY_LINE = ' ';

type Props = {
  settings: Settings;
  /** The network of the current run, or else the one that the switch is on. */
  network: NetworkKind;
  /** Held by App, so the speed test survives a visit to Settings. */
  burn: ReturnType<typeof useBurn>;
  onChangeNetwork: (network: NetworkKind) => void;
  onOpenSettings: () => void;
  onOpenStats: () => void;
  /** Back to Loop's house. A run or speed test goes on. */
  onBack: () => void;
};

/** The Burn floor of Loop's house. */
export function HomeScreen({ settings, network, burn, onChangeNetwork, onOpenSettings, onOpenStats, onBack }: Props) {
  useBackButton(onBack);
  const { status, plan, speed, testBytes, measuring, starting, error, measure, start, resume, stop, discard } = burn;
  const [pokes, setPokes] = useState(0);
  const [confirming, setConfirming] = useState(false);
  /** The phase Loop was last poked in, for as long as the answer shows. */
  const [pokedIn, setPokedIn] = useState<BurnStatus['phase'] | null>(null);
  const { phase, usedBytes, targetBytes, bytesPerSecond } = status;
  if (pokedIn !== null && pokedIn !== phase) setPokedIn(null);
  const active = phase === 'running' || phase === 'waiting';
  const progress = targetBytes > 0 ? usedBytes / targetBytes : 0;
  const fact = funFact(usedBytes);

  useEffect(() => {
    if (phase === 'done') void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
  }, [phase]);

  useEffect(() => {
    const timer = setTimeout(() => setPokedIn(null), QUIP_MS);
    return () => clearTimeout(timer);
  }, [pokes]);

  const poke = useCallback(() => {
    void Haptics.selectionAsync();
    setPokes((count) => count + 1);
    setPokedIn(phase);
  }, [phase]);

  const stoppedAt = useRef(0);
  function stopRun() {
    stoppedAt.current = Date.now();
    stop();
  }
  function carryOn() {
    if (Date.now() - stoppedAt.current > AFTER_STOP_MS) void resume();
  }

  function describeRun(): string {
    if (status.reason) return describeReason(status.reason, phase);
    if (phase === 'done') return 'Not a crumb left.';
    if (bytesPerSecond === 0) return 'Warming up...';
    return `${formatSpeed(bytesPerSecond)}, about ${formatDuration((targetBytes - usedBytes) / bytesPerSecond)} left`;
  }

  return (
    <View style={styles.page}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Back to Loop's house"
        onPress={() => {
          void Haptics.selectionAsync();
          onBack();
        }}
        style={({ pressed }) => [styles.back, pressed && styles.pressed]}
      >
        <Icon name="back" />
        <Text style={styles.backText}>{"Loop's house"}</Text>
      </Pressable>
      <ScrollView contentContainerStyle={styles.screen}>
        <NetworkSwitch value={network} onChange={onChangeNetwork} disabled={phase !== 'idle' || measuring || starting} />
        <Text style={styles.headline} accessibilityRole="header" accessibilityLiveRegion="polite">
          {measuring ? 'Vroom vroom!' : headline(status)}
        </Text>

        {measuring ? (
          <KartRace network={network} onPoke={poke} />
        ) : (
          <View>
            <Ring progress={progress}>
              <Mascot mood={MOODS[phase]} network={network} onPoke={poke} fullness={Math.round(progress * 50) / 50} />
            </Ring>
            {phase === 'running' && <DataRain />}
          </View>
        )}
        <Text style={styles.detail}>{pokedIn === phase ? QUIPS[(pokes - 1) % QUIPS.length] : EMPTY_LINE}</Text>

        {phase !== 'idle' && (
          <View style={styles.card}>
            <Text style={styles.big}>
              {formatBytes(usedBytes)} of {formatBytes(targetBytes)}
            </Text>
            <Text style={styles.detail}>{describeRun()}</Text>
            <Text style={styles.detail}>{fact ?? EMPTY_LINE}</Text>
          </View>
        )}

        {/* Always mounted: screen readers are more likely to announce what appears inside a live region.
            Not collapsable: Android would otherwise leave out this View, and the live region with it. */}
        <View style={styles.news} accessibilityLiveRegion="polite" collapsable={false}>
          {phase === 'idle' && plan && speed && (
            <View style={styles.card}>
              <Text style={styles.big}>{formatDuration(plan.seconds)}</Text>
              <Text style={styles.detail}>
                to use {formatBytes(plan.targetBytes)} of {NETWORK_NAMES[network]} at {formatSpeed(plan.expectedBytesPerSecond)}
              </Text>
              <Text style={styles.detail}>
                Measured {formatSpeed(speed.bytesPerSecond)}. Testing used {formatBytes(testBytes)}, which counts towards
                your target.
              </Text>
              {plan.meetsDeadline === false && (
                <Text style={styles.warning}>That is longer than your {settings.deadlineHours} h deadline.</Text>
              )}
            </View>
          )}
          {error && <Text style={styles.warning}>{error}</Text>}
        </View>

        <View style={styles.actions}>{renderActions()}</View>
      </ScrollView>
      {/* A poke fires the cannons again. */}
      {phase === 'done' && <Confetti key={pokes} />}
      {confirming && (
        <ConfirmSheet
          network={network}
          bytes={gbToBytes(settings.targetGb)}
          note={
            speed || settings.sharePercent === 100
              ? null
              : `Without a speed test, Loop cannot leave ${100 - settings.sharePercent}% of your connection free.`
          }
          onCancel={() => setConfirming(false)}
          onConfirm={() => {
            setConfirming(false);
            void start();
          }}
        />
      )}
    </View>
  );

  function renderActions() {
    const hasSource = isValidSourceUrl(settings.sourceUrl);
    const links = (
      <View style={styles.links}>
        <Button label="Settings" kind="plain" onPress={onOpenSettings} disabled={measuring} />
        <Button label="Statistics" kind="plain" onPress={onOpenStats} disabled={measuring} />
      </View>
    );
    if (phase !== 'idle') {
      return (
        <>
          {active ? (
            <Button label="Stop" network={network} onPress={stopRun} />
          ) : phase === 'done' ? (
            <Button label="Feed Loop again" network={network} onPress={discard} />
          ) : hasSource ? (
            <Button label="Carry on" network={network} onPress={carryOn} disabled={starting} />
          ) : (
            <Button label="Add a source" network={network} onPress={onOpenSettings} />
          )}
          {/* These keep their place during a run, so that the screen does not move when it stops. */}
          <Hidden when={active || phase === 'done'}>
            <Button label="Start over" kind="plain" onPress={discard} />
          </Hidden>
          <Hidden when={active}>{links}</Hidden>
        </>
      );
    }
    if (!hasSource) {
      return (
        <>
          <Text style={styles.detail}>Loop needs a data source before it can eat.</Text>
          <Button label="Add a source" network={network} onPress={onOpenSettings} />
        </>
      );
    }
    return (
      <>
        {plan && (
          <Button
            label={`Use ${formatBytes(plan.targetBytes)}`}
            network={network}
            onPress={() => setConfirming(true)}
            disabled={measuring || starting}
          />
        )}
        <Button
          label={measuring ? 'Checking speed...' : plan ? 'Check again' : 'Check speed'}
          kind={plan ? 'plain' : 'primary'}
          network={network}
          onPress={measure}
          disabled={measuring || starting}
        />
        {!plan && (
          <Button
            label="Skip the test"
            kind="plain"
            onPress={() => setConfirming(true)}
            disabled={measuring || starting}
          />
        )}
        {links}
      </>
    );
  }
}

/** Takes up the same space whether it shows or not. Out of reach for touches and screen readers while hidden. */
const Hidden = ({ when, children }: { when: boolean; children: ReactNode }) => (
  <View
    style={when && styles.hidden}
    pointerEvents={when ? 'none' : 'auto'}
    accessibilityElementsHidden={when}
    importantForAccessibility={when ? 'no-hide-descendants' : 'auto'}
  >
    {children}
  </View>
);

const styles = StyleSheet.create({
  hidden: { opacity: 0 },
  page: { flex: 1 },
  back: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    minHeight: 48,
    marginTop: 8,
    marginLeft: 12,
    paddingLeft: 10,
    paddingRight: 18,
    borderRadius: 24,
    backgroundColor: colors.card,
  },
  pressed: { transform: [{ scale: 0.97 }] },
  backText: { fontSize: 16, fontWeight: '700', color: colors.ink },
  screen: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', gap: 20, padding: 24 },
  headline: { fontSize: 30, fontWeight: '800', color: colors.ink, textAlign: 'center' },
  card: { alignSelf: 'stretch', backgroundColor: colors.card, borderRadius: 24, padding: 20, gap: 6 },
  big: { fontSize: 26, fontWeight: '800', color: colors.ink, textAlign: 'center' },
  detail: { fontSize: 16, color: colors.muted, textAlign: 'center' },
  warning: { fontSize: 16, fontWeight: '600', color: '#B3261E', textAlign: 'center' },
  news: { alignSelf: 'stretch', gap: 20 },
  actions: { alignSelf: 'stretch', gap: 8 },
  links: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8 },
});
