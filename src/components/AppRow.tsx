import React, { useCallback } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Pressable } from 'react-native-gesture-handler';
import type {
  GroupedNotification,
  InstalledApp,
} from '../../modules/launcher-core';
import { useTheme } from '../context/ThemeContext';
import { type IconMode, MonochromeAppIcon } from './MonochromeAppIcon';
import { SwipeableNotificationPreview } from './SwipeableNotificationPreview';

interface AppRowProps {
  app: InstalledApp;
  iconMode: IconMode;
  isFavorite?: boolean;
  showFavoriteBadge?: boolean;
  folderItemCount?: number;
  notification?: GroupedNotification;
  onRowTouchStart?: () => void;
  onPress: (app: InstalledApp) => void;
  onLongPress: (app: InstalledApp) => void;
  onOpenPopupFolder?: (app: InstalledApp) => void;
  onDismissNotification?: (key: string) => void;
  onStartReply?: (notification: GroupedNotification, appLabel: string) => void;
}

const ROW_HIT_SLOP = { top: 6, bottom: 6, left: 12, right: 12 };
const POPUP_TAP_HIT_SLOP = { top: 10, bottom: 10, left: 10, right: 10 };

export const AppRow = React.memo(function AppRow({
  app,
  iconMode,
  isFavorite = false,
  showFavoriteBadge = false,
  folderItemCount = 0,
  notification,
  onRowTouchStart,
  onPress,
  onLongPress,
  onOpenPopupFolder,
  onDismissNotification,
  onStartReply,
}: AppRowProps) {
  const { inkColor, mutedInkColor, subtleInkColor, fonts, inkShadowStyle } =
    useTheme();

  const handleTapApp = useCallback(() => {
    onPress(app);
  }, [app, onPress]);

  const handleLongPressApp = useCallback(() => {
    onLongPress(app);
  }, [app, onLongPress]);

  const handleOpenPopup = useCallback(() => {
    onOpenPopupFolder?.(app);
  }, [app, onOpenPopupFolder]);

  return (
    <View style={styles.wrapper} pointerEvents="box-none">
      <View style={styles.headerRow} pointerEvents="box-none">
        <Pressable
          onPressIn={onRowTouchStart}
          onPress={handleTapApp}
          onLongPress={handleLongPressApp}
          delayLongPress={360}
          hitSlop={ROW_HIT_SLOP}
          style={({ pressed }) => [
            styles.row,
            isFavorite ? styles.favoriteRowPadding : styles.listRowPadding,
            app.isQuietMode && styles.rowQuiet,
            pressed && styles.rowPressed,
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

          <View style={styles.labelGroup}>
            <Text
              style={[
                styles.label,
                { color: inkColor, fontFamily: fonts.medium },
                inkShadowStyle,
              ]}
              numberOfLines={1}
              ellipsizeMode="tail"
            >
              {app.label}
            </Text>

            {app.profileType !== 'personal' && (
              <Text
                style={[
                  styles.metaText,
                  { color: mutedInkColor, fontFamily: fonts.regular },
                ]}
              >
                · {app.profileType === 'private' ? 'Private' : 'Work'}
              </Text>
            )}

            {notification && notification.count > 1 && (
              <Text
                style={[
                  styles.metaText,
                  { color: mutedInkColor, fontFamily: fonts.regular },
                ]}
              >
                ({notification.count})
              </Text>
            )}

            {showFavoriteBadge && isFavorite && (
              <Text style={[styles.metaText, { color: mutedInkColor }]}>☆</Text>
            )}
          </View>
        </Pressable>

        {isFavorite && onOpenPopupFolder && (
          <Pressable
            onPressIn={onRowTouchStart}
            onPress={handleOpenPopup}
            hitSlop={POPUP_TAP_HIT_SLOP}
            style={({ pressed }) => [
              styles.popupAnchor,
              pressed && styles.rowPressed,
            ]}
          >
            <Text
              style={[
                styles.popupAnchorText,
                { color: subtleInkColor, fontFamily: fonts.regular },
              ]}
            >
              {folderItemCount > 0 ? `+${folderItemCount}` : '+'}
            </Text>
          </Pressable>
        )}
      </View>

      {notification && onDismissNotification && (
        <SwipeableNotificationPreview
          key={notification.latestKey}
          notification={notification}
          appLabel={app.label}
          onTouchStart={onRowTouchStart}
          onOpenApp={handleTapApp}
          onDismiss={onDismissNotification}
          onStartReply={onStartReply}
        />
      )}
    </View>
  );
});

const styles = StyleSheet.create({
  wrapper: {
    paddingLeft: 48,
    paddingRight: 52,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  row: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
  },
  favoriteRowPadding: {
    paddingVertical: 13,
  },
  listRowPadding: {
    paddingVertical: 10,
  },
  rowQuiet: {
    opacity: 0.45,
  },
  rowPressed: {
    opacity: 0.6,
  },
  iconSlot: {
    width: 28,
    height: 28,
    marginRight: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  labelGroup: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  label: {
    flexShrink: 1,
    fontSize: 18,
    letterSpacing: 0.15,
  },
  metaText: {
    fontSize: 13.5,
  },
  popupAnchor: {
    paddingHorizontal: 8,
    paddingVertical: 6,
    marginLeft: 6,
  },
  popupAnchorText: {
    fontSize: 15,
  },
});
