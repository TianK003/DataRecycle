import { StatusBar } from 'expo-status-bar';
import { useCallback, useState } from 'react';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import BurnEngine from './modules/burn-engine';
import { parseSettings, type Settings } from './src/domain/settings';
import { useBurn } from './src/hooks/useBurn';
import { HomeScreen } from './src/screens/HomeScreen';
import { SettingsScreen } from './src/screens/SettingsScreen';
import { colors } from './src/theme';

export default function App() {
  const [settings, setSettings] = useState(() => parseSettings(BurnEngine.loadSettings()));
  const [showSettings, setShowSettings] = useState(false);
  const burn = useBurn(settings);
  const closeSettings = useCallback(() => setShowSettings(false), []);

  function openSettings() {
    // The error may be about something that is about to be fixed.
    burn.clearError();
    setShowSettings(true);
  }

  function changeSettings(next: Settings) {
    setSettings(next);
    BurnEngine.saveSettings(JSON.stringify(next));
  }

  return (
    <SafeAreaProvider>
      <SafeAreaView style={{ flex: 1, backgroundColor: colors.cream }}>
        <StatusBar style="dark" />
        {showSettings ? (
          <SettingsScreen settings={settings} onChange={changeSettings} onClose={closeSettings} />
        ) : (
          <HomeScreen settings={settings} burn={burn} onOpenSettings={openSettings} />
        )}
      </SafeAreaView>
    </SafeAreaProvider>
  );
}
