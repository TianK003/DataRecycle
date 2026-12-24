import { StatusBar } from 'expo-status-bar';
import { useCallback, useState } from 'react';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import BurnEngine, { type NetworkKind } from './modules/burn-engine';
import { parseSettings, type Settings } from './src/domain/settings';
import { useBurn } from './src/hooks/useBurn';
import { HomeScreen } from './src/screens/HomeScreen';
import { SettingsScreen } from './src/screens/SettingsScreen';
import { StatsScreen } from './src/screens/StatsScreen';
import { colors } from './src/theme';

export default function App() {
  const [settings, setSettings] = useState(() => parseSettings(BurnEngine.loadSettings()));
  const [screen, setScreen] = useState<'home' | 'settings' | 'stats'>('home');
  const burn = useBurn(settings);
  const goHome = useCallback(() => setScreen('home'), []);
  // A run keeps its own network, whatever the switch says.
  const network = burn.status.phase === 'idle' ? settings.network : burn.status.network;

  function openSettings() {
    // The error may be about something that is about to be fixed.
    burn.clearError();
    setScreen('settings');
  }

  function changeSettings(next: Settings) {
    setSettings(next);
    BurnEngine.saveSettings(JSON.stringify(next));
  }

  function changeNetwork(next: NetworkKind) {
    burn.clearError();
    changeSettings({ ...settings, network: next });
  }

  return (
    <SafeAreaProvider>
      <SafeAreaView style={{ flex: 1, backgroundColor: colors.cream }}>
        <StatusBar style="dark" />
        {screen === 'settings' && <SettingsScreen settings={settings} onChange={changeSettings} onClose={goHome} />}
        {/* Read again on every report from the engine, so the numbers are never out of date. */}
        {screen === 'stats' && <StatsScreen stats={BurnEngine.getStats()} network={network} onClose={goHome} />}
        {screen === 'home' && (
          <HomeScreen
            settings={settings}
            network={network}
            burn={burn}
            onChangeNetwork={changeNetwork}
            onOpenSettings={openSettings}
            onOpenStats={() => setScreen('stats')}
          />
        )}
      </SafeAreaView>
    </SafeAreaProvider>
  );
}
