import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Platform } from 'react-native';
import LauncherCore, {
  type IconPackInfo,
  type InstalledApp,
} from '../../modules/launcher-core';
import {
  addFavorite,
  getFavorites,
  getPreference,
  removeFavorite,
  saveFavoriteOrder,
  setPreference,
} from '../db/launcherDb';

export const ALPHABET_LETTERS = [
  '#',
  'A',
  'B',
  'C',
  'D',
  'E',
  'F',
  'G',
  'H',
  'I',
  'J',
  'K',
  'L',
  'M',
  'N',
  'O',
  'P',
  'Q',
  'R',
  'S',
  'T',
  'U',
  'V',
  'W',
  'X',
  'Y',
  'Z',
] as const;

export type AlphabetLetter = (typeof ALPHABET_LETTERS)[number];

const STARTER_KEYWORDS = [
  'dialer',
  'phone',
  'messaging',
  'messages',
  'camera',
  'chrome',
  'browser',
  'settings',
];

const INITIAL_SEED_PREF = 'initial_favorites_seeded_v1';
const CACHED_APPS_PREF = 'cached_installed_apps_v1';

export function getAppLetter(label: string): AlphabetLetter {
  const first = label.trim().charAt(0).toUpperCase();
  if (first >= 'A' && first <= 'Z') {
    return first as AlphabetLetter;
  }
  return '#';
}

function pickStarterApps(apps: InstalledApp[]): InstalledApp[] {
  const picked: InstalledApp[] = [];
  const usedIds = new Set<string>();

  for (const keyword of STARTER_KEYWORDS) {
    const match = apps.find((app) => {
      if (usedIds.has(app.id) || app.profileType !== 'personal') return false;
      const lowerPkg = app.packageName.toLowerCase();
      const lowerLabel = app.label.toLowerCase();
      return lowerPkg.includes(keyword) || lowerLabel === keyword;
    });
    if (match) {
      picked.push(match);
      usedIds.add(match.id);
    }
    if (picked.length >= 6) break;
  }

  if (picked.length === 0) {
    return apps.slice(0, Math.min(5, apps.length));
  }
  return picked;
}

function readIsDefaultLauncher(): boolean {
  if (Platform.OS !== 'android' || !LauncherCore) {
    return true;
  }
  try {
    return LauncherCore.isDefaultLauncher();
  } catch {
    return false;
  }
}

export function useLauncherApps(selectedIconPack: string | null) {
  const [apps, setApps] = useState<InstalledApp[]>([]);
  const [iconPacks, setIconPacks] = useState<IconPackInfo[]>([]);
  const [favoriteIds, setFavoriteIds] = useState<string[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isDefaultLauncher, setIsDefaultLauncher] = useState<boolean>(
    readIsDefaultLauncher
  );
  const refreshTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const syncDefaultLauncherStatus = useCallback(() => {
    setIsDefaultLauncher(readIsDefaultLauncher());
  }, []);

  const loadAll = useCallback(async () => {
    try {
      // Hydrate from cached apps + SQLite favorites first so Favorites render immediately on cold start
      const [existingFavs, cachedAppsRaw, alreadySeeded] = await Promise.all([
        getFavorites(),
        getPreference(CACHED_APPS_PREF),
        getPreference(INITIAL_SEED_PREF),
      ]);

      if (cachedAppsRaw && existingFavs.length > 0) {
        try {
          const cachedApps = JSON.parse(cachedAppsRaw) as InstalledApp[];
          if (Array.isArray(cachedApps) && cachedApps.length > 0) {
            setApps(cachedApps);
            setFavoriteIds(existingFavs.map((f) => f.id));
            setIsLoading(false);
          }
        } catch {
          // Ignore malformed cache and wait for live scan
        }
      }

      const [installed, packs] = await Promise.all([
        LauncherCore
          ? LauncherCore.getInstalledApps(selectedIconPack)
          : Promise.resolve([]),
        LauncherCore
          ? LauncherCore.getInstalledIconPacks()
          : Promise.resolve([]),
      ]);

      let orderedIds = existingFavs.map((f) => f.id);

      if (!alreadySeeded && existingFavs.length === 0 && installed.length > 0) {
        const starters = pickStarterApps(installed);
        for (const app of starters) {
          await addFavorite(app);
        }
        await setPreference(INITIAL_SEED_PREF, '1');
        orderedIds = starters.map((a) => a.id);
      } else if (!alreadySeeded && existingFavs.length > 0) {
        await setPreference(INITIAL_SEED_PREF, '1');
      }

      setApps(installed);
      setIconPacks(packs);
      setFavoriteIds(orderedIds);
      void setPreference(CACHED_APPS_PREF, JSON.stringify(installed));
    } catch (error) {
      console.warn('Failed to load launcher apps:', error);
    } finally {
      setIsLoading(false);
    }
  }, [selectedIconPack]);

  useEffect(() => {
    let cancelled = false;

    const runInitialLoad = async () => {
      if (cancelled) return;
      await loadAll();
    };
    void runInitialLoad();

    const appStateSub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        syncDefaultLauncherStatus();
      }
    });

    const nativeSub = LauncherCore?.addListener('onAppsChanged', () => {
      if (refreshTimerRef.current) {
        clearTimeout(refreshTimerRef.current);
      }
      refreshTimerRef.current = setTimeout(() => {
        void loadAll();
      }, 150);
    });

    return () => {
      cancelled = true;
      appStateSub.remove();
      nativeSub?.remove();
      if (refreshTimerRef.current) {
        clearTimeout(refreshTimerRef.current);
      }
    };
  }, [loadAll, syncDefaultLauncherStatus]);

  const appsById = useMemo(() => {
    const map = new Map<string, InstalledApp>();
    for (const app of apps) {
      map.set(app.id, app);
    }
    return map;
  }, [apps]);

  const favoriteIdSet = useMemo(() => new Set(favoriteIds), [favoriteIds]);

  const favoriteApps = useMemo(() => {
    const result: InstalledApp[] = [];
    for (const id of favoriteIds) {
      const app = appsById.get(id);
      if (app) {
        result.push(app);
      }
    }
    return result;
  }, [favoriteIds, appsById]);

  const appsByLetter = useMemo(() => {
    const grouped = new Map<AlphabetLetter, InstalledApp[]>();
    for (const letter of ALPHABET_LETTERS) {
      grouped.set(letter, []);
    }
    for (const app of apps) {
      const letter = getAppLetter(app.label);
      grouped.get(letter)?.push(app);
    }
    return grouped;
  }, [apps]);

  const letterAvailability = useMemo(() => {
    return ALPHABET_LETTERS.map(
      (letter) => (appsByLetter.get(letter)?.length ?? 0) > 0
    );
  }, [appsByLetter]);

  const launchApp = useCallback((app: InstalledApp) => {
    if (!LauncherCore) return;
    if (typeof LauncherCore.launchAppSync === 'function') {
      LauncherCore.launchAppSync(
        app.packageName,
        app.activityName,
        app.userHandle
      );
      return;
    }
    void LauncherCore.launchApp(
      app.packageName,
      app.activityName,
      app.userHandle
    );
  }, []);

  const openAppInfo = useCallback(async (app: InstalledApp) => {
    if (!LauncherCore) return;
    await LauncherCore.openAppInfo(
      app.packageName,
      app.activityName,
      app.userHandle
    );
  }, []);

  const toggleFavorite = useCallback(
    async (app: InstalledApp) => {
      if (favoriteIdSet.has(app.id)) {
        await removeFavorite(app.id);
        setFavoriteIds((prev) => prev.filter((id) => id !== app.id));
      } else {
        await addFavorite(app);
        setFavoriteIds((prev) => [...prev, app.id]);
      }
    },
    [favoriteIdSet]
  );

  const moveFavorite = useCallback(async (appId: string, direction: -1 | 1) => {
    setFavoriteIds((prev) => {
      const index = prev.indexOf(appId);
      if (index === -1) return prev;
      const targetIndex = index + direction;
      if (targetIndex < 0 || targetIndex >= prev.length) return prev;
      const next = [...prev];
      const [moved] = next.splice(index, 1);
      next.splice(targetIndex, 0, moved);
      void saveFavoriteOrder(next);
      return next;
    });
  }, []);

  const requestDefaultLauncher = useCallback(async () => {
    if (!LauncherCore) return;
    try {
      const granted = await LauncherCore.requestDefaultLauncher();
      setIsDefaultLauncher(granted);
      if (!granted) {
        await LauncherCore.openDefaultLauncherSettings();
      }
    } catch {
      await LauncherCore.openDefaultLauncherSettings();
    }
  }, []);

  return {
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
    refreshApps: loadAll,
  };
}
