import React, { useCallback, useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import type { GroupedNotification } from '../../modules/launcher-core';
import { useTheme } from '../context/ThemeContext';

interface SwipeableNotificationPreviewProps {
  notification: GroupedNotification;
  appLabel: string;
  onTouchStart?: () => void;
  onOpenApp: () => void;
  onDismiss: (key: string) => void;
  onStartReply?: (notification: GroupedNotification, appLabel: string) => void;
}

const DISMISS_THRESHOLD_PX = 80;

export const SwipeableNotificationPreview = React.memo(
  function SwipeableNotificationPreview({
    notification,
    appLabel,
    onTouchStart,
    onOpenApp,
    onDismiss,
    onStartReply,
  }: SwipeableNotificationPreviewProps) {
    const { inkColor, mutedInkColor, fonts, inkShadowStyle } = useTheme();
    const translateX = useSharedValue(0);

    const previewText = useMemo(() => {
      if (notification.title && notification.title !== appLabel) {
        return notification.text
          ? `${notification.title}: ${notification.text}`
          : notification.title;
      }
      return notification.text || notification.title;
    }, [appLabel, notification.text, notification.title]);

    const handleTriggerDismiss = useCallback(() => {
      onDismiss(notification.latestKey);
    }, [notification.latestKey, onDismiss]);

    const gesture = useMemo(() => {
      const panGesture = Gesture.Pan()
        .activeOffsetX([-12, 12])
        .failOffsetY([-10, 10])
        .onBegin(() => {
          'worklet';
          if (onTouchStart) {
            scheduleOnRN(onTouchStart);
          }
        })
        .onUpdate((event) => {
          'worklet';
          translateX.value = event.translationX;
        })
        .onEnd((event) => {
          'worklet';
          if (Math.abs(event.translationX) >= DISMISS_THRESHOLD_PX) {
            const direction = event.translationX >= 0 ? 1 : -1;
            translateX.value = withTiming(
              direction * 380,
              { duration: 150 },
              (finished) => {
                if (finished) {
                  scheduleOnRN(handleTriggerDismiss);
                }
              }
            );
          } else {
            translateX.value = withSpring(0, {
              damping: 20,
              stiffness: 280,
            });
          }
        });

      const tapGesture = Gesture.Tap().onEnd((_event, success) => {
        'worklet';
        if (success) {
          scheduleOnRN(onOpenApp);
        }
      });

      return Gesture.Exclusive(panGesture, tapGesture);
    }, [handleTriggerDismiss, onOpenApp, onTouchStart, translateX]);

    const animatedStyle = useAnimatedStyle(() => {
      const progress = Math.min(1, Math.abs(translateX.value) / 150);
      return {
        transform: [{ translateX: translateX.value }],
        opacity: 1 - progress,
      };
    });

    if (!previewText) return null;

    return (
      <View style={styles.container}>
        <GestureDetector gesture={gesture}>
          <Animated.View style={[styles.swipeBody, animatedStyle]}>
            <Text
              style={[
                styles.notifPreview,
                { color: mutedInkColor, fontFamily: fonts.regular },
                inkShadowStyle,
              ]}
              numberOfLines={1}
            >
              {previewText}
            </Text>
          </Animated.View>
        </GestureDetector>

        {notification.hasReply && onStartReply && (
          <Pressable
            onPressIn={onTouchStart}
            onPress={() => onStartReply(notification, appLabel)}
            hitSlop={8}
            style={({ pressed }) => [
              styles.replyBtn,
              pressed && styles.replyBtnPressed,
            ]}
          >
            <Text
              style={[
                styles.replyText,
                { color: inkColor, fontFamily: fonts.medium },
                inkShadowStyle,
              ]}
            >
              {notification.replyLabel || 'Reply'}
            </Text>
          </Pressable>
        )}
      </View>
    );
  }
);

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: 51,
    paddingTop: 5,
    gap: 10,
  },
  swipeBody: {
    flex: 1,
    paddingVertical: 3,
  },
  notifPreview: {
    fontSize: 12.5,
    letterSpacing: 0.1,
  },
  replyBtn: {
    paddingVertical: 2,
    paddingHorizontal: 6,
  },
  replyBtnPressed: {
    opacity: 0.55,
  },
  replyText: {
    fontSize: 12,
    opacity: 0.82,
  },
});
