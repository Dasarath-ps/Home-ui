import { useCallback, useEffect, useState } from 'react';
import { AppState, PermissionsAndroid, Platform } from 'react-native';
import LauncherCore, {
  type CalendarEventItem,
} from '../../modules/launcher-core';
import { getPreference, setPreference } from '../db/launcherDb';

const PREF_CALENDAR_ENABLED = 'phase3_calendar_enabled_v1';
const REFRESH_INTERVAL_MS = 10 * 60 * 1000;

export function useCalendarAgenda() {
  const [calendarEnabled, setCalendarEnabled] = useState(true);
  const [hasPermission, setHasPermission] = useState(() =>
    Platform.OS === 'android' && LauncherCore
      ? LauncherCore.hasCalendarPermission()
      : false
  );
  const [events, setEvents] = useState<CalendarEventItem[]>([]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const pref = await getPreference(PREF_CALENDAR_ENABLED);
      if (!cancelled && (pref === '0' || pref === '1')) {
        setCalendarEnabled(pref === '1');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const refreshEvents = useCallback(async () => {
    if (Platform.OS !== 'android' || !LauncherCore) return;
    const granted = LauncherCore.hasCalendarPermission();
    setHasPermission(granted);
    if (!granted || !calendarEnabled) {
      setEvents([]);
      return;
    }
    try {
      const now = new Date();
      const startOfTodayMs = new Date(
        now.getFullYear(),
        now.getMonth(),
        now.getDate(),
        0,
        0,
        0,
        0
      ).getTime();
      const endOfTodayMs = new Date(
        now.getFullYear(),
        now.getMonth(),
        now.getDate(),
        23,
        59,
        59,
        999
      ).getTime();
      const nowMs = now.getTime();
      const hoursLeftToday = Math.max(
        1,
        Math.ceil((endOfTodayMs - nowMs) / 3600_000)
      );
      const upcoming =
        typeof LauncherCore.getTodayEvents === 'function'
          ? await LauncherCore.getTodayEvents()
          : await LauncherCore.getUpcomingEvents(hoursLeftToday);
      const todayOnly = upcoming.filter(
        (ev) =>
          ev.begin <= endOfTodayMs &&
          ev.end > startOfTodayMs &&
          ev.end > nowMs
      );
      setEvents(todayOnly.slice(0, 4));
    } catch {
      setEvents([]);
    }
  }, [calendarEnabled]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      if (!cancelled) {
        await refreshEvents();
      }
    })();

    const interval = setInterval(() => {
      void refreshEvents();
    }, REFRESH_INTERVAL_MS);

    const appSub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        void refreshEvents();
      }
    });

    return () => {
      cancelled = true;
      clearInterval(interval);
      appSub.remove();
    };
  }, [refreshEvents]);

  const toggleCalendarEnabled = useCallback(() => {
    setCalendarEnabled((prev) => {
      const next = !prev;
      void setPreference(PREF_CALENDAR_ENABLED, next ? '1' : '0');
      return next;
    });
  }, []);

  const requestCalendarPermission = useCallback(async (): Promise<boolean> => {
    if (Platform.OS !== 'android') return false;
    try {
      const result = await PermissionsAndroid.request(
        PermissionsAndroid.PERMISSIONS.READ_CALENDAR
      );
      const granted = result === PermissionsAndroid.RESULTS.GRANTED;
      setHasPermission(granted);
      if (granted) {
        await refreshEvents();
      }
      return granted;
    } catch {
      return false;
    }
  }, [refreshEvents]);

  return {
    calendarEnabled,
    hasCalendarPermission: hasPermission,
    upcomingEvents: events,
    toggleCalendarEnabled,
    requestCalendarPermission,
    refreshEvents,
  };
}
