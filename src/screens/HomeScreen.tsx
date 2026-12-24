import * as Haptics from 'expo-haptics';
import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import type { BurnStatus } from '../../modules/burn-engine';
import { Button } from '../components/Controls';
import { Mascot, type Mood } from '../components/Mascot';
import { Particles } from '../components/Particles';
import { Ring } from '../components/Ring';
import { describeReason, funFact, headline } from '../domain/messages';
import { isValidSourceUrl, type Settings } from '../domain/settings';
import { formatBytes, formatDuration, formatSpeed } from '../domain/units';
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

type Props = {
  settings: Settings;
  /** Held by App, so the speed test survives a visit to Settings. */
  burn: ReturnType<typeof useBurn>;
  onOpenSettings: () => void;
};

export function HomeScreen({ settings, burn, onOpenSettings }: Props) {
  const { status, plan, speed, testBytes, measuring, starting, error, measure, start, resume, stop, discard } = burn;
  const [pokes, setPokes] = useState(0);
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

  function poke() {
    void Haptics.selectionAsync();
    setPokes(pokes + 1);
    setPokedIn(phase);
  }

  return (
    <ScrollView contentContainerStyle={styles.screen}>
      <Text style={styles.headline} accessibilityRole="header" accessibilityLiveRegion="polite">
        {measuring ? 'Having a taste...' : headline(status)}
      </Text>

      <View>
        <Ring progress={progress}>
          <Mascot mood={measuring ? 'eating' : MOODS[phase]} onPoke={poke} fullness={progress} />
        </Ring>
        {(phase === 'running' || measuring) && <Particles kind="crumbs" />}
        {phase === 'done' && <Particles kind="confetti" />}
      </View>
      {pokedIn === phase && <Text style={styles.detail}>{QUIPS[(pokes - 1) % QUIPS.length]}</Text>}

      {phase !== 'idle' && (
        <View style={styles.card}>
          <Text style={styles.big}>
            {formatBytes(usedBytes)} of {formatBytes(targetBytes)}
          </Text>
          {phase === 'running' && bytesPerSecond > 0 && (
            <Text style={styles.detail}>
              {formatSpeed(bytesPerSecond)}, about {formatDuration((targetBytes - usedBytes) / bytesPerSecond)} left
            </Text>
          )}
          {status.reason && <Text style={styles.detail}>{describeReason(status.reason, phase)}</Text>}
          {fact && <Text style={styles.detail}>{fact}</Text>}
        </View>
      )}

      {/* Always mounted: screen readers are more likely to announce what appears inside a live region.
          Not collapsable: Android would otherwise leave out this View, and the live region with it. */}
      <View style={styles.news} accessibilityLiveRegion="polite" collapsable={false}>
        {phase === 'idle' && plan && speed && (
          <View style={styles.card}>
            <Text style={styles.big}>{formatDuration(plan.seconds)}</Text>
            <Text style={styles.detail}>
              to use {formatBytes(plan.targetBytes)} at {formatSpeed(plan.expectedBytesPerSecond)}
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
  );

  function renderActions() {
    if (active) return <Button label="Stop" onPress={stop} />;
    if (phase === 'done') return <Button label="Feed Loop again" onPress={discard} />;
    const hasSource = isValidSourceUrl(settings.sourceUrl);
    if (phase === 'stopped' || phase === 'failed') {
      return (
        <>
          {hasSource ? (
            <Button label="Carry on" onPress={resume} disabled={starting} />
          ) : (
            <Button label="Add a source" onPress={onOpenSettings} />
          )}
          <Button label="Settings" kind="plain" onPress={onOpenSettings} />
          <Button label="Start over" kind="plain" onPress={discard} />
        </>
      );
    }
    if (!hasSource) {
      return (
        <>
          <Text style={styles.detail}>Loop needs a data source before it can eat.</Text>
          <Button label="Add a source" onPress={onOpenSettings} />
        </>
      );
    }
    return (
      <>
        {plan && (
          <Button label={`Use ${formatBytes(plan.targetBytes)}`} onPress={start} disabled={measuring || starting} />
        )}
        <Button
          label={measuring ? 'Checking speed...' : plan ? 'Check again' : 'Check speed'}
          kind={plan ? 'plain' : 'primary'}
          onPress={measure}
          disabled={measuring || starting}
        />
        <Button label="Settings" kind="plain" onPress={onOpenSettings} disabled={measuring} />
      </>
    );
  }
}

const styles = StyleSheet.create({
  screen: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', gap: 20, padding: 24 },
  headline: { fontSize: 30, fontWeight: '800', color: colors.ink, textAlign: 'center' },
  card: { alignSelf: 'stretch', backgroundColor: colors.card, borderRadius: 24, padding: 20, gap: 6 },
  big: { fontSize: 26, fontWeight: '800', color: colors.ink, textAlign: 'center' },
  detail: { fontSize: 16, color: colors.muted, textAlign: 'center' },
  warning: { fontSize: 16, fontWeight: '600', color: '#B3261E', textAlign: 'center' },
  news: { alignSelf: 'stretch', gap: 20 },
  actions: { alignSelf: 'stretch', gap: 8 },
});
