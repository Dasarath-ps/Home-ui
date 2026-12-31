import { useCallback, useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';
import LauncherCore, {
  type AppShortcutItem,
  type InstalledApp,
} from '../../modules/launcher-core';
import {
  addPopupFolderApp,
  getAllPopupFolderEntries,
  removePopupFolderApp,
} from '../db/launcherDb';

function getShortcutCacheKey(packageName: string, userHandle: number): string {
  return `${packageName}|${userHandle}`;
}

function areShortcutListsEqual(
  a: AppShortcutItem[] | undefined,
  b: AppShortcutItem[]
): boolean {
  if (!a || a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (
      a[i].id !== b[i].id ||
      a[i].shortLabel !== b[i].shortLabel ||
      a[i].rank !== b[i].rank
    ) {
      return false;
    }
  }
  return true;
}

export function usePopupFolders(favoriteApps: InstalledApp[]) {
  const [foldersByParent, setFoldersByParent] = useState<
    Record<string, string[]>
  >({});
  const [shortcutsByKey, setShortcutsByKey] = useState<
    Record<string, AppShortcutItem[]>
  >({});
  const shortcutsCacheRef = useRef<Record<string, AppShortcutItem[]>>({});

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const entries = await getAllPopupFolderEntries();
        if (!cancelled) {
          setFoldersByParent(entries);
        }
      } catch {
        // Ignore initial DB read errors
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const refreshShortcutsForApp = useCallback(async (app: InstalledApp) => {
    if (Platform.OS !== 'android' || !LauncherCore) return;
    const key = getShortcutCacheKey(app.packageName, app.userHandle);
    try {
      const list = await LauncherCore.getAppShortcuts(
        app.packageName,
        app.userHandle
      );
      if (areShortcutListsEqual(shortcutsCacheRef.current[key], list)) {
        return;
      }
      shortcutsCacheRef.current = {
        ...shortcutsCacheRef.current,
        [key]: list,
      };
      setShortcutsByKey(shortcutsCacheRef.current);
    } catch {
      // Keep existing cached entry if refresh fails
    }
  }, []);

  useEffect(() => {
    if (
      Platform.OS !== 'android' ||
      !LauncherCore ||
      favoriteApps.length === 0
    ) {
      return;
    }
    let cancelled = false;
    const seenKeys = new Set<string>();
    const uniqueTargets: InstalledApp[] = [];
    for (const app of favoriteApps) {
      const key = getShortcutCacheKey(app.packageName, app.userHandle);
      if (!seenKeys.has(key)) {
        seenKeys.add(key);
        uniqueTargets.push(app);
      }
    }

    const timer = setTimeout(() => {
      void (async () => {
        const updates: Record<string, AppShortcutItem[]> = {};
        await Promise.all(
          uniqueTargets.map(async (app) => {
            const key = getShortcutCacheKey(app.packageName, app.userHandle);
            try {
              const list = await LauncherCore!.getAppShortcuts(
                app.packageName,
                app.userHandle
              );
              if (!areShortcutListsEqual(shortcutsCacheRef.current[key], list)) {
                updates[key] = list;
              }
            } catch {
              // Skip unavailable package shortcuts during background prefetch
            }
          })
        );

        if (cancelled || Object.keys(updates).length === 0) return;
        shortcutsCacheRef.current = {
          ...shortcutsCacheRef.current,
          ...updates,
        };
        setShortcutsByKey(shortcutsCacheRef.current);
      })();
    }, 500);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [favoriteApps]);

  const getCachedShortcuts = useCallback(
    (app: InstalledApp | null): AppShortcutItem[] => {
      if (!app) return [];
      const key = getShortcutCacheKey(app.packageName, app.userHandle);
      return shortcutsByKey[key] ?? shortcutsCacheRef.current[key] ?? [];
    },
    [shortcutsByKey]
  );

  const toggleChildInFolder = useCallback(
    async (parentAppId: string, childAppId: string) => {
      const current = foldersByParent[parentAppId] ?? [];
      const exists = current.includes(childAppId);
      if (exists) {
        await removePopupFolderApp(parentAppId, childAppId);
        setFoldersByParent((prev) => ({
          ...prev,
          [parentAppId]: (prev[parentAppId] ?? []).filter(
            (id) => id !== childAppId
          ),
        }));
      } else {
        await addPopupFolderApp(parentAppId, childAppId);
        setFoldersByParent((prev) => ({
          ...prev,
          [parentAppId]: [...(prev[parentAppId] ?? []), childAppId],
        }));
      }
    },
    [foldersByParent]
  );

  return {
    foldersByParent,
    getCachedShortcuts,
    refreshShortcutsForApp,
    toggleChildInFolder,
  };
}
