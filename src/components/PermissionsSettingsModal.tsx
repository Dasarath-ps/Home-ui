import React, { useEffect, useState } from 'react';
import {
  AppState,
  BackHandler,
  Image,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  Pressable,
  ScrollView,
} from 'react-native-gesture-handler';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type {
  IconPackInfo,
  ServicePermissionsStatus,
} from '../../modules/launcher-core';
import {
  type BackgroundTheme,
  type FontPreset,
  type WallpaperAlignment,
  useTheme,
} from '../context/ThemeContext';
import type { StoredWidgetRecord } from '../db/launcherDb';
import type {
  GeocodingCityResult,
  WeatherLocation,
} from '../hooks/useWeatherGlance';
import { MAX_WIDGETS } from '../hooks/useWidgetStack';
import type { IconMode } from './MonochromeAppIcon';

interface PermissionsSettingsModalProps {
  visible: boolean;
  isDefaultLauncher: boolean;
  permissions: ServicePermissionsStatus;
  iconMode: IconMode;
  iconPacks: IconPackInfo[];
  selectedIconPack: string | null;
  use24Hour: boolean;
  calendarEnabled: boolean;
  hasCalendarPermission: boolean;
  weatherEnabled: boolean;
  weatherLocation: WeatherLocation | null;
  isRefreshingWeather: boolean;
  widgetsEnabled: boolean;
  widgets: StoredWidgetRecord[];
  mindfulCount: number;
  isGoogleTasksConnected: boolean;
  googleUserEmail: string | null;
  isGoogleTasksConnecting: boolean;
  isGoogleTasksSyncing: boolean;
  googleTasksCount: number;
  googleTasksError: string | null;
  doubleTapSleepEnabled: boolean;
  onClose: (source?: 'done' | 'backdrop' | 'back') => void;
  onSelectIconMode: (mode: IconMode) => void;
  onSelectIconPack: (packageName: string | null) => void;
  onToggle24Hour: () => void;
  onToggleDoubleTapSleep: () => void;
  onToggleCalendar: () => void;
  onRequestCalendarPermission: () => void;
  onConnectGoogleTasks: () => void;
  onDisconnectGoogleTasks: () => void;
  onRefreshGoogleTasks: () => void;
  onToggleWeather: () => void;
  onSearchCities: (query: string) => Promise<GeocodingCityResult[]>;
  onSelectWeatherLocation: (loc: WeatherLocation) => Promise<void>;
  onUseCoarseLocation: () => Promise<boolean>;
  onRefreshWeather: () => Promise<void>;
  onToggleWidgets: () => void;
  onOpenWidgetPicker: () => void;
  onRemoveWidget: (appWidgetId: number) => void;
  onOpenUsageBreaker: () => void;
  onRequestDefaultLauncher: () => void;
  onOpenNotificationSettings: () => void;
  onOpenAccessibilitySettings: () => void;
}

const THEME_OPTIONS: { id: BackgroundTheme; label: string }[] = [
  { id: 'matte_grey', label: 'Matte Grey' },
  { id: 'amoled_black', label: 'AMOLED Black' },
  { id: 'wallpaper', label: 'Live Wallpaper' },
  { id: 'custom_image', label: 'Custom Image' },
];

const DIM_PRESETS: { value: number; label: string }[] = [
  { value: 0, label: '0%' },
  { value: 0.2, label: '20%' },
  { value: 0.35, label: '35%' },
  { value: 0.5, label: '50%' },
  { value: 0.7, label: '70%' },
];

const BLUR_PRESETS: { value: number; label: string }[] = [
  { value: 0, label: 'Off' },
  { value: 4, label: 'Light' },
  { value: 9, label: 'Medium' },
];

const ALIGN_PRESETS: { value: WallpaperAlignment; label: string }[] = [
  { value: 'center', label: 'Center' },
  { value: 'top', label: 'Top' },
  { value: 'bottom', label: 'Bottom' },
];

const ICON_MODE_OPTIONS: { id: IconMode; label: string }[] = [
  { id: 'monochrome', label: 'Monochrome' },
  { id: 'color', label: 'Original' },
  { id: 'dots', label: 'Minimal Dots' },
];

const FONT_OPTIONS: { id: FontPreset; label: string }[] = [
  { id: 'sans', label: 'Sans' },
  { id: 'mono', label: 'Mono' },
  { id: 'serif', label: 'Serif' },
];

export function PermissionsSettingsModal({
  visible,
  isDefaultLauncher,
  permissions,
  iconMode,
  iconPacks,
  selectedIconPack,
  use24Hour,
  calendarEnabled,
  hasCalendarPermission,
  weatherEnabled,
  weatherLocation,
  isRefreshingWeather,
  widgetsEnabled,
  widgets,
  mindfulCount,
  isGoogleTasksConnected,
  googleUserEmail,
  isGoogleTasksConnecting,
  isGoogleTasksSyncing,
  googleTasksCount,
  googleTasksError,
  doubleTapSleepEnabled,
  onClose,
  onSelectIconMode,
  onSelectIconPack,
  onToggle24Hour,
  onToggleDoubleTapSleep,
  onToggleCalendar,
  onRequestCalendarPermission,
  onConnectGoogleTasks,
  onDisconnectGoogleTasks,
  onRefreshGoogleTasks,
  onToggleWeather,
  onSearchCities,
  onSelectWeatherLocation,
  onUseCoarseLocation,
  onRefreshWeather,
  onToggleWidgets,
  onOpenWidgetPicker,
  onRemoveWidget,
  onOpenUsageBreaker,
  onRequestDefaultLauncher,
  onOpenNotificationSettings,
  onOpenAccessibilitySettings,
}: PermissionsSettingsModalProps) {
  const {
    backgroundTheme,
    setBackgroundTheme,
    fontPreset,
    setFontPreset,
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
  } = useTheme();

  const insets = useSafeAreaInsets();
  const [cityQuery, setCityQuery] = useState('');
  const [cityResults, setCityResults] = useState<GeocodingCityResult[]>([]);
  const [cityError, setCityError] = useState('');
  const [wallpaperStatus, setWallpaperStatus] = useState('');
  const [isPickingWallpaper, setIsPickingWallpaper] = useState(false);

  const progress = useSharedValue(visible ? 1 : 0);

  useEffect(() => {
    cancelAnimation(progress);
    progress.value = withTiming(visible ? 1 : 0, { duration: 160 });
  }, [progress, visible]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        cancelAnimation(progress);
        progress.value = visible ? 1 : 0;
      }
    });
    return () => sub.remove();
  }, [progress, visible]);

  useEffect(() => {
    if (!visible) return undefined;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      onClose('back');
      return true;
    });
    return () => sub.remove();
  }, [onClose, visible]);

  const overlayStyle = useAnimatedStyle(() => ({
    opacity: progress.value,
  }));

  const sheetStyle = useAnimatedStyle(() => ({
    opacity: progress.value,
    transform: [{ translateY: (1 - progress.value) * 18 }],
  }));

  const handleChooseCustomImage = async () => {
    setWallpaperStatus('');
    setIsPickingWallpaper(true);
    try {
      const outcome = await pickCustomWallpaper();
      if (outcome.message) {
        setWallpaperStatus(outcome.message);
      } else if (outcome.status === 'selected') {
        setWallpaperStatus(
          outcome.fileName ? `Selected: ${outcome.fileName}` : 'Selected'
        );
      } else if (outcome.status === 'cancelled') {
        setWallpaperStatus('Cancelled');
      }
    } catch (error) {
      const message =
        error instanceof Error && error.message
          ? error.message
          : String(error || 'Failed to pick image.');
      console.error('[WALLPAPER] Modal handler error:', message);
      setWallpaperStatus(message);
    } finally {
      setIsPickingWallpaper(false);
    }
  };

  const handleClearCustomImage = async () => {
    setWallpaperStatus('');
    await clearCustomWallpaper();
  };

  const handleSearchCity = async () => {
    setCityError('');
    const results = await onSearchCities(cityQuery);
    setCityResults(results);
    if (results.length === 0) {
      setCityError('No matching city found.');
    }
  };

  return (
    <Animated.View
      pointerEvents={visible ? 'auto' : 'none'}
      style={[
        StyleSheet.absoluteFill,
        styles.modalOverlay,
        {
          paddingTop: Math.max(insets.top + 12, 24),
          paddingBottom: Math.max(insets.bottom + 12, 24),
        },
        overlayStyle,
      ]}
    >
      <Pressable
        style={[StyleSheet.absoluteFill, styles.backdrop]}
        onPress={() => onClose('backdrop')}
        accessibilityLabel="Close Launcher Settings"
      />
      <Animated.View style={[styles.sheet, sheetStyle]}>
        <View style={styles.header}>
          <Text style={styles.title}>Launcher Settings</Text>
          <Pressable onPress={() => onClose('done')} hitSlop={12}>
            <Text style={styles.doneText}>Done</Text>
          </Pressable>
        </View>

        <ScrollView
          nestedScrollEnabled={true}
          showsVerticalScrollIndicator={true}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.scrollBody}
        >
            <Text style={styles.sectionLabel}>THEME & TYPOGRAPHY</Text>
            <View style={styles.themeGrid}>
              {THEME_OPTIONS.map((opt) => {
                const active = backgroundTheme === opt.id;
                return (
                  <Pressable
                    key={opt.id}
                    onPress={() => setBackgroundTheme(opt.id)}
                    style={({ pressed }) => [
                      styles.themeGridBtn,
                      active && styles.segmentBtnActive,
                      pressed && styles.rowBtnPressed,
                    ]}
                  >
                    <Text
                      style={[
                        styles.segmentText,
                        active && styles.segmentTextActive,
                      ]}
                      numberOfLines={1}
                    >
                      {opt.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            {backgroundTheme === 'custom_image' && (
              <View style={styles.row}>
                <View style={styles.rowHeader}>
                  <View style={styles.statusTitleWrap}>
                    <View
                      style={[
                        styles.statusDot,
                        customWallpaperUri ? styles.dotEnabled : styles.dotPending,
                      ]}
                    />
                    <Text style={styles.rowTitle}>Custom Image</Text>
                  </View>

                  <View style={styles.widgetHeaderBtns}>
                    <Pressable
                      onPress={() => {
                        void handleChooseCustomImage();
                      }}
                      disabled={isPickingWallpaper}
                      style={({ pressed }) => [
                        styles.smallBtn,
                        pressed && styles.rowBtnPressed,
                      ]}
                    >
                      <Text style={styles.rowBtnText}>
                        {isPickingWallpaper
                          ? 'Loading…'
                          : customWallpaperUri
                            ? 'Replace Image'
                            : 'Choose Image from Files'}
                      </Text>
                    </Pressable>

                    {customWallpaperUri ? (
                      <Pressable
                        onPress={() => {
                          void handleClearCustomImage();
                        }}
                        style={({ pressed }) => [
                          styles.smallBtn,
                          pressed && styles.rowBtnPressed,
                        ]}
                      >
                        <Text style={styles.rowBtnText}>Clear</Text>
                      </Pressable>
                    ) : null}
                  </View>
                </View>

                <Text style={styles.rowDesc}>
                  {customWallpaperUri
                    ? 'Image stored locally in app storage for instant offline startup.'
                    : 'No image chosen yet (currently falling back to Matte Grey).'}
                </Text>

                {wallpaperStatus ? (
                  <Text style={styles.errorText}>{wallpaperStatus}</Text>
                ) : null}

                <Text style={styles.subControlLabel}>
                  DIMMING ({Math.round(wallpaperDimOpacity * 100)}%)
                </Text>
                <View style={styles.segmentedRow}>
                  {DIM_PRESETS.map((preset) => {
                    const active =
                      Math.abs(wallpaperDimOpacity - preset.value) < 0.03;
                    return (
                      <Pressable
                        key={preset.label}
                        onPress={() => setWallpaperDimOpacity(preset.value)}
                        style={({ pressed }) => [
                          styles.miniChip,
                          active && styles.segmentBtnActive,
                          pressed && styles.rowBtnPressed,
                        ]}
                      >
                        <Text
                          style={[
                            styles.miniChipText,
                            active && styles.segmentTextActive,
                          ]}
                        >
                          {preset.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>

                <Text style={styles.subControlLabel}>BLUR</Text>
                <View style={styles.segmentedRow}>
                  {BLUR_PRESETS.map((preset) => {
                    const active = wallpaperBlurRadius === preset.value;
                    return (
                      <Pressable
                        key={preset.label}
                        onPress={() => setWallpaperBlurRadius(preset.value)}
                        style={({ pressed }) => [
                          styles.miniChip,
                          active && styles.segmentBtnActive,
                          pressed && styles.rowBtnPressed,
                        ]}
                      >
                        <Text
                          style={[
                            styles.miniChipText,
                            active && styles.segmentTextActive,
                          ]}
                        >
                          {preset.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>

                <Text style={styles.subControlLabel}>ALIGNMENT</Text>
                <View style={styles.segmentedRow}>
                  {ALIGN_PRESETS.map((preset) => {
                    const active = wallpaperAlignment === preset.value;
                    return (
                      <Pressable
                        key={preset.value}
                        onPress={() => setWallpaperAlignment(preset.value)}
                        style={({ pressed }) => [
                          styles.miniChip,
                          active && styles.segmentBtnActive,
                          pressed && styles.rowBtnPressed,
                        ]}
                      >
                        <Text
                          style={[
                            styles.miniChipText,
                            active && styles.segmentTextActive,
                          ]}
                        >
                          {preset.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            )}

            {backgroundTheme === 'wallpaper' && (
              <Text style={styles.hintBanner}>
                Wallpaper contrast:{' '}
                {supportsDarkText
                  ? 'Bright wallpaper detected — dark ink (#121212) active.'
                  : 'Dark wallpaper detected — crisp white ink (#F5F5F5) active.'}
              </Text>
            )}

            <View style={styles.segmentedRow}>
              {ICON_MODE_OPTIONS.map((opt) => {
                const active = iconMode === opt.id;
                return (
                  <Pressable
                    key={opt.id}
                    onPress={() => onSelectIconMode(opt.id)}
                    style={({ pressed }) => [
                      styles.segmentBtn,
                      active && styles.segmentBtnActive,
                      pressed && styles.rowBtnPressed,
                    ]}
                  >
                    <Text
                      style={[
                        styles.segmentText,
                        active && styles.segmentTextActive,
                      ]}
                      numberOfLines={1}
                    >
                      {opt.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            {iconMode === 'dots' && (
              <SettingRow
                title="Accent Dot Tint"
                description={
                  wallpaperAccentColor
                    ? `Tint 8px dots with Material You wallpaper accent (${wallpaperAccentColor}).`
                    : 'Tint 8px dots with wallpaper primary color when available.'
                }
                enabled={useAccentForDots}
                actionLabel={useAccentForDots ? 'Accent' : 'Ink'}
                onPress={toggleUseAccentForDots}
              />
            )}

            <View style={styles.segmentedRow}>
              {FONT_OPTIONS.map((opt) => {
                const active = fontPreset === opt.id;
                return (
                  <Pressable
                    key={opt.id}
                    onPress={() => setFontPreset(opt.id)}
                    style={({ pressed }) => [
                      styles.segmentBtn,
                      active && styles.segmentBtnActive,
                      pressed && styles.rowBtnPressed,
                    ]}
                  >
                    <Text
                      style={[
                        styles.segmentText,
                        active && styles.segmentTextActive,
                      ]}
                      numberOfLines={1}
                    >
                      {opt.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <SettingRow
              title="Clock Format"
              description="Time shown inside the split-day header."
              enabled
              actionLabel={use24Hour ? '24-Hour' : '12-Hour'}
              onPress={onToggle24Hour}
            />

            <SettingRow
              title="Hide Status Bar"
              description="Hides the top system bar for a distraction-free full-screen home."
              enabled={hideStatusBar}
              actionLabel={hideStatusBar ? 'Hidden' : 'Visible'}
              onPress={toggleHideStatusBar}
            />

            <Text style={[styles.sectionLabel, styles.sectionGap]}>
              DIGITAL WELLBEING
            </Text>

            <SettingRow
              title="Usage Breaker"
              description={`${mindfulCount} ${
                mindfulCount === 1 ? 'app' : 'apps'
              } flagged for a 5-second mindful pause before launching.`}
              enabled={mindfulCount > 0}
              actionLabel="Manage Apps"
              onPress={onOpenUsageBreaker}
            />

            <Text style={[styles.sectionLabel, styles.sectionGap]}>
              GLANCEABLES (CALENDAR & WEATHER)
            </Text>

            <SettingRow
              title="Calendar Agenda"
              description={
                hasCalendarPermission
                  ? "Shows today's events card beneath Weather."
                  : "Grant Calendar access to display today's events."
              }
              enabled={calendarEnabled && hasCalendarPermission}
              actionLabel={
                !hasCalendarPermission
                  ? 'Grant Access'
                  : calendarEnabled
                    ? 'On'
                    : 'Off'
              }
              onPress={
                hasCalendarPermission
                  ? onToggleCalendar
                  : onRequestCalendarPermission
              }
            />

            <View style={styles.row}>
              <View style={styles.rowHeader}>
                <View style={styles.statusTitleWrap}>
                  <View
                    style={[
                      styles.statusDot,
                      isGoogleTasksConnected
                        ? styles.dotEnabled
                        : styles.dotPending,
                    ]}
                  />
                  <Text style={styles.rowTitle}>Google Tasks Sync</Text>
                </View>

                {isGoogleTasksConnected ? (
                  <View style={styles.widgetHeaderBtns}>
                    <Pressable
                      onPress={onRefreshGoogleTasks}
                      style={({ pressed }) => [
                        styles.smallBtn,
                        pressed && styles.rowBtnPressed,
                      ]}
                    >
                      <Text style={styles.rowBtnText}>
                        {isGoogleTasksSyncing ? 'Syncing…' : 'Sync'}
                      </Text>
                    </Pressable>
                    <Pressable
                      onPress={onConnectGoogleTasks}
                      disabled={isGoogleTasksConnecting}
                      style={({ pressed }) => [
                        styles.smallBtn,
                        pressed && styles.rowBtnPressed,
                      ]}
                    >
                      <Text style={styles.rowBtnText}>
                        {isGoogleTasksConnecting ? '…' : 'Reconnect'}
                      </Text>
                    </Pressable>
                    <Pressable
                      onPress={onDisconnectGoogleTasks}
                      style={({ pressed }) => [
                        styles.smallBtn,
                        pressed && styles.rowBtnPressed,
                      ]}
                    >
                      <Text style={styles.rowBtnText}>Disconnect</Text>
                    </Pressable>
                  </View>
                ) : (
                  <Pressable
                    onPress={onConnectGoogleTasks}
                    disabled={isGoogleTasksConnecting}
                    style={({ pressed }) => [
                      styles.rowBtn,
                      pressed && styles.rowBtnPressed,
                    ]}
                  >
                    <Text style={styles.rowBtnText}>
                      {isGoogleTasksConnecting
                        ? 'Connecting…'
                        : 'Connect Google Account'}
                    </Text>
                  </Pressable>
                )}
              </View>

              <Text style={styles.rowDesc}>
                {isGoogleTasksConnected
                  ? `Connected${googleUserEmail ? ` as ${googleUserEmail}` : ''} · ${googleTasksCount} ${
                      googleTasksCount === 1 ? 'task' : 'tasks'
                    } due today.`
                  : 'Sign in with Google Play Services to sync today’s Google Tasks.'}
              </Text>

              {googleTasksError ? (
                <Text style={styles.errorText}>{googleTasksError}</Text>
              ) : null}
            </View>

            <View style={styles.row}>
              <View style={styles.rowHeader}>
                <View style={styles.statusTitleWrap}>
                  <View
                    style={[
                      styles.statusDot,
                      weatherEnabled && weatherLocation
                        ? styles.dotEnabled
                        : styles.dotPending,
                    ]}
                  />
                  <Text style={styles.rowTitle}>Weather Glance</Text>
                </View>
                <Pressable
                  onPress={onToggleWeather}
                  style={({ pressed }) => [
                    styles.rowBtn,
                    pressed && styles.rowBtnPressed,
                  ]}
                >
                  <Text style={styles.rowBtnText}>
                    {weatherEnabled ? 'On' : 'Off'}
                  </Text>
                </Pressable>
              </View>

              <Text style={styles.rowDesc}>
                {weatherLocation
                  ? `Location: ${weatherLocation.cityLabel}`
                  : 'Enter a city name or use optional coarse location.'}
              </Text>

              <View style={styles.citySearchRow}>
                <TextInput
                  value={cityQuery}
                  onChangeText={setCityQuery}
                  placeholder="City name (e.g. Bengaluru)…"
                  placeholderTextColor="rgba(245, 245, 245, 0.38)"
                  style={styles.cityInput}
                  returnKeyType="search"
                  onSubmitEditing={() => {
                    void handleSearchCity();
                  }}
                />
                <Pressable
                  onPress={() => {
                    void handleSearchCity();
                  }}
                  style={styles.rowBtn}
                >
                  <Text style={styles.rowBtnText}>Find</Text>
                </Pressable>
              </View>

              <View style={styles.weatherActionRow}>
                <Pressable
                  onPress={() => {
                    void onUseCoarseLocation().then((ok) => {
                      if (!ok) {
                        setCityError('Location unavailable; enter a city name instead.');
                      } else {
                        setCityError('');
                      }
                    });
                  }}
                  style={styles.smallBtn}
                >
                  <Text style={styles.rowBtnText}>Use Coarse Location</Text>
                </Pressable>

                {weatherLocation && (
                  <Pressable
                    onPress={() => {
                      void onRefreshWeather();
                    }}
                    style={styles.smallBtn}
                  >
                    <Text style={styles.rowBtnText}>
                      {isRefreshingWeather ? 'Refreshing…' : 'Refresh'}
                    </Text>
                  </Pressable>
                )}
              </View>

              {cityError ? (
                <Text style={styles.errorText}>{cityError}</Text>
              ) : null}

              {cityResults.map((city) => (
                <Pressable
                  key={city.id}
                  onPress={() => {
                    void onSelectWeatherLocation({
                      latitude: city.latitude,
                      longitude: city.longitude,
                      cityLabel: city.name,
                    });
                    setCityResults([]);
                    setCityQuery('');
                  }}
                  style={styles.cityOption}
                >
                  <Text style={styles.cityOptionText}>
                    {city.name}
                    {city.admin1 ? `, ${city.admin1}` : ''}
                    {city.country ? ` (${city.country})` : ''}
                  </Text>
                </Pressable>
              ))}
            </View>

            <Text style={[styles.sectionLabel, styles.sectionGap]}>
              WIDGET STACK ({widgets.length}/{MAX_WIDGETS})
            </Text>
            <View style={styles.row}>
              <View style={styles.rowHeader}>
                <View style={styles.statusTitleWrap}>
                  <View
                    style={[
                      styles.statusDot,
                      widgetsEnabled && widgets.length > 0
                        ? styles.dotEnabled
                        : styles.dotPending,
                    ]}
                  />
                  <Text style={styles.rowTitle}>Hosted Android Widgets</Text>
                </View>
                <View style={styles.widgetHeaderBtns}>
                  <Pressable onPress={onToggleWidgets} style={styles.rowBtn}>
                    <Text style={styles.rowBtnText}>
                      {widgetsEnabled ? 'On' : 'Off'}
                    </Text>
                  </Pressable>
                  {widgets.length < MAX_WIDGETS && (
                    <Pressable onPress={onOpenWidgetPicker} style={styles.rowBtn}>
                      <Text style={styles.rowBtnText}>Add</Text>
                    </Pressable>
                  )}
                </View>
              </View>

              {widgets.length === 0 ? (
                <Text style={styles.rowDesc}>
                  Add up to {MAX_WIDGETS} Android widgets to swipe horizontally
                  above your favorites.
                </Text>
              ) : (
                <View style={styles.widgetList}>
                  {widgets.map((w) => (
                    <View key={w.appWidgetId} style={styles.widgetRow}>
                      <Text style={styles.widgetName} numberOfLines={1}>
                        {w.label}
                      </Text>
                      <Pressable
                        onPress={() => onRemoveWidget(w.appWidgetId)}
                        hitSlop={8}
                      >
                        <Text style={styles.removeText}>Remove</Text>
                      </Pressable>
                    </View>
                  ))}
                </View>
              )}
            </View>

            <Text style={[styles.sectionLabel, styles.sectionGap]}>
              ICON PACK
            </Text>
            <View style={styles.row}>
              <Pressable
                onPress={() => onSelectIconPack(null)}
                style={({ pressed }) => [
                  styles.packOption,
                  selectedIconPack === null && styles.packOptionActive,
                  pressed && styles.rowBtnPressed,
                ]}
              >
                <Text style={styles.packName}>Built-in (3-Tier Monochrome)</Text>
                {selectedIconPack === null && (
                  <Text style={styles.packCheck}>Active</Text>
                )}
              </Pressable>

              {iconPacks.length === 0 ? (
                <Text style={styles.packHint}>
                  No third-party icon packs detected. Install a pack like Whicons
                  or Lines Free from the Play Store to use it here.
                </Text>
              ) : (
                iconPacks.map((pack) => {
                  const active = selectedIconPack === pack.packageName;
                  return (
                    <Pressable
                      key={pack.packageName}
                      onPress={() => onSelectIconPack(pack.packageName)}
                      style={({ pressed }) => [
                        styles.packOption,
                        active && styles.packOptionActive,
                        pressed && styles.rowBtnPressed,
                      ]}
                    >
                      <View style={styles.packLeft}>
                        {pack.iconUri ? (
                          <Image
                            source={{ uri: pack.iconUri }}
                            style={styles.packIcon}
                            fadeDuration={0}
                          />
                        ) : null}
                        <Text style={styles.packName} numberOfLines={1}>
                          {pack.label}
                        </Text>
                      </View>
                      {active && <Text style={styles.packCheck}>Active</Text>}
                    </Pressable>
                  );
                })
              )}
            </View>

            <Text style={[styles.sectionLabel, styles.sectionGap]}>
              SYSTEM PERMISSIONS
            </Text>

            <SettingRow
              title="Default Home Launcher"
              description="Opens this screen on Home press or swipe up."
              enabled={isDefaultLauncher}
              actionLabel={isDefaultLauncher ? 'Active' : 'Set Default'}
              onPress={onRequestDefaultLauncher}
            />

            <SettingRow
              title="Notification Access"
              description="Inline message previews, swipe-to-dismiss, direct replies, and media controls."
              enabled={permissions.notificationAccessEnabled}
              actionLabel={
                permissions.notificationAccessEnabled ? 'Enabled' : 'Open Settings'
              }
              onPress={onOpenNotificationSettings}
            />

            <SettingRow
              title="Double-Tap to Sleep"
              description="AccessibilityService global lock action (biometric-safe; collects no data)."
              enabled={permissions.accessibilityEnabled}
              actionLabel={
                permissions.accessibilityEnabled ? 'Enabled' : 'Open Settings'
              }
              onPress={onOpenAccessibilitySettings}
            />

            <SettingRow
              title="Double-Tap Gesture"
              description="Double-tap empty background space to lock screen (disable to isolate touches)."
              enabled={doubleTapSleepEnabled}
              actionLabel={doubleTapSleepEnabled ? 'On' : 'Off'}
              onPress={onToggleDoubleTapSleep}
            />

            <Text style={styles.footerCredit}>Weather data by Open-Meteo</Text>
        </ScrollView>
      </Animated.View>
    </Animated.View>
  );
}

function SettingRow({
  title,
  description,
  enabled,
  actionLabel,
  onPress,
}: {
  title: string;
  description: string;
  enabled: boolean;
  actionLabel: string;
  onPress: () => void;
}) {
  return (
    <View style={styles.row}>
      <View style={styles.rowHeader}>
        <View style={styles.statusTitleWrap}>
          <View
            style={[
              styles.statusDot,
              enabled ? styles.dotEnabled : styles.dotPending,
            ]}
          />
          <Text style={styles.rowTitle}>{title}</Text>
        </View>

        <Pressable
          onPress={onPress}
          style={({ pressed }) => [
            styles.rowBtn,
            pressed && styles.rowBtnPressed,
          ]}
        >
          <Text style={styles.rowBtnText}>{actionLabel}</Text>
        </Pressable>
      </View>

      <Text style={styles.rowDesc}>{description}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  modalOverlay: {
    zIndex: 45,
    elevation: 45,
    justifyContent: 'flex-end',
    paddingHorizontal: 16,
  },
  backdrop: {
    backgroundColor: 'rgba(0, 0, 0, 0.48)',
  },
  sheet: {
    maxHeight: '85%',
    flexShrink: 1,
    borderRadius: 20,
    backgroundColor: '#161616',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(245, 245, 245, 0.16)',
    padding: 18,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  title: {
    color: '#F5F5F5',
    fontSize: 17,
    fontWeight: '600',
  },
  doneText: {
    color: '#F5F5F5',
    fontSize: 14,
    fontWeight: '500',
  },
  scrollBody: {
    gap: 10,
    paddingBottom: 40,
  },
  sectionLabel: {
    color: 'rgba(245, 245, 245, 0.48)',
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: 1.5,
    marginBottom: 2,
  },
  sectionGap: {
    marginTop: 8,
  },
  segmentedRow: {
    flexDirection: 'row',
    gap: 8,
  },
  themeGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  themeGridBtn: {
    width: '48.5%',
    paddingVertical: 9,
    paddingHorizontal: 8,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(245, 245, 245, 0.16)',
    backgroundColor: 'rgba(245, 245, 245, 0.04)',
    alignItems: 'center',
  },
  subControlLabel: {
    color: 'rgba(245, 245, 245, 0.48)',
    fontSize: 10,
    fontWeight: '600',
    letterSpacing: 1.3,
    marginTop: 12,
    marginBottom: 6,
  },
  miniChip: {
    flex: 1,
    paddingVertical: 6,
    paddingHorizontal: 6,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(245, 245, 245, 0.16)',
    backgroundColor: 'rgba(245, 245, 245, 0.04)',
    alignItems: 'center',
  },
  miniChipText: {
    color: 'rgba(245, 245, 245, 0.78)',
    fontSize: 11.5,
    fontWeight: '500',
  },
  segmentBtn: {
    flex: 1,
    paddingVertical: 9,
    paddingHorizontal: 8,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(245, 245, 245, 0.16)',
    backgroundColor: 'rgba(245, 245, 245, 0.04)',
    alignItems: 'center',
  },
  segmentBtnActive: {
    backgroundColor: '#F5F5F5',
    borderColor: '#F5F5F5',
  },
  segmentText: {
    color: 'rgba(245, 245, 245, 0.78)',
    fontSize: 12,
    fontWeight: '500',
  },
  segmentTextActive: {
    color: '#0B0B0B',
    fontWeight: '600',
  },
  hintBanner: {
    color: 'rgba(245, 245, 245, 0.68)',
    fontSize: 11.5,
    paddingHorizontal: 4,
  },
  row: {
    borderRadius: 14,
    backgroundColor: 'rgba(245, 245, 245, 0.05)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(245, 245, 245, 0.12)',
    padding: 13,
  },
  rowHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  statusTitleWrap: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  statusDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  dotEnabled: {
    backgroundColor: '#F5F5F5',
  },
  dotPending: {
    backgroundColor: 'rgba(245, 245, 245, 0.35)',
  },
  rowTitle: {
    color: '#F5F5F5',
    fontSize: 14.5,
    fontWeight: '500',
  },
  rowDesc: {
    color: 'rgba(245, 245, 245, 0.56)',
    fontSize: 12,
    lineHeight: 17,
    marginTop: 6,
  },
  rowBtn: {
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(245, 245, 245, 0.32)',
  },
  rowBtnPressed: {
    opacity: 0.65,
  },
  rowBtnText: {
    color: '#F5F5F5',
    fontSize: 12,
    fontWeight: '500',
  },
  smallBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(245, 245, 245, 0.25)',
  },
  citySearchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 10,
  },
  cityInput: {
    flex: 1,
    color: '#F5F5F5',
    fontSize: 13,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
    backgroundColor: 'rgba(245, 245, 245, 0.06)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(245, 245, 245, 0.14)',
  },
  weatherActionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 8,
  },
  errorText: {
    color: 'rgba(245, 245, 245, 0.65)',
    fontSize: 11.5,
    marginTop: 6,
  },
  cityOption: {
    paddingVertical: 8,
    paddingHorizontal: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 'rgba(245, 245, 245, 0.1)',
  },
  cityOptionText: {
    color: '#F5F5F5',
    fontSize: 13,
  },
  widgetHeaderBtns: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  widgetList: {
    marginTop: 10,
    gap: 6,
  },
  widgetRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 4,
  },
  widgetName: {
    color: '#F5F5F5',
    fontSize: 13,
    flex: 1,
    marginRight: 10,
  },
  removeText: {
    color: 'rgba(245, 245, 245, 0.62)',
    fontSize: 12,
  },
  packOption: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderRadius: 10,
  },
  packOptionActive: {
    backgroundColor: 'rgba(245, 245, 245, 0.1)',
  },
  packLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  packIcon: {
    width: 20,
    height: 20,
    borderRadius: 5,
  },
  packName: {
    color: '#F5F5F5',
    fontSize: 13.5,
    fontWeight: '500',
    flex: 1,
  },
  packCheck: {
    color: '#F5F5F5',
    fontSize: 11.5,
    fontWeight: '600',
    opacity: 0.85,
  },
  packHint: {
    color: 'rgba(245, 245, 245, 0.5)',
    fontSize: 11.5,
    lineHeight: 16,
    marginTop: 6,
    paddingHorizontal: 10,
  },
  footerCredit: {
    color: 'rgba(245, 245, 245, 0.4)',
    fontSize: 11,
    textAlign: 'center',
    marginTop: 8,
    paddingBottom: 4,
  },
});
