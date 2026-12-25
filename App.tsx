import { StatusBar } from 'expo-status-bar';
import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import BurnEngine, { type NetworkKind } from './modules/burn-engine';
import GiveEngine, { type Cause } from './modules/burn-engine/give';
import { networkInUse } from './src/domain/causes';
import { parseSettings, type Settings } from './src/domain/settings';
import { useBurn } from './src/hooks/useBurn';
import { useGive } from './src/hooks/useGive';
import { isTooSoon, useScreenChange } from './src/hooks/useScreenChange';
import { AgreementScreen } from './src/screens/AgreementScreen';
import { GiveSettingsScreen } from './src/screens/GiveSettingsScreen';
import { HomeScreen } from './src/screens/HomeScreen';
import { HouseScreen } from './src/screens/HouseScreen';
import { SettingsScreen } from './src/screens/SettingsScreen';
import { StatsScreen } from './src/screens/StatsScreen';
import { colors } from './src/theme';

export default function App() {
  const [settings, setSettings] = useState(() => parseSettings(BurnEngine.loadSettings()));
  const burn = useBurn(settings);
  const give = useGive();
  /** Loop's house is the home screen, but a Burn run that is not cleared away comes first. */
  const [floor, setFloor] = useState<'house' | 'burn'>(burn.status.phase === 'idle' ? 'house' : 'burn');
  /** What is open on top of that. A cause stands for its agreement. */
  const [open, setOpen] = useState<'settings' | 'stats' | Cause | null>(null);
  // The house changes shape with the active cause.
  useScreenChange([floor, open, give.status.phase === 'off' ? null : give.status.cause].join());
  const close = useCallback(() => setOpen(null), []);
  const goToHouse = useCallback(() => setFloor('house'), []);
  // A run keeps its own network, whatever the switch says.
  const burnNetwork = burn.status.phase === 'idle' ? settings.network : burn.status.network;

  function openOnTop(next: 'settings' | 'stats' | Cause) {
    // The error may be about something that is about to be fixed.
    if (next !== 'stats') (floor === 'burn' ? burn : give).clearError();
    setOpen(next);
  }

  function closeAgreement() {
    give.clearError();
    close();
  }

  function changeSettings(next: Settings) {
    setSettings(next);
    BurnEngine.saveSettings(JSON.stringify(next));
  }

  function changeNetwork(next: NetworkKind) {
    burn.clearError();
    changeSettings({ ...settings, network: next });
  }

  function renderScreen() {
    switch (open) {
      case 'settings':
        return floor === 'burn' ? (
          <SettingsScreen settings={settings} onChange={changeSettings} onClose={close} />
        ) : (
          <GiveSettingsScreen give={give} onClose={close} />
        );
      case 'stats':
        return (
          <StatsScreen
            // Read again on every report from the engines, so the numbers are never out of date.
            stats={BurnEngine.getStats()}
            given={GiveEngine.getStats()}
            network={floor === 'burn' ? burnNetwork : networkInUse(give.status)}
            onClose={close}
          />
        );
      case null:
        return floor === 'burn' ? (
          <HomeScreen
            settings={settings}
            network={burnNetwork}
            burn={burn}
            onChangeNetwork={changeNetwork}
            onOpenSettings={() => openOnTop('settings')}
            onOpenStats={() => openOnTop('stats')}
            onBack={goToHouse}
          />
        ) : (
          <HouseScreen
            give={give}
            burning={burn.status.phase === 'running' || burn.status.phase === 'waiting'}
            onAgree={openOnTop}
            onOpenBurn={() => setFloor('burn')}
            onOpenSettings={() => openOnTop('settings')}
            onOpenStats={() => openOnTop('stats')}
          />
        );
      default:
        return <AgreementScreen cause={open} give={give} onClose={closeAgreement} />;
    }
  }

  return (
    <SafeAreaProvider>
      <SafeAreaView style={{ flex: 1, backgroundColor: colors.cream }}>
        <StatusBar style="dark" />
        <View style={{ flex: 1 }} onStartShouldSetResponderCapture={isTooSoon}>
          {renderScreen()}
        </View>
      </SafeAreaView>
    </SafeAreaProvider>
  );
}
