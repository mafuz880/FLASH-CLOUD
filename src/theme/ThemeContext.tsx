import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  APP_THEME_STORAGE_KEY,
  parseAppTheme,
  type AppTheme,
} from '../utils/cloudLogic';

interface ThemeContextValue {
  theme: AppTheme;
  isEcube: boolean;
  setTheme: (next: AppTheme) => void;
}

const ThemeContext = createContext<ThemeContextValue>({
  theme: 'flade-purple',
  isEcube: false,
  setTheme: () => {},
});

function readInitialTheme(): AppTheme {
  if (typeof window === 'undefined') return 'flade-purple';
  try {
    const attrTheme = document.documentElement.getAttribute('data-theme');
    if (attrTheme === 'ecube' || attrTheme === 'flade-purple') {
      return attrTheme;
    }
    return parseAppTheme(window.localStorage.getItem(APP_THEME_STORAGE_KEY));
  } catch {
    return 'flade-purple';
  }
}

function applyThemeToDocument(theme: AppTheme): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.setAttribute('data-theme', theme);
  root.classList.remove('dark');
  root.style.colorScheme = 'light';
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme, setThemeState] = useState<AppTheme>(() => readInitialTheme());

  useEffect(() => {
    applyThemeToDocument(theme);
    try {
      window.localStorage.setItem(APP_THEME_STORAGE_KEY, theme);
    } catch {
      // Ignore storage access errors inside sandboxed iframes
    }
  }, [theme]);

  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key !== APP_THEME_STORAGE_KEY) return;
      const next = parseAppTheme(e.newValue);
      setThemeState(next);
      applyThemeToDocument(next);
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  const setTheme = useCallback((next: AppTheme) => {
    setThemeState(next);
    applyThemeToDocument(next);
    try {
      window.localStorage.setItem(APP_THEME_STORAGE_KEY, next);
    } catch {
      // Ignore storage access errors inside sandboxed iframes
    }
  }, []);

  return (
    <ThemeContext.Provider
      value={{
        theme,
        isEcube: theme === 'ecube',
        setTheme,
      }}
    >
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme(): ThemeContextValue {
  return useContext(ThemeContext);
}
