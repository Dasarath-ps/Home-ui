import { StatusBar } from 'expo-status-bar';
import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  ActivityIndicator,
  AppState,
  BackHandler,
  FlatList,
  Keyboard,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  ToastAndroid,
  useWindowDimensions,
  View,
} from 'react-native';
import {
  Gesture,
  GestureDetector,
  GestureHandlerRootView,
} from 'react-native-gesture-handler';
import {
  SafeAreaProvider,
  useSafeAreaInsets,
} from 'react-native-safe-area-context';
import type {
  GroupedNotification,
  InstalledApp,
} from './modules/launcher-core';
import { AlphabetWaveScrubber } from './src/components/AlphabetWaveScrubber';
import { AppActionModal } from './src/components/AppActionModal';
import { AppRow } from './src/components/AppRow';
import { AppSearchOverlay } from './src/components/AppSearchOverlay';
import { GlanceBar } from './src/components/GlanceBar';
import { InlineReplyModal } from './src/components/InlineReplyModal';
import { MatteDarkBackdrop } from './src/components/MatteDarkBackdrop';
import { MediaCard } from './src/components/MediaCard';
import { MindfulPauseModal } from './src/components/MindfulPauseModal';
import type { IconMode } from './src/components/MonochromeAppIcon';
import { PermissionsSettingsModal } from './src/components/PermissionsSettingsModal';
import { PopupFolderModal } from './src/components/PopupFolderModal';
import { SearchFab } from './src/components/SearchFab';
import { SplitDayClock } from './src/components/SplitDayClock';
import { UsageBreakerModal } from './src/components/UsageBreakerModal';
import { WidgetPickerModal } from './src/components/WidgetPickerModal';
import { WidgetStack } from './src/components/WidgetStack';
import { ThemeProvider, useTheme } from './src/context/ThemeContext';
import { getPreference, setPreference } from './src/db/launcherDb';
import { useCalendarAgenda } from './src/hooks/useCalendarAgenda';
import { useGoogleTasks } from './src/hooks/useGoogleTasks';
import {
  type AlphabetLetter,
  useLauncherApps,
} from './src/hooks/useLauncherApps';
import { useMindfulPause } from './src/hooks/useMindfulPause';
import { useNotificationsAndMedia } from './src/hooks/useNotificationsAndMedia';
import { usePopupFolders } from './src/hooks/usePopupFolders';
import { useWeatherGlance } from './src/hooks/useWeatherGlance';
import { useWidgetStack } from './src/hooks/useWidgetStack';

interface ReplyTarget {
  notification: GroupedNotification;
  appLabel: string;
}

const PREF_ICON_MODE = 'appearance_icon_mode_v2';
const PREF_ICON_PACK = 'appearance_icon_pack_v1';
const PREF_USE_24H = 'appearance_use_24h_v1';
const PREF_DOUBLE_TAP_SLEEP = 'behavior_double_tap_sleep_v1';
const PREF_RECENT_APP_IDS = 'launcher_recent_app_ids_v1';

const LAUNCH_COOLDOWN_MS = 300;
const SETTINGS_REOPEN_COOLDOWN_MS = 280;
const SETTINGS_BACKDROP_GUARD_MS = 400;
const MAX_RECENT_APPS = 12;
const SPLIT_CLOCK_HEIGHT = 106;
const CLOCK_TO_FAVORITES_GAP = 24;
let lastRowTouchTimestamp = 0;

export default function App() {
  return (
    <GestureHandlerRootView style={styles.transparentRoot}>
      <SafeAreaProvider style={styles.transparentRoot}>
        <ThemeProvider>
          <HomeScreen />
        </ThemeProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

function HomeScreen() {
  const insets = useSafeAreaInsets();
  const { height: screenHeight } = useWindowDimensions();
  const { inkColor, mutedInkColor, fonts, hideStatusBar, isDarkInk } =
    useTheme();

  const [iconMode, setIconMode] = useState<IconMode>('monochrome');
  const [selectedIconPack, setSelectedIconPack] = useState<string | null>(null);
  const [use24Hour, setUse24Hour] = useState(false);
  const [doubleTapSleepEnabled, setDoubleTapSleepEnabled] = useState(true);

  const {
    apps,
    iconPacks,
    favoriteApps,
    favoriteIdSet,
    appsByLetter,
    letterAvailability,
    isLoading,
    isDefaultLauncher,
    launchApp,
    openAppInfo,
    toggleFavorite,
    moveFavorite,
    requestDefaultLauncher,
  } = useLauncherApps(selectedIconPack);

  const {
    notifications,
    notificationsByPackage,
    media,
    permissions,
    refreshPermissions,
    replyToNotification,
    dismissNotification,
    mediaPlayPause,
    mediaNext,
    mediaPrevious,
    lockScreen,
    openNotificationListenerSettings,
    openAccessibilitySettings,
  } = useNotificationsAndMedia();

  const {
    calendarEnabled,
    hasCalendarPermission,
    upcomingEvents,
    toggleCalendarEnabled,
    requestCalendarPermission,
  } = useCalendarAgenda();

  const {
    weatherEnabled,
    weatherLocation,
    weather,
    isRefreshingWeather,
    toggleWeatherEnabled,
    setWeatherLocation,
    searchCities,
    useCoarseDeviceLocation,
    refreshWeather,
  } = useWeatherGlance();

  const {
    foldersByParent,
    getCachedShortcuts,
    refreshShortcutsForApp,
    toggleChildInFolder,
  } = usePopupFolders(favoriteApps);
  const {
    isConnected: isGoogleTasksConnected,
    connectedEmail: googleUserEmail,
    isConnecting: isGoogleTasksConnecting,
    isSyncing: isGoogleTasksSyncing,
    tasks: googleTasks,
    visiblePendingTasks,
    remainingIncompleteCount,
    completingIds,
    errorMessage: googleTasksError,
    connectGoogleTasks,
    disconnectGoogleTasks,
    refreshTasks: refreshGoogleTasks,
    toggleTask: toggleGoogleTask,
  } = useGoogleTasks();
  const { mindfulIds, mindfulIdSet, isAppMindful, toggleMindfulApp } =
    useMindfulPause();

  const {
    widgetsEnabled,
    widgets,
    providers,
    isLoadingProviders,
    toggleWidgetsEnabled,
    loadWidgetProviders,
    addWidgetFromProvider,
    removeWidgetById,
  } = useWidgetStack();

  const [activeLetter, setActiveLetter] = useState<AlphabetLetter | null>(null);
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [selectedApp, setSelectedApp] = useState<InstalledApp | null>(null);
  const [popupParentApp, setPopupParentApp] = useState<InstalledApp | null>(null);
  const [pendingMindfulApp, setPendingMindfulApp] =
    useState<InstalledApp | null>(null);
  const [replyTarget, setReplyTarget] = useState<ReplyTarget | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [widgetPickerVisible, setWidgetPickerVisible] = useState(false);
  const [usageBreakerVisible, setUsageBreakerVisible] = useState(false);

  const recentAppIdsRef = useRef<string[]>([]);
  const lastLaunchByPackageRef = useRef<Map<string, number>>(new Map());
  const settingsOpenedAtRef = useRef<number>(0);
  const settingsClosedAtRef = useRef<number>(0);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const [ic, pack, h24, dts, recentRaw] = await Promise.all([
        getPreference(PREF_ICON_MODE),
        getPreference(PREF_ICON_PACK),
        getPreference(PREF_USE_24H),
        getPreference(PREF_DOUBLE_TAP_SLEEP),
        getPreference(PREF_RECENT_APP_IDS),
      ]);
      if (cancelled) return;
      if (ic === 'monochrome' || ic === 'color' || ic === 'dots') {
        setIconMode(ic);
      }
      if (pack) {
        setSelectedIconPack(pack);
      }
      if (h24 === '1' || h24 === '0') {
        setUse24Hour(h24 === '1');
      }
      if (dts === '1' || dts === '0') {
        setDoubleTapSleepEnabled(dts === '1');
      }
      if (recentRaw) {
        try {
          const parsed = JSON.parse(recentRaw);
          if (Array.isArray(parsed)) {
            recentAppIdsRef.current = parsed.filter(
              (id): id is string => typeof id === 'string'
            );
          }
        } catch {
          // Ignore malformed recent list
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const handleSelectIconMode = useCallback((mode: IconMode) => {
    setIconMode(mode);
    void setPreference(PREF_ICON_MODE, mode);
  }, []);

  const handleSelectIconPack = useCallback((pkg: string | null) => {
    setSelectedIconPack(pkg);
    void setPreference(PREF_ICON_PACK, pkg ?? '');
  }, []);

  const toggle24Hour = useCallback(() => {
    setUse24Hour((prev) => {
      const next = !prev;
      void setPreference(PREF_USE_24H, next ? '1' : '0');
      return next;
    });
  }, []);

  const toggleDoubleTapSleep = useCallback(() => {
    setDoubleTapSleepEnabled((prev) => {
      const next = !prev;
      void setPreference(PREF_DOUBLE_TAP_SLEEP, next ? '1' : '0');
      return next;
    });
  }, []);

  const handleRowTouchStart = useCallback(() => {
    lastRowTouchTimestamp = Date.now();
  }, []);

  const resetToFavorites = useCallback(() => {
    setActiveLetter(null);
    setIsSearchOpen(false);
    Keyboard.dismiss();
  }, []);

  const openSettings = useCallback((source: string) => {
    const now = Date.now();
    if (now - settingsClosedAtRef.current < SETTINGS_REOPEN_COOLDOWN_MS) {
      if (__DEV__) {
        console.log('[SettingsDebug] open_reopen_cooldown', source);
      }
      return;
    }

    // Close lingering transient overlays so Settings always opens cleanly
    setPopupParentApp(null);
    setIsSearchOpen(false);
    setSelectedApp(null);
    setReplyTarget(null);
    Keyboard.dismiss();

    settingsOpenedAtRef.current = now;
    setSettingsOpen(true);
    if (__DEV__) {
      console.log('[SettingsDebug] open', source);
    }
  }, []);

  const closeSettings = useCallback(
    (source: 'done' | 'backdrop' | 'back' | 'submodal' = 'done') => {
      if (
        source === 'backdrop' &&
        Date.now() - settingsOpenedAtRef.current < SETTINGS_BACKDROP_GUARD_MS
      ) {
        if (__DEV__) {
          console.log('[SettingsDebug] backdrop_guard_ignored');
        }
        return;
      }
      settingsClosedAtRef.current = Date.now();
      setSettingsOpen(false);
      if (__DEV__) {
        console.log('[SettingsDebug] close_source', source);
      }
    },
    []
  );

  const handleOpenSettings = useCallback(() => {
    openSettings('clock_or_glance');
  }, [openSettings]);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (pendingMindfulApp) {
        setPendingMindfulApp(null);
        return true;
      }
      if (usageBreakerVisible) {
        setUsageBreakerVisible(false);
        return true;
      }
      if (widgetPickerVisible) {
        setWidgetPickerVisible(false);
        return true;
      }
      if (popupParentApp) {
        setPopupParentApp(null);
        return true;
      }
      if (replyTarget) {
        setReplyTarget(null);
        return true;
      }
      if (settingsOpen) {
        closeSettings('back');
        return true;
      }
      if (selectedApp) {
        setSelectedApp(null);
        return true;
      }
      if (isSearchOpen || activeLetter !== null) {
        resetToFavorites();
        return true;
      }
      return true;
    });
    return () => sub.remove();
  }, [
    pendingMindfulApp,
    usageBreakerVisible,
    widgetPickerVisible,
    popupParentApp,
    selectedApp,
    replyTarget,
    settingsOpen,
    closeSettings,
    isSearchOpen,
    activeLetter,
    resetToFavorites,
  ]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        lastRowTouchTimestamp = 0;
      }
    });
    return () => sub.remove();
  }, []);

  useEffect(() => {
    if (!settingsOpen) return undefined;
    let timerId: ReturnType<typeof setTimeout> | null = null;
    const rafId = requestAnimationFrame(() => {
      timerId = setTimeout(() => {
        refreshPermissions();
      }, 170);
    });
    return () => {
      cancelAnimationFrame(rafId);
      if (timerId) clearTimeout(timerId);
    };
  }, [refreshPermissions, settingsOpen]);

  const handleScrubStart = useCallback(() => {
    setIsSearchOpen(false);
    Keyboard.dismiss();
  }, []);

  const handleActiveLetterChange = useCallback((letter: AlphabetLetter) => {
    setActiveLetter(letter);
  }, []);

  const handleOpenSearchMenu = useCallback(() => {
    setIsSearchOpen(true);
  }, []);

  const handleCloseSearch = useCallback(() => {
    setIsSearchOpen(false);
  }, []);

  const getRecentAppIds = useCallback(() => recentAppIdsRef.current, []);

  const executeAppLaunch = useCallback(
    (app: InstalledApp) => {
      const now = Date.now();
      const lastTs = lastLaunchByPackageRef.current.get(app.packageName) ?? 0;
      if (now - lastTs < LAUNCH_COOLDOWN_MS) {
        return;
      }
      lastLaunchByPackageRef.current.set(app.packageName, now);

      try {
        launchApp(app);
        const nextRecent = [
          app.id,
          ...recentAppIdsRef.current.filter((id) => id !== app.id),
        ].slice(0, MAX_RECENT_APPS);
        recentAppIdsRef.current = nextRecent;
        void setPreference(PREF_RECENT_APP_IDS, JSON.stringify(nextRecent));

        if (activeLetter !== null) {
          setActiveLetter(null);
        }
      } catch (error) {
        const message =
          error instanceof Error ? error.message : 'Unable to open app.';
        if (Platform.OS === 'android') {
          ToastAndroid.show(
            `Could not open ${app.label}: ${message}`,
            ToastAndroid.SHORT
          );
        }
      }
    },
    [activeLetter, launchApp]
  );

  const handleLaunchApp = useCallback(
    (app: InstalledApp) => {
      if (isAppMindful(app.id)) {
        setPendingMindfulApp(app);
        return;
      }
      executeAppLaunch(app);
    },
    [executeAppLaunch, isAppMindful]
  );

  const handleDismissNotification = useCallback(
    (key: string) => {
      void dismissNotification(key);
    },
    [dismissNotification]
  );

  const handleMediaPlayPause = useCallback(() => {
    void mediaPlayPause();
  }, [mediaPlayPause]);

  const handleMediaNext = useCallback(() => {
    void mediaNext();
  }, [mediaNext]);

  const handleMediaPrevious = useCallback(() => {
    void mediaPrevious();
  }, [mediaPrevious]);

  const handleRequestCalendarPermission = useCallback(() => {
    void requestCalendarPermission();
  }, [requestCalendarPermission]);

  const handleToggleGoogleTask = useCallback(
    (task: (typeof googleTasks)[number]) => {
      void toggleGoogleTask(task);
    },
    [toggleGoogleTask]
  );

  const handleOpenPackage = useCallback(
    (packageName: string) => {
      const match = apps.find((a) => a.packageName === packageName);
      if (match) {
        void handleLaunchApp(match);
      }
    },
    [apps, handleLaunchApp]
  );

  const handleStartReply = useCallback(
    (notification: GroupedNotification, appLabel: string) => {
      setReplyTarget({ notification, appLabel });
    },
    []
  );

  const handleOpenWidgetPicker = useCallback(() => {
    closeSettings('submodal');
    setWidgetPickerVisible(true);
    void loadWidgetProviders();
  }, [closeSettings, loadWidgetProviders]);

  const handleOpenUsageBreaker = useCallback(() => {
    closeSettings('submodal');
    setUsageBreakerVisible(true);
  }, [closeSettings]);

  const handleDoubleTapSleep = useCallback(async () => {
    if (Date.now() - lastRowTouchTimestamp < 250) {
      return;
    }
    if (
      settingsOpen ||
      isSearchOpen ||
      activeLetter !== null ||
      selectedApp ||
      replyTarget ||
      popupParentApp ||
      widgetPickerVisible ||
      usageBreakerVisible ||
      pendingMindfulApp
    ) {
      return;
    }
    const locked = await lockScreen();
    if (!locked) {
      openSettings('sleep_fallback');
    }
  }, [
    activeLetter,
    isSearchOpen,
    lockScreen,
    openSettings,
    pendingMindfulApp,
    popupParentApp,
    replyTarget,
    selectedApp,
    settingsOpen,
    usageBreakerVisible,
    widgetPickerVisible,
  ]);

  const handleLongPressEmptySpace = useCallback(() => {
    if (__DEV__) {
      console.log('[SettingsDebug] longPress_start');
    }
    if (Date.now() - lastRowTouchTimestamp < 180) {
      if (__DEV__) {
        console.log('[SettingsDebug] blocked_by_recent_row_touch');
      }
      return;
    }
    if (
      settingsOpen ||
      selectedApp ||
      replyTarget ||
      isSearchOpen ||
      popupParentApp ||
      widgetPickerVisible ||
      usageBreakerVisible ||
      pendingMindfulApp
    ) {
      if (__DEV__) {
        console.log('[SettingsDebug] blocked_by_overlay', {
          settingsOpen,
          isSearchOpen,
          hasSelectedApp: Boolean(selectedApp),
          hasPopup: Boolean(popupParentApp),
          hasReply: Boolean(replyTarget),
          widgetPickerVisible,
          usageBreakerVisible,
          hasMindful: Boolean(pendingMindfulApp),
        });
      }
      return;
    }
    openSettings('background_long_press');
  }, [
    isSearchOpen,
    openSettings,
    pendingMindfulApp,
    popupParentApp,
    replyTarget,
    selectedApp,
    settingsOpen,
    usageBreakerVisible,
    widgetPickerVisible,
  ]);

  const isAnyOverlayOpen =
    settingsOpen ||
    Boolean(selectedApp) ||
    Boolean(popupParentApp) ||
    Boolean(replyTarget) ||
    widgetPickerVisible ||
    usageBreakerVisible ||
    Boolean(pendingMindfulApp);

  const createBackgroundGesture = useCallback(() => {
    const longPressGesture = Gesture.LongPress()
      .enabled(!isAnyOverlayOpen && !isSearchOpen)
      .minDuration(450)
      .maxDistance(24)
      .runOnJS(true)
      .onStart(() => {
        handleLongPressEmptySpace();
      });

    const doubleTapGesture = Gesture.Tap()
      .enabled(!isAnyOverlayOpen && !isSearchOpen && doubleTapSleepEnabled)
      .numberOfTaps(2)
      .maxDelay(260)
      .runOnJS(true)
      .onEnd((_event, success) => {
        if (success) {
          void handleDoubleTapSleep();
        }
      });

    return Gesture.Exclusive(longPressGesture, doubleTapGesture);
  }, [
    doubleTapSleepEnabled,
    handleDoubleTapSleep,
    handleLongPressEmptySpace,
    isAnyOverlayOpen,
    isSearchOpen,
  ]);

  const backgroundGesture = useMemo(
    () => createBackgroundGesture(),
    [createBackgroundGesture]
  );

  // Separate Gesture instance for empty footer below Favorites so RNGH never shares one object across two detectors
  const footerBackgroundGesture = useMemo(
    () => createBackgroundGesture(),
    [createBackgroundGesture]
  );

  const appsByPackage = useMemo(() => {
    const map = new Map<string, InstalledApp>();
    for (const app of apps) {
      if (!map.has(app.packageName)) {
        map.set(app.packageName, app);
      }
    }
    return map;
  }, [apps]);

  const favoritePackageSet = useMemo(() => {
    const set = new Set<string>();
    for (const app of favoriteApps) {
      set.add(app.packageName);
    }
    return set;
  }, [favoriteApps]);

  const unpinnedAlerts = useMemo(() => {
    if (notifications.length === 0) return [];
    const alerts: { app: InstalledApp; notification: GroupedNotification }[] = [];
    for (const notif of notifications) {
      if (favoritePackageSet.has(notif.packageName)) continue;
      const app = appsByPackage.get(notif.packageName);
      if (!app) continue;
      alerts.push({ app, notification: notif });
      if (alerts.length >= 2) break;
    }
    return alerts;
  }, [appsByPackage, favoritePackageSet, notifications]);

  const letterApps = useMemo(() => {
    if (!activeLetter) return [];
    return appsByLetter.get(activeLetter) ?? [];
  }, [activeLetter, appsByLetter]);

  const selectedFavIndex = useMemo(() => {
    if (!selectedApp) return -1;
    return favoriteApps.findIndex((a) => a.id === selectedApp.id);
  }, [favoriteApps, selectedApp]);

  const hasGlanceOrWidget =
    (weatherEnabled && weather !== null) ||
    calendarEnabled ||
    isGoogleTasksConnected ||
    (widgetsEnabled && widgets.length > 0);

  const clockMarginTop = Math.max(
    20,
    Math.round(screenHeight * (hasGlanceOrWidget ? 0.11 : 0.2)) - insets.top
  );
  const scrubberTop =
    insets.top + clockMarginTop + SPLIT_CLOCK_HEIGHT + CLOCK_TO_FAVORITES_GAP;
  const scrubberBottom = Math.max(insets.bottom, 16) + 12;

  const renderAppItem = useCallback(
    ({ item }: { item: InstalledApp }) => {
      const isFav = favoriteIdSet.has(item.id);
      return (
        <AppRow
          app={item}
          iconMode={iconMode}
          isFavorite={isFav}
          showFavoriteBadge={activeLetter !== null}
          folderItemCount={isFav ? (foldersByParent[item.id]?.length ?? 0) : 0}
          notification={notificationsByPackage.get(item.packageName)}
          onRowTouchStart={handleRowTouchStart}
          onPress={handleLaunchApp}
          onLongPress={setSelectedApp}
          onOpenPopupFolder={
            isFav && activeLetter === null ? setPopupParentApp : undefined
          }
          onDismissNotification={handleDismissNotification}
          onStartReply={handleStartReply}
        />
      );
    },
    [
      activeLetter,
      favoriteIdSet,
      foldersByParent,
      handleDismissNotification,
      handleLaunchApp,
      handleRowTouchStart,
      handleStartReply,
      iconMode,
      notificationsByPackage,
    ]
  );

  const keyExtractor = useCallback((item: InstalledApp) => item.id, []);
  const clockWrapStyle = useMemo(
    () => ({ marginTop: clockMarginTop }),
    [clockMarginTop]
  );
  const foregroundContainerStyle = useMemo(
    () => [
      styles.flexOne,
      {
        paddingTop: insets.top,
        paddingBottom: Math.max(insets.bottom, 12),
      },
    ],
    [insets.bottom, insets.top]
  );

  return (
    <View style={styles.container}>
      <StatusBar hidden={hideStatusBar} style={isDarkInk ? 'dark' : 'light'} />
      <MatteDarkBackdrop />

      {/* Dedicated background gesture layer behind interactive foreground UI */}
      <GestureDetector gesture={backgroundGesture}>
        <View style={StyleSheet.absoluteFill} />
      </GestureDetector>

      <View pointerEvents="box-none" style={foregroundContainerStyle}>
        <View style={clockWrapStyle} pointerEvents="box-none">
          <SplitDayClock
            use24Hour={use24Hour}
            onLongPress={handleOpenSettings}
          />
        </View>

        {activeLetter === null && (
          <View pointerEvents="box-none">
            <GlanceBar
              weatherEnabled={weatherEnabled}
              weather={weather}
              calendarEnabled={calendarEnabled}
              hasCalendarPermission={hasCalendarPermission}
              upcomingEvents={upcomingEvents}
              isTasksConnected={isGoogleTasksConnected}
              visiblePendingTasks={visiblePendingTasks}
              remainingIncompleteCount={remainingIncompleteCount}
              completingIds={completingIds}
              tasksError={googleTasksError}
              onPressWeather={handleOpenSettings}
              onPressConnectTasks={handleOpenSettings}
              onPressGrantCalendar={handleRequestCalendarPermission}
              onToggleTask={handleToggleGoogleTask}
              onTouchStart={handleRowTouchStart}
            />

            <WidgetStack enabled={widgetsEnabled} widgets={widgets} />

            <MediaCard
              media={media}
              onPlayPause={handleMediaPlayPause}
              onNext={handleMediaNext}
              onPrevious={handleMediaPrevious}
              onOpenApp={handleOpenPackage}
            />
          </View>
        )}

        <View style={styles.listArea} pointerEvents="box-none">
          {isLoading ? (
            <View style={styles.centerState}>
              <ActivityIndicator color={inkColor} size="small" />
            </View>
          ) : activeLetter !== null ? (
            <View style={styles.flexOne} pointerEvents="box-none">
              <View style={styles.sectionHeader}>
                <Text
                  style={[
                    styles.letterHeading,
                    { color: inkColor, fontFamily: fonts.display },
                  ]}
                >
                  {activeLetter}
                </Text>
                <Pressable onPress={resetToFavorites} hitSlop={12}>
                  <Text
                    style={[
                      styles.headerActionText,
                      { color: mutedInkColor, fontFamily: fonts.medium },
                    ]}
                  >
                    Favorites
                  </Text>
                </Pressable>
              </View>

              <FlatList
                data={letterApps}
                keyExtractor={keyExtractor}
                renderItem={renderAppItem}
                keyboardShouldPersistTaps="handled"
                contentContainerStyle={styles.scrollContent}
                ListEmptyComponent={
                  <Text
                    style={[
                      styles.emptyText,
                      { color: mutedInkColor, fontFamily: fonts.regular },
                    ]}
                  >
                    No apps under {activeLetter}
                  </Text>
                }
              />
            </View>
          ) : (
            <FlatList
              data={favoriteApps}
              keyExtractor={keyExtractor}
              renderItem={renderAppItem}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={styles.favoritesContent}
              ListFooterComponentStyle={styles.favoritesFooterGrow}
              showsVerticalScrollIndicator={false}
              ListHeaderComponent={
                unpinnedAlerts.length > 0 ? (
                  <View style={styles.alertsSection} pointerEvents="box-none">
                    {unpinnedAlerts.map(({ app, notification }) => (
                      <View
                        key={`alert-${notification.latestKey}`}
                        style={styles.alertRowWrap}
                        pointerEvents="box-none"
                      >
                        <AppRow
                          app={app}
                          iconMode={iconMode}
                          notification={notification}
                          onRowTouchStart={handleRowTouchStart}
                          onPress={handleLaunchApp}
                          onLongPress={setSelectedApp}
                          onDismissNotification={(key) => {
                            void dismissNotification(key);
                          }}
                          onStartReply={handleStartReply}
                        />
                      </View>
                    ))}
                  </View>
                ) : undefined
              }
              ListEmptyComponent={
                <View style={styles.emptyFavorites}>
                  <Text
                    style={[
                      styles.emptyText,
                      { color: mutedInkColor, fontFamily: fonts.regular },
                    ]}
                  >
                    Scrub A–Z and long-press any app to pin it here.
                  </Text>
                </View>
              }
              ListFooterComponent={
                <GestureDetector gesture={footerBackgroundGesture}>
                  <View style={styles.favoritesFooterSpace} />
                </GestureDetector>
              }
            />
          )}
        </View>
      </View>

      <AlphabetWaveScrubber
        topOffset={scrubberTop}
        bottomOffset={scrubberBottom}
        disabled={isAnyOverlayOpen || isSearchOpen}
        letterAvailability={letterAvailability}
        activeLetter={activeLetter}
        onActiveLetterChange={handleActiveLetterChange}
        onSelectFavorites={resetToFavorites}
        onOpenSearchMenu={handleOpenSearchMenu}
        onScrubStart={handleScrubStart}
      />

      <SearchFab
        visible={!isAnyOverlayOpen && !isSearchOpen}
        onPress={handleOpenSearchMenu}
      />

      <AppSearchOverlay
        isOpen={isSearchOpen}
        apps={apps}
        iconMode={iconMode}
        getRecentAppIds={getRecentAppIds}
        onClose={handleCloseSearch}
        onLaunchApp={handleLaunchApp}
        onLongPressApp={setSelectedApp}
      />

      <AppActionModal
        app={selectedApp}
        iconMode={iconMode}
        isFavorite={selectedApp ? favoriteIdSet.has(selectedApp.id) : false}
        canMoveUp={selectedFavIndex > 0}
        canMoveDown={
          selectedFavIndex !== -1 && selectedFavIndex < favoriteApps.length - 1
        }
        onClose={() => setSelectedApp(null)}
        onToggleFavorite={toggleFavorite}
        onMoveFavorite={moveFavorite}
        onOpenAppInfo={openAppInfo}
      />

      <PopupFolderModal
        parentApp={popupParentApp}
        allApps={apps}
        folderChildIdsByParent={foldersByParent}
        getCachedShortcuts={getCachedShortcuts}
        onRefreshShortcuts={refreshShortcutsForApp}
        iconMode={iconMode}
        onClose={() => setPopupParentApp(null)}
        onLaunchApp={(app) => {
          void handleLaunchApp(app);
        }}
        onToggleChildApp={(parentId, childId) => {
          void toggleChildInFolder(parentId, childId);
        }}
      />

      <MindfulPauseModal
        key={pendingMindfulApp?.id ?? 'mindful-closed'}
        app={pendingMindfulApp}
        onCancel={() => setPendingMindfulApp(null)}
        onContinue={(app) => {
          setPendingMindfulApp(null);
          void executeAppLaunch(app);
        }}
      />

      <InlineReplyModal
        key={replyTarget?.notification.latestKey ?? 'reply-closed'}
        notification={replyTarget?.notification ?? null}
        appLabel={replyTarget?.appLabel}
        onClose={() => setReplyTarget(null)}
        onSendReply={replyToNotification}
      />

      <WidgetPickerModal
        visible={widgetPickerVisible}
        providers={providers}
        isLoading={isLoadingProviders}
        onClose={() => setWidgetPickerVisible(false)}
        onPickProvider={async (provider) => {
          setWidgetPickerVisible(false);
          await addWidgetFromProvider(provider);
        }}
      />

      <UsageBreakerModal
        visible={usageBreakerVisible}
        apps={apps}
        mindfulIdSet={mindfulIdSet}
        iconMode={iconMode}
        onClose={() => setUsageBreakerVisible(false)}
        onToggleMindfulApp={(appId) => {
          void toggleMindfulApp(appId);
        }}
      />

      <PermissionsSettingsModal
        visible={settingsOpen}
        isDefaultLauncher={isDefaultLauncher}
        permissions={permissions}
        iconMode={iconMode}
        iconPacks={iconPacks}
        selectedIconPack={selectedIconPack}
        use24Hour={use24Hour}
        calendarEnabled={calendarEnabled}
        hasCalendarPermission={hasCalendarPermission}
        weatherEnabled={weatherEnabled}
        weatherLocation={weatherLocation}
        isRefreshingWeather={isRefreshingWeather}
        widgetsEnabled={widgetsEnabled}
        widgets={widgets}
        mindfulCount={mindfulIds.length}
        isGoogleTasksConnected={isGoogleTasksConnected}
        googleUserEmail={googleUserEmail}
        isGoogleTasksConnecting={isGoogleTasksConnecting}
        isGoogleTasksSyncing={isGoogleTasksSyncing}
        googleTasksCount={googleTasks.length}
        googleTasksError={googleTasksError}
        doubleTapSleepEnabled={doubleTapSleepEnabled}
        onClose={closeSettings}
        onSelectIconMode={handleSelectIconMode}
        onSelectIconPack={handleSelectIconPack}
        onToggle24Hour={toggle24Hour}
        onToggleDoubleTapSleep={toggleDoubleTapSleep}
        onToggleCalendar={toggleCalendarEnabled}
        onRequestCalendarPermission={() => {
          void requestCalendarPermission();
        }}
        onConnectGoogleTasks={() => {
          void connectGoogleTasks();
        }}
        onDisconnectGoogleTasks={() => {
          void disconnectGoogleTasks();
        }}
        onRefreshGoogleTasks={() => {
          void refreshGoogleTasks();
        }}
        onToggleWeather={toggleWeatherEnabled}
        onSearchCities={searchCities}
        onSelectWeatherLocation={setWeatherLocation}
        onUseCoarseLocation={useCoarseDeviceLocation}
        onRefreshWeather={refreshWeather}
        onToggleWidgets={toggleWidgetsEnabled}
        onOpenWidgetPicker={handleOpenWidgetPicker}
        onRemoveWidget={(appWidgetId) => {
          void removeWidgetById(appWidgetId);
        }}
        onOpenUsageBreaker={handleOpenUsageBreaker}
        onRequestDefaultLauncher={requestDefaultLauncher}
        onOpenNotificationSettings={() => {
          void openNotificationListenerSettings();
        }}
        onOpenAccessibilitySettings={() => {
          void openAccessibilitySettings();
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  transparentRoot: {
    flex: 1,
    backgroundColor: 'transparent',
  },
  container: {
    flex: 1,
    backgroundColor: 'transparent',
  },
  flexOne: {
    flex: 1,
  },
  listArea: {
    flex: 1,
    marginTop: CLOCK_TO_FAVORITES_GAP,
  },
  favoritesContent: {
    flexGrow: 1,
    paddingBottom: 32,
  },
  favoritesFooterGrow: {
    flexGrow: 1,
  },
  favoritesFooterSpace: {
    flex: 1,
    minHeight: 180,
  },
  alertsSection: {
    marginBottom: 24,
    gap: 20,
  },
  alertRowWrap: {
    opacity: 0.9,
  },
  scrollContent: {
    paddingBottom: 36,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingLeft: 48,
    paddingRight: 54,
    paddingBottom: 18,
  },
  letterHeading: {
    fontSize: 22,
    letterSpacing: 4,
  },
  headerActionText: {
    fontSize: 13,
    letterSpacing: 0.4,
  },
  centerState: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyFavorites: {
    paddingLeft: 48,
    paddingRight: 64,
  },
  emptyText: {
    fontSize: 14,
    lineHeight: 20,
    paddingLeft: 48,
    paddingRight: 64,
  },
});
