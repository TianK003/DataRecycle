import { useEffect } from 'react';
import { BackHandler } from 'react-native';

/** Makes Android's back button or gesture close a screen instead of the app. */
export function useBackButton(onBack: () => void) {
  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      onBack();
      return true;
    });
    return () => subscription.remove();
  }, [onBack]);
}
