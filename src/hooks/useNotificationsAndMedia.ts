import { useCallback, useEffect, useMemo, useState } from 'react';
import { AppState, Platform } from 'react-native';
import LauncherCore, {
  type GroupedNotification,
  type MediaInfo,
  type ServicePermissionsStatus,
} from '../../modules/launcher-core';

const DEFAULT_PERMISSIONS: ServicePermissionsStatus = {
  notificationAccessEnabled: false,
  accessibilityEnabled: false,
};

function readPermissionsStatus(): ServicePermissionsStatus {
  if (Platform.OS !== 'android' || !LauncherCore) {
    return DEFAULT_PERMISSIONS;
  }
  try {
    return LauncherCore.getServicePermissionsStatus();
  } catch {
    return DEFAULT_PERMISSIONS;
  }
}

export function useNotificationsAndMedia() {
  const [notifications, setNotifications] = useState<GroupedNotification[]>([]);
  const [media, setMedia] = useState<MediaInfo | null>(null);
  const [permissions, setPermissions] =
    useState<ServicePermissionsStatus>(readPermissionsStatus);

  const syncFromNative = useCallback(async () => {
    if (Platform.OS !== 'android' || !LauncherCore) return;
    setPermissions(readPermissionsStatus());
    try {
      const [notifs, activeMedia] = await Promise.all([
        LauncherCore.getGroupedNotifications(),
        LauncherCore.getActiveMedia(),
      ]);
      setNotifications(notifs ?? []);
      setMedia(activeMedia ?? null);
    } catch {
      // Ignore if native listener is not yet connected
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      if (!cancelled) {
        await syncFromNative();
      }
    })();

    const appStateSub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        void syncFromNative();
      }
    });

    const notifSub = LauncherCore?.addListener(
      'onNotificationsChanged',
      (event) => {
        setNotifications(event.notifications ?? []);
      }
    );

    const mediaSub = LauncherCore?.addListener('onMediaChanged', (event) => {
      setMedia(event.media ?? null);
    });

    return () => {
      cancelled = true;
      appStateSub.remove();
      notifSub?.remove();
      mediaSub?.remove();
    };
  }, [syncFromNative]);

  const notificationsByPackage = useMemo(() => {
    const map = new Map<string, GroupedNotification>();
    for (const item of notifications) {
      map.set(item.packageName, item);
    }
    return map;
  }, [notifications]);

  const replyToNotification = useCallback(
    async (key: string, replyText: string): Promise<boolean> => {
      if (!LauncherCore || !replyText.trim()) return false;
      return LauncherCore.replyToNotification(key, replyText.trim());
    },
    []
  );

  const dismissNotification = useCallback(async (key: string) => {
    setNotifications((prev) =>
      prev.filter((item) => item.latestKey !== key && !item.keys.includes(key))
    );
    if (!LauncherCore) return;
    await LauncherCore.dismissNotification(key);
  }, []);

  const mediaPlayPause = useCallback(async () => {
    if (!LauncherCore) return;
    await LauncherCore.mediaPlayPause();
  }, []);

  const mediaNext = useCallback(async () => {
    if (!LauncherCore) return;
    await LauncherCore.mediaNext();
  }, []);

  const mediaPrevious = useCallback(async () => {
    if (!LauncherCore) return;
    await LauncherCore.mediaPrevious();
  }, []);

  const lockScreen = useCallback(async (): Promise<boolean> => {
    if (!LauncherCore) return false;
    return LauncherCore.lockScreen();
  }, []);

  const openNotificationListenerSettings = useCallback(async () => {
    if (!LauncherCore) return;
    await LauncherCore.openNotificationListenerSettings();
  }, []);

  const openAccessibilitySettings = useCallback(async () => {
    if (!LauncherCore) return;
    await LauncherCore.openAccessibilitySettings();
  }, []);

  const refreshPermissions = useCallback(() => {
    setPermissions(readPermissionsStatus());
  }, []);

  return {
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
  };
}
