import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { useColorScheme } from 'react-native';

import { readThemePreference, writeThemePreference } from './themeStore';
import { resolveThemeName, themes, type Theme, type ThemePreference } from './themes';
import { minTouchTarget, radii, spacing, typography } from './tokens';

export type ThemeContextValue = Theme & {
  preference: ThemePreference;
  /** Applies a theme now and remembers it on this phone (R12; task 5.2). */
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
   * A fixed starting preference, for tests that render a component on its own. Without it the
   * provider reads the choice kept on this phone first and renders nothing until it has (the
   * splash screen is still up then), so the app never flashes the wrong theme.
   */
  initialPreference?: ThemePreference;
};

export function ThemeProvider({ children, initialPreference }: Props) {
  const [preference, setPreferenceState] = useState<ThemePreference | null>(
    initialPreference ?? null,
  );
  const systemScheme = useColorScheme();

  useEffect(() => {
    if (initialPreference !== undefined) return;
    let active = true;
    void readThemePreference().then((stored) => {
      // A choice made while the read was in flight wins over the stored one.
      if (active) setPreferenceState((current) => current ?? stored ?? 'system');
    });
    return () => {
      active = false;
    };
  }, [initialPreference]);

  const setPreference = useCallback((next: ThemePreference) => {
    setPreferenceState(next);
    void writeThemePreference(next);
  }, []);

  const value = useMemo<ThemeContextValue | null>(() => {
    if (preference === null) return null;
    return {
      ...themes[resolveThemeName(preference, systemScheme)],
      preference,
      setPreference,
      spacing,
      radii,
      typography,
      minTouchTarget,
    };
  }, [preference, systemScheme, setPreference]);

  if (value === null) return null;
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  const value = useContext(ThemeContext);
  if (!value) throw new Error('useTheme must be used inside ThemeProvider');
  return value;
}
