import { useCallback, useEffect, useState } from 'react';
import { Platform } from 'react-native';
import LauncherCore, {
  type WidgetProviderInfo,
} from '../../modules/launcher-core';
import {
  addBoundWidget,
  getBoundWidgets,
  getPreference,
  removeBoundWidget,
  setPreference,
  type StoredWidgetRecord,
} from '../db/launcherDb';

const PREF_WIDGETS_ENABLED = 'phase3_widgets_enabled_v1';
export const MAX_WIDGETS = 4;

export function useWidgetStack() {
  const [widgetsEnabled, setWidgetsEnabled] = useState(true);
  const [widgets, setWidgets] = useState<StoredWidgetRecord[]>([]);
  const [providers, setProviders] = useState<WidgetProviderInfo[]>([]);
  const [isLoadingProviders, setIsLoadingProviders] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const [enabledPref, stored] = await Promise.all([
        getPreference(PREF_WIDGETS_ENABLED),
        getBoundWidgets(),
      ]);
      if (cancelled) return;
      if (enabledPref === '0' || enabledPref === '1') {
        setWidgetsEnabled(enabledPref === '1');
      }
      setWidgets(stored);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const toggleWidgetsEnabled = useCallback(() => {
    setWidgetsEnabled((prev) => {
      const next = !prev;
      void setPreference(PREF_WIDGETS_ENABLED, next ? '1' : '0');
      return next;
    });
  }, []);

  const loadWidgetProviders = useCallback(async () => {
    if (Platform.OS !== 'android' || !LauncherCore) return;
    setIsLoadingProviders(true);
    try {
      const list = await LauncherCore.getInstalledWidgetProviders();
      setProviders(list);
    } catch {
      setProviders([]);
    } finally {
      setIsLoadingProviders(false);
    }
  }, []);

  const addWidgetFromProvider = useCallback(
    async (provider: WidgetProviderInfo): Promise<boolean> => {
      if (Platform.OS !== 'android' || !LauncherCore) return false;
      if (widgets.length >= MAX_WIDGETS) return false;

      try {
        const bound = await LauncherCore.pickAndBindWidget(
          provider.providerPackage,
          provider.providerClass,
          provider.userHandle
        );
        if (!bound) return false;

        const record = {
          appWidgetId: bound.appWidgetId,
          label: bound.label,
          provider: bound.provider,
          minHeight: bound.minHeight,
        };
        await addBoundWidget(record);
        const updated = await getBoundWidgets();
        setWidgets(updated);
        return true;
      } catch {
        return false;
      }
    },
    [widgets.length]
  );

  const removeWidgetById = useCallback(async (appWidgetId: number) => {
    if (LauncherCore) {
      try {
        await LauncherCore.removeWidget(appWidgetId);
      } catch {
        // Ignore if already removed
      }
    }
    await removeBoundWidget(appWidgetId);
    setWidgets((prev) => prev.filter((w) => w.appWidgetId !== appWidgetId));
  }, []);

  return {
    widgetsEnabled,
    widgets,
    providers,
    isLoadingProviders,
    toggleWidgetsEnabled,
    loadWidgetProviders,
    addWidgetFromProvider,
    removeWidgetById,
  };
}
