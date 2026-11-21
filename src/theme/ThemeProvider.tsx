import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';
import { useColorScheme } from 'react-native';

import { resolveThemeName, themes, type Theme, type ThemePreference } from './themes';
import { minTouchTarget, radii, spacing, typography } from './tokens';

export type ThemeContextValue = Theme & {
  preference: ThemePreference;
  setPreference: (preference: ThemePreference) => void;
  spacing: typeof spacing;
  radii: typeof radii;
  typography: typeof typography;
  minTouchTarget: typeof minTouchTarget;
};

const ThemeContext = createContext<ThemeContextValue | null>(null);

type Props = {
  children: ReactNode;
  /**
   * Starting preference. Held in memory for now; it moves to `profiles.theme`
   * (SPEC §4) when Settings is built.
   */
  initialPreference?: ThemePreference;
};

export function ThemeProvider({ children, initialPreference = 'system' }: Props) {
  const [preference, setPreference] = useState<ThemePreference>(initialPreference);
  const systemScheme = useColorScheme();
  const name = resolveThemeName(preference, systemScheme);

  const value = useMemo<ThemeContextValue>(
    () => ({
      ...themes[name],
      preference,
      setPreference,
      spacing,
      radii,
      typography,
      minTouchTarget,
    }),
    [name, preference],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  const value = useContext(ThemeContext);
  if (!value) throw new Error('useTheme must be used inside ThemeProvider');
  return value;
}
