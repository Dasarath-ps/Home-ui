import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import {
  cacheTodayGoogleTasks,
  connectGoogleAccount,
  disconnectGoogleAccount,
  ensureGoogleSignInConfigured,
  fetchTodayTasks,
  formatGoogleSignInError,
  getCachedTodayGoogleTasks,
  getStoredGoogleAccountEmail,
  type GoogleTaskItem,
  hasNativeGoogleSession,
  toggleTaskComplete,
} from '../services/googleTasks';

const REFRESH_INTERVAL_MS = 10 * 60 * 1000;
const COMPLETE_ANIMATION_MS = 600;
const RECENTLY_COMPLETED_TTL_MS = 20_000;

export function getGoogleTaskKey(task: Pick<GoogleTaskItem, 'taskListId' | 'id'>): string {
  return `${task.taskListId}:${task.id}`;
}

export function useGoogleTasks() {
  const [isConnected, setIsConnected] = useState(false);
  const [connectedEmail, setConnectedEmail] = useState<string | null>(null);
  const [allTodayTasks, setAllTodayTasks] = useState<GoogleTaskItem[]>([]);
  const [completingIds, setCompletingIds] = useState<Set<string>>(() => new Set());
  const [isSyncing, setIsSyncing] = useState(false);
  const [isConnecting, setIsConnecting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const isSyncingRef = useRef(false);
  const completingIdsRef = useRef<Set<string>>(new Set());
  const recentlyCompletedRef = useRef<Map<string, number>>(new Map());
  const completionTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(
    new Map()
  );

  const mergeWithRecentCompletions = useCallback(
    (incoming: GoogleTaskItem[]): GoogleTaskItem[] => {
      const now = Date.now();
      for (const [key, ts] of recentlyCompletedRef.current.entries()) {
        if (now - ts > RECENTLY_COMPLETED_TTL_MS) {
          recentlyCompletedRef.current.delete(key);
        }
      }

      return incoming.map((item) => {
        const key = getGoogleTaskKey(item);
        // Keep mid-animation tasks as uncompleted until the 600ms fade timer completes,
        // and prevent lagging server responses from reverting recently completed items.
        if (completingIdsRef.current.has(key)) {
          return { ...item, completed: false };
        }
        if (recentlyCompletedRef.current.has(key)) {
          return { ...item, completed: true };
        }
        return item;
      });
    },
    []
  );

  const refreshTasks = useCallback(async () => {
    if (isSyncingRef.current) return;
    const [connected, email] = await Promise.all([
      hasNativeGoogleSession(),
      getStoredGoogleAccountEmail(),
    ]);
    setIsConnected(connected);
    setConnectedEmail(email);
    if (!connected) {
      setAllTodayTasks([]);
      return;
    }

    isSyncingRef.current = true;
    setIsSyncing(true);
    try {
      const fresh = await fetchTodayTasks();
      const merged = mergeWithRecentCompletions(fresh);
      const latestEmail = await getStoredGoogleAccountEmail();
      setConnectedEmail(latestEmail);
      setAllTodayTasks(merged);
      void cacheTodayGoogleTasks(merged);
      setErrorMessage(null);
    } catch (err) {
      if (err instanceof Error && err.message === 'NOT_AUTHENTICATED') {
        setIsConnected(false);
        setAllTodayTasks([]);
      } else {
        setErrorMessage(formatGoogleSignInError(err));
      }
    } finally {
      isSyncingRef.current = false;
      setIsSyncing(false);
    }
  }, [mergeWithRecentCompletions]);

  useEffect(() => {
    ensureGoogleSignInConfigured();
    let cancelled = false;
    void (async () => {
      const [connected, email, cached] = await Promise.all([
        hasNativeGoogleSession(),
        getStoredGoogleAccountEmail(),
        getCachedTodayGoogleTasks(),
      ]);
      if (cancelled) return;
      setIsConnected(connected);
      setConnectedEmail(email);
      if (connected && cached.length > 0) {
        setAllTodayTasks(cached);
      }
      if (connected) {
        void refreshTasks();
      }
    })();

    const timersMap = completionTimersRef.current;
    return () => {
      cancelled = true;
      for (const timer of timersMap.values()) {
        clearTimeout(timer);
      }
      timersMap.clear();
    };
  }, [refreshTasks]);

  useEffect(() => {
    const interval = setInterval(() => {
      void refreshTasks();
    }, REFRESH_INTERVAL_MS);

    const appSub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        void refreshTasks();
      }
    });

    return () => {
      clearInterval(interval);
      appSub.remove();
    };
  }, [refreshTasks]);

  const connectGoogleTasks = useCallback(async () => {
    setIsConnecting(true);
    setErrorMessage(null);
    try {
      const result = await connectGoogleAccount();
      if (result.cancelled) {
        return;
      }
      setIsConnected(true);
      setConnectedEmail(result.email);
      await refreshTasks();
    } catch (err) {
      setErrorMessage(formatGoogleSignInError(err));
    } finally {
      setIsConnecting(false);
    }
  }, [refreshTasks]);

  const disconnectGoogleTasks = useCallback(async () => {
    setErrorMessage(null);
    for (const timer of completionTimersRef.current.values()) {
      clearTimeout(timer);
    }
    completionTimersRef.current.clear();
    completingIdsRef.current.clear();
    recentlyCompletedRef.current.clear();
    setCompletingIds(new Set());

    await disconnectGoogleAccount();
    setIsConnected(false);
    setConnectedEmail(null);
    setAllTodayTasks([]);
  }, []);

  const toggleTask = useCallback(
    async (task: GoogleTaskItem) => {
      const key = getGoogleTaskKey(task);
      if (completingIdsRef.current.has(key) || task.completed) {
        return;
      }

      completingIdsRef.current.add(key);
      setCompletingIds(new Set(completingIdsRef.current));
      recentlyCompletedRef.current.set(key, Date.now());
      setErrorMessage(null);

      // Schedule fade-out removal & auto-advance to next pending task after 600ms
      const existingTimer = completionTimersRef.current.get(key);
      if (existingTimer) {
        clearTimeout(existingTimer);
      }
      const advanceTimer = setTimeout(() => {
        completionTimersRef.current.delete(key);
        completingIdsRef.current.delete(key);
        setCompletingIds(new Set(completingIdsRef.current));

        setAllTodayTasks((prev) => {
          const next = prev.map((item) =>
            getGoogleTaskKey(item) === key ? { ...item, completed: true } : item
          );
          void cacheTodayGoogleTasks(next);
          return next;
        });
      }, COMPLETE_ANIMATION_MS);
      completionTimersRef.current.set(key, advanceTimer);

      try {
        await toggleTaskComplete(task.taskListId, task.id, true);
        void refreshTasks();
      } catch (err) {
        const pendingTimer = completionTimersRef.current.get(key);
        if (pendingTimer) {
          clearTimeout(pendingTimer);
          completionTimersRef.current.delete(key);
        }
        completingIdsRef.current.delete(key);
        recentlyCompletedRef.current.delete(key);
        setCompletingIds(new Set(completingIdsRef.current));

        setAllTodayTasks((prev) => {
          const restored = prev.map((item) =>
            getGoogleTaskKey(item) === key ? { ...item, completed: false } : item
          );
          void cacheTodayGoogleTasks(restored);
          return restored;
        });

        if (err instanceof Error && err.message === 'NOT_AUTHENTICATED') {
          setIsConnected(false);
          setErrorMessage('Google Sign-In expired. Please reconnect.');
        } else {
          setErrorMessage(formatGoogleSignInError(err));
        }
      }
    },
    [refreshTasks]
  );

  const pendingTasks = useMemo(
    () => allTodayTasks.filter((task) => !task.completed),
    [allTodayTasks]
  );

  const visiblePendingTasks = useMemo(
    () => pendingTasks.slice(0, 2),
    [pendingTasks]
  );

  const remainingIncompleteCount = useMemo(
    () =>
      pendingTasks.filter((task) => !completingIds.has(getGoogleTaskKey(task)))
        .length,
    [completingIds, pendingTasks]
  );

  return {
    isConnected,
    connectedEmail,
    isConnecting,
    isSyncing,
    tasks: allTodayTasks,
    pendingTasks,
    visiblePendingTasks,
    remainingIncompleteCount,
    completingIds,
    errorMessage,
    connectGoogleTasks,
    disconnectGoogleTasks,
    refreshTasks,
    toggleTask,
  };
}
