import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  addMindfulApp,
  getMindfulAppIds,
  removeMindfulApp,
} from '../db/launcherDb';

export function useMindfulPause() {
  const [mindfulIds, setMindfulIds] = useState<string[]>([]);
  const mindfulIdSetRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const ids = await getMindfulAppIds();
        if (!cancelled) {
          mindfulIdSetRef.current = new Set(ids);
          setMindfulIds(ids);
        }
      } catch {
        // Ignore initial load error
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const mindfulIdSet = useMemo(() => new Set(mindfulIds), [mindfulIds]);

  const isAppMindful = useCallback(
    (appId: string) => mindfulIdSetRef.current.has(appId),
    []
  );

  const toggleMindfulApp = useCallback(async (appId: string) => {
    if (mindfulIdSetRef.current.has(appId)) {
      const next = new Set(mindfulIdSetRef.current);
      next.delete(appId);
      mindfulIdSetRef.current = next;
      setMindfulIds((prev) => prev.filter((id) => id !== appId));
      await removeMindfulApp(appId);
    } else {
      const next = new Set(mindfulIdSetRef.current);
      next.add(appId);
      mindfulIdSetRef.current = next;
      setMindfulIds((prev) => [...prev, appId]);
      await addMindfulApp(appId);
    }
  }, []);

  return {
    mindfulIds,
    mindfulIdSet,
    isAppMindful,
    toggleMindfulApp,
  };
}
