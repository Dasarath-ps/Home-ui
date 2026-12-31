import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  FlatList,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import LauncherCore, {
  type AppShortcutItem,
  type InstalledApp,
} from '../../modules/launcher-core';
import { type IconMode, MonochromeAppIcon } from './MonochromeAppIcon';

interface PopupFolderModalProps {
  parentApp: InstalledApp | null;
  allApps: InstalledApp[];
  folderChildIdsByParent: Record<string, string[]>;
  getCachedShortcuts: (app: InstalledApp | null) => AppShortcutItem[];
  onRefreshShortcuts: (app: InstalledApp) => Promise<void>;
  iconMode: IconMode;
  onClose: () => void;
  onLaunchApp: (app: InstalledApp) => void;
  onToggleChildApp: (parentAppId: string, childAppId: string) => void;
}

const FADE_DURATION_MS = 120;

export function PopupFolderModal({
  parentApp,
  allApps,
  folderChildIdsByParent,
  getCachedShortcuts,
  onRefreshShortcuts,
  iconMode,
  onClose,
  onLaunchApp,
  onToggleChildApp,
}: PopupFolderModalProps) {
  const [renderedApp, setRenderedApp] = useState<InstalledApp | null>(parentApp);
  const [prevParentApp, setPrevParentApp] = useState<InstalledApp | null>(
    parentApp
  );
  const [isEditing, setIsEditing] = useState(false);
  const [filterQuery, setFilterQuery] = useState('');
  const clearTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  if (parentApp !== prevParentApp) {
    setPrevParentApp(parentApp);
    if (parentApp) {
      setRenderedApp(parentApp);
      setIsEditing(false);
      setFilterQuery('');
    }
  }

  const progress = useSharedValue(parentApp ? 1 : 0);
  const isOpen = parentApp !== null;

  useEffect(() => {
    if (clearTimerRef.current) {
      clearTimeout(clearTimerRef.current);
      clearTimerRef.current = null;
    }

    if (parentApp) {
      cancelAnimation(progress);
      progress.value = withTiming(1, { duration: FADE_DURATION_MS });
      void onRefreshShortcuts(parentApp);
    } else {
      cancelAnimation(progress);
      progress.value = withTiming(0, { duration: FADE_DURATION_MS });
      clearTimerRef.current = setTimeout(() => {
        setRenderedApp(null);
        setIsEditing(false);
        setFilterQuery('');
      }, FADE_DURATION_MS + 10);
    }

    return () => {
      if (clearTimerRef.current) {
        clearTimeout(clearTimerRef.current);
        clearTimerRef.current = null;
      }
    };
  }, [onRefreshShortcuts, parentApp, progress]);

  const activeApp = parentApp ?? renderedApp;

  const folderChildIds = useMemo(
    () => (activeApp ? (folderChildIdsByParent[activeApp.id] ?? []) : []),
    [activeApp, folderChildIdsByParent]
  );

  const shortcuts = getCachedShortcuts(activeApp);

  const childIdSet = useMemo(() => new Set(folderChildIds), [folderChildIds]);

  const folderApps = useMemo(() => {
    const byId = new Map(allApps.map((a) => [a.id, a]));
    return folderChildIds
      .map((id) => byId.get(id))
      .filter((a): a is InstalledApp => Boolean(a));
  }, [allApps, folderChildIds]);

  const editableApps = useMemo(() => {
    if (!activeApp || !isEditing) return [];
    const q = filterQuery.trim().toLowerCase();
    return allApps.filter((app) => {
      if (app.id === activeApp.id) return false;
      if (!q) return true;
      return (
        app.label.toLowerCase().includes(q) ||
        app.packageName.toLowerCase().includes(q)
      );
    });
  }, [activeApp, allApps, filterQuery, isEditing]);

  const backdropStyle = useAnimatedStyle(() => ({
    opacity: progress.value,
  }));

  const cardStyle = useAnimatedStyle(() => ({
    opacity: progress.value,
    transform: [{ scale: 0.96 + 0.04 * progress.value }],
  }));

  const handleLaunchShortcut = async (shortcut: AppShortcutItem) => {
    if (!LauncherCore) return;
    try {
      await LauncherCore.launchShortcut(
        shortcut.packageName,
        shortcut.id,
        shortcut.userHandle
      );
      onClose();
    } catch {
      onClose();
    }
  };

  return (
    <Animated.View
      style={[StyleSheet.absoluteFill, styles.overlay, backdropStyle]}
      pointerEvents={isOpen ? 'auto' : 'none'}
    >
      <Pressable style={styles.backdrop} onPress={onClose}>
        {activeApp && (
          <Animated.View style={[styles.cardWrap, cardStyle]}>
            <Pressable style={styles.card} onPress={(e) => e.stopPropagation()}>
              <View style={styles.header}>
                <View style={styles.headerLeft}>
                  <MonochromeAppIcon
                    packageName={activeApp.packageName}
                    label={activeApp.label}
                    iconUri={activeApp.iconUri}
                    monochromeIconUri={activeApp.monochromeIconUri}
                    packIconUri={activeApp.packIconUri}
                    iconMode={iconMode}
                  />
                  <Text style={styles.title} numberOfLines={1}>
                    {activeApp.label}
                  </Text>
                </View>

                <Pressable
                  onPress={() => {
                    setIsEditing((prev) => !prev);
                    setFilterQuery('');
                  }}
                  hitSlop={10}
                  style={({ pressed }) => [
                    styles.editBtn,
                    pressed && styles.pressed,
                  ]}
                >
                  <Text style={styles.editBtnText}>
                    {isEditing ? 'Done' : 'Edit Pop-Up'}
                  </Text>
                </Pressable>
              </View>

              <View style={styles.divider} />

              {isEditing ? (
                <View style={styles.editContainer}>
                  <TextInput
                    value={filterQuery}
                    onChangeText={setFilterQuery}
                    placeholder="Filter apps to pin…"
                    placeholderTextColor="rgba(245, 245, 245, 0.38)"
                    style={styles.searchInput}
                    autoCorrect={false}
                  />
                  <FlatList
                    data={editableApps}
                    keyExtractor={(item) => item.id}
                    style={styles.editList}
                    keyboardShouldPersistTaps="handled"
                    renderItem={({ item }) => {
                      const selected = childIdSet.has(item.id);
                      return (
                        <Pressable
                          onPress={() =>
                            onToggleChildApp(activeApp.id, item.id)
                          }
                          style={({ pressed }) => [
                            styles.itemRow,
                            pressed && styles.itemPressed,
                          ]}
                        >
                          <MonochromeAppIcon
                            packageName={item.packageName}
                            label={item.label}
                            iconUri={item.iconUri}
                            monochromeIconUri={item.monochromeIconUri}
                            packIconUri={item.packIconUri}
                            iconMode={iconMode}
                          />
                          <Text style={styles.itemLabel} numberOfLines={1}>
                            {item.label}
                          </Text>
                          <Text style={styles.toggleMark}>
                            {selected ? '✓' : '+'}
                          </Text>
                        </Pressable>
                      );
                    }}
                  />
                </View>
              ) : (
                <ScrollView
                  style={styles.contentScroll}
                  showsVerticalScrollIndicator={false}
                >
                  <Text style={styles.sectionLabel}>SHORTCUTS</Text>
                  {shortcuts.length === 0 ? (
                    <Text style={styles.emptyNote}>
                      No native shortcuts exposed for this app (requires Default
                      Home role).
                    </Text>
                  ) : (
                    shortcuts.map((sc) => (
                      <Pressable
                        key={sc.id}
                        onPress={() => {
                          void handleLaunchShortcut(sc);
                        }}
                        style={({ pressed }) => [
                          styles.itemRow,
                          pressed && styles.itemPressed,
                        ]}
                      >
                        {sc.iconUri ? (
                          <Image
                            source={{ uri: sc.iconUri }}
                            style={styles.shortcutIcon}
                            fadeDuration={0}
                          />
                        ) : (
                          <View style={styles.shortcutDotWrap}>
                            <View style={styles.shortcutDot} />
                          </View>
                        )}
                        <Text style={styles.itemLabel} numberOfLines={1}>
                          {sc.shortLabel || sc.longLabel}
                        </Text>
                      </Pressable>
                    ))
                  )}

                  <Text style={[styles.sectionLabel, styles.sectionGap]}>
                    POP-UP FOLDER
                  </Text>
                  {folderApps.length === 0 ? (
                    <Text style={styles.emptyNote}>
                      No sub-apps pinned yet. Tap Edit Pop-Up to add apps here.
                    </Text>
                  ) : (
                    folderApps.map((app) => (
                      <Pressable
                        key={app.id}
                        onPress={() => {
                          onLaunchApp(app);
                          onClose();
                        }}
                        style={({ pressed }) => [
                          styles.itemRow,
                          pressed && styles.itemPressed,
                        ]}
                      >
                        <MonochromeAppIcon
                          packageName={app.packageName}
                          label={app.label}
                          iconUri={app.iconUri}
                          monochromeIconUri={app.monochromeIconUri}
                          packIconUri={app.packIconUri}
                          iconMode={iconMode}
                        />
                        <Text style={styles.itemLabel} numberOfLines={1}>
                          {app.label}
                        </Text>
                      </Pressable>
                    ))
                  )}
                </ScrollView>
              )}
            </Pressable>
          </Animated.View>
        )}
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    zIndex: 40,
    elevation: 40,
  },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.58)',
    justifyContent: 'center',
    paddingHorizontal: 22,
  },
  cardWrap: {
    maxHeight: '72%',
  },
  card: {
    maxHeight: '100%',
    borderRadius: 20,
    backgroundColor: '#1C1C1C',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(245, 245, 245, 0.16)',
    padding: 16,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  headerLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  title: {
    color: '#F5F5F5',
    fontSize: 16.5,
    fontWeight: '600',
    flex: 1,
  },
  editBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(245, 245, 245, 0.28)',
  },
  editBtnText: {
    color: '#F5F5F5',
    fontSize: 12,
    fontWeight: '500',
  },
  pressed: {
    opacity: 0.6,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: 'rgba(245, 245, 245, 0.14)',
    marginVertical: 12,
  },
  contentScroll: {
    maxHeight: 360,
  },
  sectionLabel: {
    color: 'rgba(245, 245, 245, 0.45)',
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: 1.4,
    marginBottom: 6,
  },
  sectionGap: {
    marginTop: 14,
  },
  emptyNote: {
    color: 'rgba(245, 245, 245, 0.48)',
    fontSize: 12.5,
    lineHeight: 18,
    paddingVertical: 4,
  },
  itemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingVertical: 9,
    paddingHorizontal: 6,
    borderRadius: 10,
  },
  itemPressed: {
    backgroundColor: 'rgba(245, 245, 245, 0.08)',
  },
  itemLabel: {
    flex: 1,
    color: '#F5F5F5',
    fontSize: 14.5,
    fontWeight: '500',
  },
  shortcutIcon: {
    width: 22,
    height: 22,
    borderRadius: 6,
  },
  shortcutDotWrap: {
    width: 22,
    height: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  shortcutDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: 'rgba(245, 245, 245, 0.72)',
  },
  editContainer: {
    maxHeight: 360,
  },
  searchInput: {
    color: '#F5F5F5',
    fontSize: 14,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: 'rgba(245, 245, 245, 0.06)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(245, 245, 245, 0.14)',
    marginBottom: 8,
  },
  editList: {
    maxHeight: 300,
  },
  toggleMark: {
    color: '#F5F5F5',
    fontSize: 16,
    fontWeight: '600',
    paddingHorizontal: 4,
  },
});
