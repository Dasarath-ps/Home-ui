import { Feather } from '@expo/vector-icons';
import React, {
  type ComponentRef,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  BackHandler,
  FlatList,
  Keyboard,
  Platform,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Pressable } from 'react-native-gesture-handler';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { InstalledApp } from '../../modules/launcher-core';
import { useTheme } from '../context/ThemeContext';
import { type IconMode, MonochromeAppIcon } from './MonochromeAppIcon';

interface AppSearchOverlayProps {
  isOpen: boolean;
  apps: InstalledApp[];
  iconMode: IconMode;
  getRecentAppIds: () => string[];
  onClose: () => void;
  onLaunchApp: (app: InstalledApp) => void;
  onLongPressApp: (app: InstalledApp) => void;
}

const RECENT_LIMIT = 6;
const ANIM_DURATION_MS = 140;
const CLEAR_HIT_SLOP = { top: 8, bottom: 8, left: 8, right: 8 };

function buildInitials(label: string): string {
  const words = label
    .trim()
    .split(/[\s\-_.]+/)
    .filter(Boolean);
  const wordInitials = words.map((w) => w[0] ?? '').join('').toLowerCase();

  // Also capture camelCase transitions (e.g. "YouTube" -> "yt", "WhatsApp" -> "wa")
  let camelInitials = '';
  for (let i = 0; i < label.length; i++) {
    const ch = label[i];
    if (i === 0 || (ch >= 'A' && ch <= 'Z')) {
      if ((ch >= 'A' && ch <= 'Z') || (ch >= 'a' && ch <= 'z')) {
        camelInitials += ch.toLowerCase();
      }
    }
  }
  return `${wordInitials}|${camelInitials}`;
}

function getMatchTier(app: InstalledApp, queryLower: string): number | null {
  const labelLower = app.label.toLowerCase();
  if (labelLower.startsWith(queryLower)) {
    return 0;
  }

  const labelWords = labelLower.split(/[\s\-_.]+/).filter(Boolean);
  if (labelWords.some((word) => word.startsWith(queryLower))) {
    return 1;
  }

  const initialsPair = buildInitials(app.label);
  const [wordInitials, camelInitials] = initialsPair.split('|');
  if (
    (wordInitials && wordInitials.startsWith(queryLower)) ||
    (camelInitials && camelInitials.startsWith(queryLower))
  ) {
    return 1;
  }

  if (labelLower.includes(queryLower)) {
    return 2;
  }

  const pkgWords = app.packageName.toLowerCase().split(/[._-]+/).filter(Boolean);
  if (pkgWords.some((token) => token.startsWith(queryLower) || token.includes(queryLower))) {
    return 3;
  }

  return null;
}

interface SearchResultRowProps {
  app: InstalledApp;
  iconMode: IconMode;
  isTopMatch: boolean;
  fontRegular: string;
  fontMedium: string;
  onPress: (app: InstalledApp) => void;
  onLongPress: (app: InstalledApp) => void;
}

const SearchResultRow = React.memo(function SearchResultRow({
  app,
  iconMode,
  isTopMatch,
  fontRegular,
  fontMedium,
  onPress,
  onLongPress,
}: SearchResultRowProps) {
  const handlePress = useCallback(() => {
    onPress(app);
  }, [app, onPress]);

  const handleLongPress = useCallback(() => {
    onLongPress(app);
  }, [app, onLongPress]);

  return (
    <Pressable
      onPress={handlePress}
      onLongPress={handleLongPress}
      delayLongPress={360}
      style={({ pressed }) => [
        styles.resultRow,
        isTopMatch && styles.topMatchRow,
        app.isQuietMode && styles.quietRow,
        pressed && styles.resultRowPressed,
      ]}
    >
      <View style={styles.iconSlot}>
        <MonochromeAppIcon
          packageName={app.packageName}
          label={app.label}
          iconUri={app.iconUri}
          monochromeIconUri={app.monochromeIconUri}
          packIconUri={app.packIconUri}
          iconMode={iconMode}
        />
      </View>

      <View style={styles.resultTextGroup}>
        <Text
          style={[styles.resultLabel, { fontFamily: fontMedium }]}
          numberOfLines={1}
          ellipsizeMode="tail"
        >
          {app.label}
        </Text>
        {app.profileType !== 'personal' ? (
          <Text style={[styles.resultMeta, { fontFamily: fontRegular }]}>
            {app.profileType === 'private' ? 'Private' : 'Work'}
          </Text>
        ) : null}
      </View>

      {isTopMatch ? (
        <Feather
          name="corner-down-left"
          size={15}
          color="rgba(245, 245, 245, 0.45)"
        />
      ) : null}
    </Pressable>
  );
});

export const AppSearchOverlay = React.memo(function AppSearchOverlay({
  isOpen,
  apps,
  iconMode,
  getRecentAppIds,
  onClose,
  onLaunchApp,
  onLongPressApp,
}: AppSearchOverlayProps) {
  const insets = useSafeAreaInsets();
  const { fonts } = useTheme();

  const [query, setQuery] = useState('');
  const [recentIdsSnapshot, setRecentIdsSnapshot] = useState<string[]>([]);
  const [keyboardOffset, setKeyboardOffset] = useState(0);

  const inputRef = useRef<ComponentRef<typeof TextInput>>(null);
  const overlayBottomRef = useRef<number>(0);

  const openProgress = useSharedValue(0);

  const handleDismiss = useCallback(() => {
    Keyboard.dismiss();
    onClose();
  }, [onClose]);

  useEffect(() => {
    cancelAnimation(openProgress);
    openProgress.value = withTiming(isOpen ? 1 : 0, {
      duration: ANIM_DURATION_MS,
    });

    if (isOpen) {
      setRecentIdsSnapshot(getRecentAppIds());
      let focusTimer: ReturnType<typeof setTimeout> | null = null;
      const rafId = requestAnimationFrame(() => {
        inputRef.current?.focus();
        focusTimer = setTimeout(() => {
          inputRef.current?.focus();
        }, 45);
      });
      return () => {
        cancelAnimationFrame(rafId);
        if (focusTimer) clearTimeout(focusTimer);
      };
    }

    setQuery('');
    setKeyboardOffset(0);
    return undefined;
  }, [getRecentAppIds, isOpen, openProgress]);

  useEffect(() => {
    if (!isOpen) return undefined;

    const showEvent =
      Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent =
      Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';

    const showSub = Keyboard.addListener(showEvent, (event) => {
      const kbHeight = Math.max(0, event.endCoordinates?.height ?? 0);
      const kbScreenY = event.endCoordinates?.screenY ?? 0;
      const overlayBottom = overlayBottomRef.current;

      // Avoid double padding if Android adjustResize already shrank the root container
      if (overlayBottom > 0 && kbScreenY > 0) {
        const overlap = overlayBottom - kbScreenY;
        setKeyboardOffset(overlap > 24 ? overlap : 0);
      } else {
        setKeyboardOffset(kbHeight);
      }
    });

    const hideSub = Keyboard.addListener(hideEvent, () => {
      setKeyboardOffset(0);
    });

    const backSub = BackHandler.addEventListener('hardwareBackPress', () => {
      handleDismiss();
      return true;
    });

    return () => {
      showSub.remove();
      hideSub.remove();
      backSub.remove();
    };
  }, [handleDismiss, isOpen]);

  const results = useMemo(() => {
    const trimmed = query.trim().toLowerCase();
    const recentOrder = new Map<string, number>();
    recentIdsSnapshot.forEach((id, index) => {
      recentOrder.set(id, index);
    });

    if (!trimmed) {
      const appById = new Map<string, InstalledApp>();
      for (const app of apps) {
        appById.set(app.id, app);
      }

      const recentApps: InstalledApp[] = [];
      const seen = new Set<string>();
      for (const id of recentIdsSnapshot) {
        const matched = appById.get(id);
        if (matched && !seen.has(matched.id)) {
          recentApps.push(matched);
          seen.add(matched.id);
          if (recentApps.length >= RECENT_LIMIT) break;
        }
      }

      if (recentApps.length < RECENT_LIMIT) {
        for (const app of apps) {
          if (!seen.has(app.id)) {
            recentApps.push(app);
            seen.add(app.id);
            if (recentApps.length >= RECENT_LIMIT) break;
          }
        }
      }

      return recentApps;
    }

    const scored: { app: InstalledApp; tier: number; recentRank: number }[] = [];
    for (const app of apps) {
      const tier = getMatchTier(app, trimmed);
      if (tier !== null) {
        scored.push({
          app,
          tier,
          recentRank: recentOrder.get(app.id) ?? 9999,
        });
      }
    }

    scored.sort((a, b) => {
      if (a.tier !== b.tier) return a.tier - b.tier;
      if (a.recentRank !== b.recentRank) return a.recentRank - b.recentRank;
      if (a.app.label.length !== b.app.label.length) {
        return a.app.label.length - b.app.label.length;
      }
      return a.app.label.localeCompare(b.app.label);
    });

    return scored.map((entry) => entry.app);
  }, [apps, query, recentIdsSnapshot]);

  const handleSelectResult = useCallback(
    (app: InstalledApp) => {
      // Zero-await launch path first, then dismiss keyboard & close overlay
      onLaunchApp(app);
      Keyboard.dismiss();
      onClose();
    },
    [onClose, onLaunchApp]
  );

  const handleSubmitTopMatch = useCallback(() => {
    const topMatch = results[0];
    if (!topMatch) return;
    handleSelectResult(topMatch);
  }, [handleSelectResult, results]);

  const handleLongPressResult = useCallback(
    (app: InstalledApp) => {
      Keyboard.dismiss();
      onClose();
      onLongPressApp(app);
    },
    [onClose, onLongPressApp]
  );

  const backdropStyle = useAnimatedStyle(() => ({
    opacity: openProgress.value,
  }));

  const panelStyle = useAnimatedStyle(() => ({
    opacity: openProgress.value,
    transform: [{ translateY: (1 - openProgress.value) * 16 }],
  }));

  const renderResultItem = useCallback(
    ({ item, index }: { item: InstalledApp; index: number }) => (
      <SearchResultRow
        app={item}
        iconMode={iconMode}
        isTopMatch={index === 0 && query.trim().length > 0}
        fontRegular={fonts.regular}
        fontMedium={fonts.medium}
        onPress={handleSelectResult}
        onLongPress={handleLongPressResult}
      />
    ),
    [
      fonts.medium,
      fonts.regular,
      handleLongPressResult,
      handleSelectResult,
      iconMode,
      query,
    ]
  );

  const keyExtractor = useCallback((item: InstalledApp) => item.id, []);

  const bottomPadding =
    keyboardOffset > 0 ? keyboardOffset + 12 : Math.max(insets.bottom, 14) + 12;

  return (
    <Animated.View
      pointerEvents={isOpen ? 'auto' : 'none'}
      style={[StyleSheet.absoluteFill, styles.scrim, backdropStyle]}
      onLayout={(event) => {
        const { y, height } = event.nativeEvent.layout;
        overlayBottomRef.current = y + height;
      }}
    >
      <Pressable
        style={StyleSheet.absoluteFill}
        onPress={handleDismiss}
        accessibilityLabel="Close search"
      />

      <Animated.View
        pointerEvents="box-none"
        style={[
          styles.bottomContainer,
          {
            paddingTop: insets.top + 16,
            paddingBottom: bottomPadding,
          },
          panelStyle,
        ]}
      >
        {isOpen && results.length === 0 ? (
          <View style={styles.emptyWrap} pointerEvents="none">
            <Text style={[styles.emptyText, { fontFamily: fonts.regular }]}>
              No apps match &ldquo;{query.trim()}&rdquo;
            </Text>
          </View>
        ) : (
          <View style={styles.listWrap} pointerEvents="box-none">
            {!query.trim() && results.length > 0 ? (
              <Text style={[styles.sectionCaption, { fontFamily: fonts.medium }]}>
                RECENT & SUGGESTED
              </Text>
            ) : null}

            <FlatList
              data={results}
              keyExtractor={keyExtractor}
              renderItem={renderResultItem}
              inverted
              style={styles.invertedList}
              keyboardShouldPersistTaps="handled"
              keyboardDismissMode="none"
              showsVerticalScrollIndicator={false}
              contentContainerStyle={styles.listContent}
            />
          </View>
        )}

        <View style={styles.searchPill}>
          <Feather
            name="search"
            size={18}
            color="rgba(245, 245, 245, 0.56)"
            style={styles.searchIcon}
          />
          <TextInput
            ref={inputRef}
            value={query}
            onChangeText={setQuery}
            placeholder="Search apps…"
            placeholderTextColor="rgba(245, 245, 245, 0.44)"
            style={[styles.searchInput, { fontFamily: fonts.regular }]}
            returnKeyType="go"
            onSubmitEditing={handleSubmitTopMatch}
            autoCorrect={false}
            autoCapitalize="none"
            blurOnSubmit={false}
          />
          {query.length > 0 ? (
            <Pressable
              onPress={() => setQuery('')}
              hitSlop={CLEAR_HIT_SLOP}
              style={({ pressed }) => [
                styles.clearBtn,
                pressed && styles.clearBtnPressed,
              ]}
              accessibilityLabel="Clear search"
            >
              <Feather name="x" size={17} color="rgba(245, 245, 245, 0.65)" />
            </Pressable>
          ) : null}
        </View>
      </Animated.View>
    </Animated.View>
  );
});

const styles = StyleSheet.create({
  scrim: {
    zIndex: 35,
    elevation: 35,
    backgroundColor: 'rgba(0, 0, 0, 0.78)',
  },
  bottomContainer: {
    flex: 1,
    justifyContent: 'flex-end',
    paddingHorizontal: 20,
  },
  listWrap: {
    flex: 1,
    justifyContent: 'flex-end',
    marginBottom: 12,
  },
  invertedList: {
    flexGrow: 0,
  },
  listContent: {
    paddingTop: 12,
    paddingBottom: 4,
  },
  sectionCaption: {
    color: 'rgba(245, 245, 245, 0.42)',
    fontSize: 11,
    letterSpacing: 1.5,
    marginBottom: 6,
    marginLeft: 12,
  },
  resultRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 11,
    paddingHorizontal: 14,
    borderRadius: 14,
    marginVertical: 2,
  },
  topMatchRow: {
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
  },
  quietRow: {
    opacity: 0.45,
  },
  resultRowPressed: {
    opacity: 0.6,
  },
  iconSlot: {
    width: 28,
    height: 28,
    marginRight: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  resultTextGroup: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  resultLabel: {
    flexShrink: 1,
    color: '#F5F5F5',
    fontSize: 17.5,
    letterSpacing: 0.15,
    textShadowColor: 'rgba(0, 0, 0, 0.45)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },
  resultMeta: {
    color: 'rgba(245, 245, 245, 0.56)',
    fontSize: 12.5,
  },
  emptyWrap: {
    paddingVertical: 20,
    paddingHorizontal: 14,
  },
  emptyText: {
    color: 'rgba(245, 245, 245, 0.55)',
    fontSize: 15,
  },
  searchPill: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 50,
    borderRadius: 25,
    paddingHorizontal: 16,
    backgroundColor: 'rgba(30, 30, 30, 0.92)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.18)',
  },
  searchIcon: {
    marginRight: 10,
  },
  searchInput: {
    flex: 1,
    color: '#F5F5F5',
    fontSize: 16,
    paddingVertical: 8,
  },
  clearBtn: {
    padding: 4,
    marginLeft: 6,
  },
  clearBtnPressed: {
    opacity: 0.55,
  },
});
