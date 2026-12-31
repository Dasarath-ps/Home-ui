import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import {
  AppState,
  Dimensions,
  PixelRatio,
  Platform,
  type TextStyle,
} from 'react-native';
import LauncherCore from '../../modules/launcher-core';
import { getPreference, setPreference } from '../db/launcherDb';

export type BackgroundTheme =
  | 'matte_grey'
  | 'amoled_black'
  | 'wallpaper'
  | 'custom_image';
export type FontPreset = 'sans' | 'mono' | 'serif';
export type WallpaperAlignment = 'center' | 'top' | 'bottom';

export interface FontFamilySet {
  display: string;
  regular: string;
  medium: string;
}

export interface PickWallpaperOutcome {
  status: 'selected' | 'cancelled' | 'error';
  fileName?: string;
  message?: string;
}

const FONT_SETS: Record<FontPreset, FontFamilySet> = {
  sans: {
    display: 'Inter_200ExtraLight',
    regular: 'Inter_400Regular',
    medium: 'Inter_500Medium',
  },
  mono: {
    display: 'JetBrainsMono_200ExtraLight',
    regular: 'JetBrainsMono_400Regular',
    medium: 'JetBrainsMono_500Medium',
  },
  serif: {
    display: 'InstrumentSerif_400Regular',
    regular: 'InstrumentSerif_400Regular',
    medium: 'InstrumentSerif_400Regular',
  },
};

const PREF_BG_THEME = 'appearance_background_theme_v3';
const PREF_FONT_PRESET = 'appearance_font_preset_v1';
const PREF_HIDE_STATUS_BAR = 'appearance_hide_status_bar_v1';
const PREF_DOT_ACCENT = 'appearance_dot_accent_v1';
const PREF_CUSTOM_WALLPAPER_URI = 'appearance_custom_wallpaper_uri_v1';
const PREF_WALLPAPER_DIM = 'appearance_wallpaper_dim_v1';
const PREF_WALLPAPER_BLUR = 'appearance_wallpaper_blur_v1';
const PREF_WALLPAPER_ALIGN = 'appearance_wallpaper_align_v1';

const DEFAULT_DIM_OPACITY = 0.3;
const DEFAULT_BLUR_RADIUS = 0;

function clampDimOpacity(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_DIM_OPACITY;
  return Math.max(0, Math.min(0.75, Math.round(value * 100) / 100));
}

function clampBlurRadius(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_BLUR_RADIUS;
  return Math.max(0, Math.min(12, Math.round(value)));
}

interface ThemeContextValue {
  backgroundTheme: BackgroundTheme;
  setBackgroundTheme: (theme: BackgroundTheme) => void;
  fontPreset: FontPreset;
  setFontPreset: (preset: FontPreset) => void;
  fonts: FontFamilySet;
  hideStatusBar: boolean;
  toggleHideStatusBar: () => void;
  useAccentForDots: boolean;
  toggleUseAccentForDots: () => void;
  supportsDarkText: boolean;
  wallpaperAccentColor: string | null;
  customWallpaperUri: string | null;
  wallpaperDimOpacity: number;
  wallpaperBlurRadius: number;
  wallpaperAlignment: WallpaperAlignment;
  pickCustomWallpaper: () => Promise<PickWallpaperOutcome>;
  clearCustomWallpaper: () => Promise<void>;
  setWallpaperDimOpacity: (opacity: number) => void;
  setWallpaperBlurRadius: (radius: number) => void;
  setWallpaperAlignment: (alignment: WallpaperAlignment) => void;
  isDarkInk: boolean;
  inkColor: string;
  mutedInkColor: string;
  subtleInkColor: string;
  dotColor: string;
  inkShadowStyle: TextStyle;
}

const ThemeContext = createContext<ThemeContextValue>({
  backgroundTheme: 'matte_grey',
  setBackgroundTheme: () => {},
  fontPreset: 'sans',
  setFontPreset: () => {},
  fonts: FONT_SETS.sans,
  hideStatusBar: false,
  toggleHideStatusBar: () => {},
  useAccentForDots: false,
  toggleUseAccentForDots: () => {},
  supportsDarkText: false,
  wallpaperAccentColor: null,
  customWallpaperUri: null,
  wallpaperDimOpacity: DEFAULT_DIM_OPACITY,
  wallpaperBlurRadius: DEFAULT_BLUR_RADIUS,
  wallpaperAlignment: 'center',
  pickCustomWallpaper: async () => ({ status: 'cancelled' }),
  clearCustomWallpaper: async () => {},
  setWallpaperDimOpacity: () => {},
  setWallpaperBlurRadius: () => {},
  setWallpaperAlignment: () => {},
  isDarkInk: false,
  inkColor: '#F5F5F5',
  mutedInkColor: 'rgba(245, 245, 245, 0.62)',
  subtleInkColor: 'rgba(245, 245, 245, 0.36)',
  dotColor: '#F5F5F5',
  inkShadowStyle: {},
});

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [backgroundTheme, setThemeState] =
    useState<BackgroundTheme>('matte_grey');
  const [fontPreset, setFontPresetState] = useState<FontPreset>('sans');
  const [hideStatusBar, setHideStatusBar] = useState(false);
  const [useAccentForDots, setUseAccentForDots] = useState(false);
  const [supportsDarkText, setSupportsDarkText] = useState(false);
  const [wallpaperAccentColor, setWallpaperAccentColor] = useState<
    string | null
  >(null);
  const [customWallpaperUri, setCustomWallpaperUri] = useState<string | null>(
    null
  );
  const [wallpaperDimOpacity, setWallpaperDimState] =
    useState<number>(DEFAULT_DIM_OPACITY);
  const [wallpaperBlurRadius, setWallpaperBlurState] =
    useState<number>(DEFAULT_BLUR_RADIUS);
  const [wallpaperAlignment, setWallpaperAlignmentState] =
    useState<WallpaperAlignment>('center');

  const syncWallpaperColors = useCallback(async () => {
    if (Platform.OS !== 'android' || !LauncherCore) return;
    try {
      const info = await LauncherCore.getWallpaperColors();
      setSupportsDarkText(Boolean(info?.supportsDarkText));
      setWallpaperAccentColor(info?.primaryColorHex ?? null);
    } catch {
      // Ignore if wallpaper colors cannot be read
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const [
          storedTheme,
          storedFont,
          storedHideBar,
          storedAccent,
          storedCustomUri,
          storedDim,
          storedBlur,
          storedAlign,
          wpColors,
        ] = await Promise.all([
          getPreference(PREF_BG_THEME),
          getPreference(PREF_FONT_PRESET),
          getPreference(PREF_HIDE_STATUS_BAR),
          getPreference(PREF_DOT_ACCENT),
          getPreference(PREF_CUSTOM_WALLPAPER_URI),
          getPreference(PREF_WALLPAPER_DIM),
          getPreference(PREF_WALLPAPER_BLUR),
          getPreference(PREF_WALLPAPER_ALIGN),
          Platform.OS === 'android' && LauncherCore
            ? LauncherCore.getWallpaperColors().catch(() => null)
            : Promise.resolve(null),
        ]);
        if (cancelled) return;

        if (
          storedTheme === 'matte_grey' ||
          storedTheme === 'amoled_black' ||
          storedTheme === 'wallpaper' ||
          storedTheme === 'custom_image'
        ) {
          setThemeState(storedTheme);
        }
        if (
          storedFont === 'sans' ||
          storedFont === 'mono' ||
          storedFont === 'serif'
        ) {
          setFontPresetState(storedFont);
        }
        if (storedHideBar === '1' || storedHideBar === '0') {
          setHideStatusBar(storedHideBar === '1');
        }
        if (storedAccent === '1' || storedAccent === '0') {
          setUseAccentForDots(storedAccent === '1');
        }
        if (storedCustomUri) {
          const valid =
            typeof LauncherCore?.fileExists === 'function'
              ? LauncherCore.fileExists(storedCustomUri)
              : true;
          if (valid) {
            setCustomWallpaperUri(storedCustomUri);
          } else {
            void setPreference(PREF_CUSTOM_WALLPAPER_URI, '');
          }
        }
        if (storedDim !== null) {
          setWallpaperDimState(clampDimOpacity(Number(storedDim)));
        }
        if (storedBlur !== null) {
          setWallpaperBlurState(clampBlurRadius(Number(storedBlur)));
        }
        if (
          storedAlign === 'center' ||
          storedAlign === 'top' ||
          storedAlign === 'bottom'
        ) {
          setWallpaperAlignmentState(storedAlign);
        }
        if (wpColors) {
          setSupportsDarkText(Boolean(wpColors.supportsDarkText));
          setWallpaperAccentColor(wpColors.primaryColorHex ?? null);
        }
      } catch {
        // Keep defaults
      }
    })();

    const appSub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        void syncWallpaperColors();
      }
    });

    const wallpaperSub = LauncherCore?.addListener(
      'onWallpaperColorsChanged',
      (event) => {
        setSupportsDarkText(Boolean(event.supportsDarkText));
        setWallpaperAccentColor(event.primaryColorHex ?? null);
      }
    );

    return () => {
      cancelled = true;
      appSub.remove();
      wallpaperSub?.remove();
    };
  }, [syncWallpaperColors]);

  const setBackgroundTheme = useCallback((nextTheme: BackgroundTheme) => {
    setThemeState(nextTheme);
    void setPreference(PREF_BG_THEME, nextTheme);
  }, []);

  const setFontPreset = useCallback((nextPreset: FontPreset) => {
    setFontPresetState(nextPreset);
    void setPreference(PREF_FONT_PRESET, nextPreset);
  }, []);

  const toggleHideStatusBar = useCallback(() => {
    setHideStatusBar((prev) => {
      const next = !prev;
      void setPreference(PREF_HIDE_STATUS_BAR, next ? '1' : '0');
      return next;
    });
  }, []);

  const toggleUseAccentForDots = useCallback(() => {
    setUseAccentForDots((prev) => {
      const next = !prev;
      void setPreference(PREF_DOT_ACCENT, next ? '1' : '0');
      return next;
    });
  }, []);

  const setWallpaperDimOpacity = useCallback((opacity: number) => {
    const clamped = clampDimOpacity(opacity);
    setWallpaperDimState(clamped);
    void setPreference(PREF_WALLPAPER_DIM, String(clamped));
  }, []);

  const setWallpaperBlurRadius = useCallback((radius: number) => {
    const clamped = clampBlurRadius(radius);
    setWallpaperBlurState(clamped);
    void setPreference(PREF_WALLPAPER_BLUR, String(clamped));
  }, []);

  const setWallpaperAlignment = useCallback((alignment: WallpaperAlignment) => {
    setWallpaperAlignmentState(alignment);
    void setPreference(PREF_WALLPAPER_ALIGN, alignment);
  }, []);

  const pickCustomWallpaper = useCallback(async (): Promise<PickWallpaperOutcome> => {
    if (Platform.OS !== 'android' || !LauncherCore?.pickBackgroundImage) {
      const msg = 'Native image picker requires the updated Android build.';
      console.warn('[WALLPAPER]', msg);
      return {
        status: 'error',
        message: msg,
      };
    }

    try {
      const windowWidthPx = Math.round(
        Dimensions.get('window').width * PixelRatio.get()
      );
      const maxWidthPx = Math.min(1600, Math.max(1080, windowWidthPx || 1440));
      console.log('[WALLPAPER] Launching picker maxWidthPx=', maxWidthPx);
      const picked = await LauncherCore.pickBackgroundImage(maxWidthPx);
      if (!picked?.uri) {
        console.log('[WALLPAPER] Cancelled or empty result');
        return {
          status: 'cancelled',
          message: 'Cancelled',
        };
      }

      const fileName =
        picked.fileName?.trim() ||
        picked.uri.split('/').pop() ||
        'custom wallpaper';
      console.log(
        '[WALLPAPER] Selected:',
        fileName,
        picked.uri,
        `${picked.width}x${picked.height}`
      );

      setCustomWallpaperUri(picked.uri);
      setThemeState('custom_image');
      await Promise.all([
        setPreference(PREF_CUSTOM_WALLPAPER_URI, picked.uri),
        setPreference(PREF_BG_THEME, 'custom_image'),
      ]);
      return {
        status: 'selected',
        fileName,
        message: `Selected: ${fileName}`,
      };
    } catch (error) {
      const message =
        error instanceof Error && error.message
          ? error.message
          : String(error || 'Could not load that image.');
      console.error('[WALLPAPER] Selection error:', message, error);
      return {
        status: 'error',
        message,
      };
    }
  }, []);

  const clearCustomWallpaper = useCallback(async () => {
    setCustomWallpaperUri(null);
    setThemeState((prev) => {
      if (prev === 'custom_image') {
        void setPreference(PREF_BG_THEME, 'matte_grey');
        return 'matte_grey';
      }
      return prev;
    });
    await setPreference(PREF_CUSTOM_WALLPAPER_URI, '');
    if (Platform.OS === 'android' && LauncherCore?.clearBackgroundImage) {
      try {
        await LauncherCore.clearBackgroundImage();
      } catch {
        // Ignore cleanup failures
      }
    }
  }, []);

  const value = useMemo<ThemeContextValue>(() => {
    const isDarkInk = backgroundTheme === 'wallpaper' && supportsDarkText;
    const inkColor = isDarkInk ? '#121212' : '#F5F5F5';
    const mutedInkColor = isDarkInk
      ? 'rgba(18, 18, 18, 0.68)'
      : 'rgba(245, 245, 245, 0.62)';
    const subtleInkColor = isDarkInk
      ? 'rgba(18, 18, 18, 0.42)'
      : 'rgba(245, 245, 245, 0.36)';
    const dotColor =
      useAccentForDots && wallpaperAccentColor ? wallpaperAccentColor : inkColor;

    const inkShadowStyle: TextStyle =
      backgroundTheme === 'custom_image'
        ? {
            textShadowColor: 'rgba(0, 0, 0, 0.45)',
            textShadowOffset: { width: 0, height: 1 },
            textShadowRadius: 3,
          }
        : backgroundTheme === 'wallpaper'
          ? {
              textShadowColor: isDarkInk
                ? 'rgba(255, 255, 255, 0.36)'
                : 'rgba(0, 0, 0, 0.45)',
              textShadowOffset: { width: 0, height: 1 },
              textShadowRadius: 4,
            }
          : {};

    return {
      backgroundTheme,
      setBackgroundTheme,
      fontPreset,
      setFontPreset,
      fonts: FONT_SETS[fontPreset],
      hideStatusBar,
      toggleHideStatusBar,
      useAccentForDots,
      toggleUseAccentForDots,
      supportsDarkText,
      wallpaperAccentColor,
      customWallpaperUri,
      wallpaperDimOpacity,
      wallpaperBlurRadius,
      wallpaperAlignment,
      pickCustomWallpaper,
      clearCustomWallpaper,
      setWallpaperDimOpacity,
      setWallpaperBlurRadius,
      setWallpaperAlignment,
      isDarkInk,
      inkColor,
      mutedInkColor,
      subtleInkColor,
      dotColor,
      inkShadowStyle,
    };
  }, [
    backgroundTheme,
    clearCustomWallpaper,
    customWallpaperUri,
    fontPreset,
    hideStatusBar,
    pickCustomWallpaper,
    setBackgroundTheme,
    setFontPreset,
    setWallpaperAlignment,
    setWallpaperBlurRadius,
    setWallpaperDimOpacity,
    supportsDarkText,
    toggleHideStatusBar,
    toggleUseAccentForDots,
    useAccentForDots,
    wallpaperAccentColor,
    wallpaperAlignment,
    wallpaperBlurRadius,
    wallpaperDimOpacity,
  ]);

  return (
    <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
  );
}

export function useTheme() {
  return useContext(ThemeContext);
}
