import { useEffect, useState } from 'react';
import { Appearance, AppState, useColorScheme as useRNColorScheme } from 'react-native';
import { useAuthStore } from '@/store/authStore';

/**
 * Returns the effective color scheme ('light' | 'dark'), respecting the user's
 * in-app theme preference stored in authStore ('light' | 'dark' | 'system').
 *
 * When set to 'system', it tracks live OS appearance changes via
 * React Native's `useColorScheme`, `Appearance.addChangeListener`, and
 * `AppState` foreground transitions so switching between Light, Dark, and
 * System updates immediately across every screen.
 */
export function useColorScheme(): 'light' | 'dark' {
  const storeTheme = useAuthStore((state) => state.theme);
  const rnScheme = useRNColorScheme();
  const [liveAppearance, setLiveAppearance] = useState<'light' | 'dark'>(() =>
    (Appearance.getColorScheme() ?? rnScheme) === 'dark' ? 'dark' : 'light',
  );

  useEffect(() => {
    const sync = () => {
      const current = Appearance.getColorScheme();
      if (current === 'dark' || current === 'light') {
        setLiveAppearance(current);
      }
    };
    sync();
    const appearanceSub = Appearance.addChangeListener(({ colorScheme }) => {
      if (colorScheme === 'dark' || colorScheme === 'light') {
        setLiveAppearance(colorScheme);
      }
    });
    const appStateSub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        sync();
      }
    });
    return () => {
      appearanceSub.remove();
      appStateSub.remove();
    };
  }, [storeTheme]);

  if (storeTheme === 'dark') return 'dark';
  if (storeTheme === 'light') return 'light';

  const resolved = rnScheme ?? liveAppearance;
  return resolved === 'dark' ? 'dark' : 'light';
}
