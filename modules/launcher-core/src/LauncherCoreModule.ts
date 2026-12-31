import {
  NativeModule,
  requireNativeViewManager,
  requireOptionalNativeModule,
} from 'expo-modules-core';
import type { ViewProps } from 'react-native';

export type ProfileType = 'personal' | 'work' | 'private';

export interface InstalledApp {
  id: string;
  packageName: string;
  activityName: string;
  label: string;
  iconUri: string | null;
  monochromeIconUri: string | null;
  packIconUri: string | null;
  userHandle: number;
  profileType: ProfileType;
  isQuietMode: boolean;
}

export interface IconPackInfo {
  packageName: string;
  label: string;
  iconUri: string | null;
}

export interface CalendarEventItem {
  id: string;
  eventId: number;
  title: string;
  begin: number;
  end: number;
  allDay: boolean;
  location: string;
}

export interface CoarseLocation {
  latitude: number;
  longitude: number;
}

export interface AppShortcutItem {
  id: string;
  packageName: string;
  shortLabel: string;
  longLabel: string;
  isDynamic: boolean;
  rank: number;
  userHandle: number;
  iconUri: string | null;
}

export interface WidgetProviderInfo {
  providerPackage: string;
  providerClass: string;
  label: string;
  appLabel: string;
  minWidth: number;
  minHeight: number;
  userHandle: number;
  previewUri: string | null;
}

export interface BoundWidgetInfo {
  appWidgetId: number;
  label: string;
  provider: string;
  minWidth: number;
  minHeight: number;
}

export type AppsChangedEventType =
  | 'added'
  | 'removed'
  | 'changed'
  | 'available'
  | 'unavailable';

export interface AppsChangedEvent {
  type: AppsChangedEventType;
  packageNames: string[];
  userSerial: number;
}

export interface GroupedNotification {
  packageName: string;
  latestKey: string;
  title: string;
  text: string;
  postTime: number;
  count: number;
  keys: string[];
  isClearable: boolean;
  hasReply: boolean;
  replyLabel: string;
}

export interface NotificationsChangedEvent {
  notifications: GroupedNotification[];
}

export type MediaPlaybackState = 'playing' | 'paused' | 'buffering' | 'stopped';

export interface MediaInfo {
  packageName: string;
  title: string;
  artist: string;
  album: string;
  albumArtUri: string | null;
  isPlaying: boolean;
  playbackState: MediaPlaybackState;
}

export interface MediaChangedEvent {
  media: MediaInfo | null;
}

export interface ServicePermissionsStatus {
  notificationAccessEnabled: boolean;
  accessibilityEnabled: boolean;
}

export interface WallpaperColorsInfo {
  supportsDarkText: boolean;
  primaryColorHex: string | null;
}

export interface PickedWallpaperResult {
  uri: string;
  fileName?: string | null;
  width: number;
  height: number;
}

export type LauncherCoreEvents = {
  onAppsChanged(event: AppsChangedEvent): void;
  onNotificationsChanged(event: NotificationsChangedEvent): void;
  onMediaChanged(event: MediaChangedEvent): void;
  onWallpaperColorsChanged(event: WallpaperColorsInfo): void;
};

declare class LauncherCoreNativeModule extends NativeModule<LauncherCoreEvents> {
  getInstalledApps(iconPackPackage?: string | null): Promise<InstalledApp[]>;
  getInstalledIconPacks(): Promise<IconPackInfo[]>;
  launchAppSync(packageName: string, activityName: string, userHandle: number): void;
  launchApp(packageName: string, activityName: string, userHandle: number): Promise<void>;
  openAppInfo(packageName: string, activityName: string, userHandle: number): Promise<void>;
  isDefaultLauncher(): boolean;
  requestDefaultLauncher(): Promise<boolean>;
  openDefaultLauncherSettings(): Promise<void>;

  getGroupedNotifications(): Promise<GroupedNotification[]>;
  replyToNotification(key: string, replyText: string): Promise<boolean>;
  dismissNotification(key: string): Promise<void>;
  dismissPackageNotifications(packageName: string): Promise<void>;

  getActiveMedia(): Promise<MediaInfo | null>;
  mediaPlayPause(): Promise<boolean>;
  mediaNext(): Promise<boolean>;
  mediaPrevious(): Promise<boolean>;

  lockScreen(): Promise<boolean>;
  getServicePermissionsStatus(): ServicePermissionsStatus;
  openNotificationListenerSettings(): Promise<void>;
  openAccessibilitySettings(): Promise<void>;
  openClockApp(): Promise<boolean>;
  openCalendarApp(): Promise<boolean>;

  hasCalendarPermission(): boolean;
  getTodayEvents(): Promise<CalendarEventItem[]>;
  getUpcomingEvents(hoursAhead: number): Promise<CalendarEventItem[]>;
  getCoarseLocation(): Promise<CoarseLocation | null>;
  getAppShortcuts(packageName: string, userHandle: number): Promise<AppShortcutItem[]>;
  launchShortcut(packageName: string, shortcutId: string, userHandle: number): Promise<void>;
  getInstalledWidgetProviders(): Promise<WidgetProviderInfo[]>;
  pickAndBindWidget(
    providerPackage?: string | null,
    providerClass?: string | null,
    userHandle?: number | null
  ): Promise<BoundWidgetInfo | null>;
  removeWidget(appWidgetId: number): Promise<void>;
  getWallpaperColors(): Promise<WallpaperColorsInfo>;
  pickBackgroundImage(maxWidthPx?: number | null): Promise<PickedWallpaperResult | null>;
  clearBackgroundImage(): Promise<boolean>;
  fileExists(uri: string): boolean;
}

export interface LauncherWidgetViewProps extends ViewProps {
  appWidgetId: number;
}

export const LauncherWidgetView =
  requireNativeViewManager<LauncherWidgetViewProps>('LauncherCore');

const LauncherCore = requireOptionalNativeModule<LauncherCoreNativeModule>('LauncherCore');

export default LauncherCore;
