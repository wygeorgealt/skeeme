import { useEffect, useState } from 'react';
import { Appearance, useColorScheme as useRNColorScheme } from 'react-native';
import { useAuthStore } from '@/store/authStore';

/**
 * Returns the effective color scheme ('light' | 'dark'), respecting the user's
 * in-app theme preference stored in authStore ('light' | 'dark' | 'system').
 *
 * When set to 'system', it tracks live OS appearance changes via both
 * React Native's `useColorScheme` hook and `Appearance.addChangeListener`
 * so switching between Light, Dark, and System updates immediately.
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
    const sub = Appearance.addChangeListener(({ colorScheme }) => {
      if (colorScheme === 'dark' || colorScheme === 'light') {
        setLiveAppearance(colorScheme);
      }
    });
    return () => sub.remove();
  }, [storeTheme]);

  if (storeTheme === 'dark') return 'dark';
  if (storeTheme === 'light') return 'light';

  const resolved = rnScheme ?? liveAppearance;
  return resolved === 'dark' ? 'dark' : 'light';
}
