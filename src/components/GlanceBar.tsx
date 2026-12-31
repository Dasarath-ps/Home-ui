import { MaterialCommunityIcons } from '@expo/vector-icons';
import React, { useCallback, useEffect } from 'react';
import { Linking, StyleSheet, Text, View } from 'react-native';
import { Pressable } from 'react-native-gesture-handler';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';
import LauncherCore, {
  type CalendarEventItem,
} from '../../modules/launcher-core';
import { useTheme } from '../context/ThemeContext';
import { getGoogleTaskKey } from '../hooks/useGoogleTasks';
import type { WeatherSnapshot } from '../hooks/useWeatherGlance';
import type { GoogleTaskItem } from '../services/googleTasks';

interface GlanceBarProps {
  weatherEnabled: boolean;
  weather: WeatherSnapshot | null;
  calendarEnabled: boolean;
  hasCalendarPermission: boolean;
  upcomingEvents: CalendarEventItem[];
  isTasksConnected: boolean;
  visiblePendingTasks: GoogleTaskItem[];
  remainingIncompleteCount: number;
  completingIds: Set<string>;
  tasksError: string | null;
  onPressWeather: () => void;
  onPressConnectTasks: () => void;
  onPressGrantCalendar: () => void;
  onToggleTask: (task: GoogleTaskItem) => void;
  onTouchStart?: () => void;
}

interface TaskCardRowProps {
  task: GoogleTaskItem;
  isCompleting: boolean;
  onToggle: (task: GoogleTaskItem) => void;
  onTouchStart?: () => void;
}

function mapWeatherCodeToIcon(
  code: number
): keyof typeof MaterialCommunityIcons.glyphMap {
  if (code === 0) return 'weather-sunny';
  if (code === 1 || code === 2) return 'weather-partly-cloudy';
  if (code === 3) return 'weather-cloudy';
  if (code === 45 || code === 48) return 'weather-fog';
  if (code >= 51 && code <= 67) return 'weather-rainy';
  if (code >= 71 && code <= 77) return 'weather-snowy';
  if (code >= 80 && code <= 82) return 'weather-pouring';
  if (code >= 85 && code <= 86) return 'weather-snowy';
  if (code >= 95) return 'weather-lightning';
  return 'weather-cloudy';
}

function formatEventTime(event: CalendarEventItem): string {
  if (event.allDay) return 'Today';
  const date = new Date(event.begin);
  return date.toLocaleTimeString(undefined, {
    hour: 'numeric',
    minute: '2-digit',
  });
}

const TaskCardRow = React.memo(function TaskCardRow({
  task,
  isCompleting,
  onToggle,
  onTouchStart,
}: TaskCardRowProps) {
  const { inkColor, mutedInkColor, subtleInkColor, fonts, inkShadowStyle } =
    useTheme();
  const rowOpacity = useSharedValue(1);

  useEffect(() => {
    if (isCompleting) {
      rowOpacity.value = withDelay(320, withTiming(0, { duration: 260 }));
    } else {
      rowOpacity.value = withTiming(1, { duration: 150 });
    }
  }, [isCompleting, rowOpacity]);

  const animatedStyle = useAnimatedStyle(() => ({
    opacity: rowOpacity.value,
  }));

  const handlePress = useCallback(() => {
    onToggle(task);
  }, [onToggle, task]);

  return (
    <Animated.View style={animatedStyle}>
      <Pressable
        onPressIn={onTouchStart}
        onPress={handlePress}
        disabled={isCompleting}
        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        style={({ pressed }) => [
          styles.taskRow,
          pressed && !isCompleting && styles.pressed,
        ]}
      >
        <Text
          style={[
            styles.taskCircle,
            {
              color: isCompleting ? subtleInkColor : mutedInkColor,
              fontFamily: fonts.regular,
            },
          ]}
        >
          {isCompleting ? '●' : '○'}
        </Text>
        <Text
          style={[
            styles.itemText,
            styles.taskLabel,
            {
              color: isCompleting ? subtleInkColor : inkColor,
              fontFamily: fonts.regular,
            },
            isCompleting && styles.taskCompletedText,
            inkShadowStyle,
          ]}
          numberOfLines={1}
        >
          {task.title}
        </Text>
      </Pressable>
    </Animated.View>
  );
});

export const GlanceBar = React.memo(function GlanceBar({
  weatherEnabled,
  weather,
  calendarEnabled,
  hasCalendarPermission,
  upcomingEvents,
  isTasksConnected,
  visiblePendingTasks,
  remainingIncompleteCount,
  completingIds,
  tasksError,
  onPressWeather,
  onPressConnectTasks,
  onPressGrantCalendar,
  onToggleTask,
  onTouchStart,
}: GlanceBarProps) {
  const {
    backgroundTheme,
    inkColor,
    mutedInkColor,
    subtleInkColor,
    fonts,
    inkShadowStyle,
    isDarkInk,
  } = useTheme();

  const showWeather = weatherEnabled && weather !== null;
  const visibleEvents = upcomingEvents.slice(0, 2);

  const cardSurfaceStyle = {
    backgroundColor:
      backgroundTheme === 'custom_image'
        ? 'rgba(0, 0, 0, 0.28)'
        : isDarkInk
          ? 'rgba(18, 18, 18, 0.08)'
          : 'rgba(255, 255, 255, 0.06)',
    borderColor:
      backgroundTheme === 'custom_image'
        ? 'rgba(255, 255, 255, 0.16)'
        : isDarkInk
          ? 'rgba(18, 18, 18, 0.16)'
          : 'rgba(255, 255, 255, 0.1)',
  };

  const badgeSurfaceStyle = {
    backgroundColor: isDarkInk
      ? 'rgba(18, 18, 18, 0.1)'
      : 'rgba(255, 255, 255, 0.1)',
  };

  const handleOpenCalendarToday = useCallback(async (timestampMs?: number) => {
    const targetMs = timestampMs ?? Date.now();
    try {
      await Linking.openURL(`content://com.android.calendar/time/${targetMs}`);
    } catch {
      await LauncherCore?.openCalendarApp();
    }
  }, []);

  const handlePressEventsCard = useCallback(() => {
    if (!hasCalendarPermission) {
      onPressGrantCalendar();
    } else {
      void handleOpenCalendarToday(visibleEvents[0]?.begin);
    }
  }, [
    handleOpenCalendarToday,
    hasCalendarPermission,
    onPressGrantCalendar,
    visibleEvents,
  ]);

  return (
    <View style={styles.container} pointerEvents="box-none">
      {showWeather && weather && (
        <Pressable
          onPressIn={onTouchStart}
          onPress={onPressWeather}
          hitSlop={8}
          style={({ pressed }) => [
            styles.weatherLine,
            pressed && styles.pressed,
          ]}
        >
          <MaterialCommunityIcons
            name={mapWeatherCodeToIcon(weather.weatherCode)}
            size={14}
            color={mutedInkColor}
          />
          <Text
            style={[
              styles.weatherText,
              { color: mutedInkColor, fontFamily: fonts.regular },
              inkShadowStyle,
            ]}
          >
            {weather.temperatureC}°C
            {weather.highC !== null && weather.lowC !== null
              ? `  ·  ${weather.lowC}° / ${weather.highC}°`
              : ''}
            {weather.cityLabel ? `  ·  ${weather.cityLabel}` : ''}
          </Text>
        </Pressable>
      )}

      <View style={styles.cardsRow} pointerEvents="box-none">
        {calendarEnabled && (
          <View style={[styles.card, cardSurfaceStyle]}>
            <Pressable
              onPressIn={onTouchStart}
              onPress={handlePressEventsCard}
              style={({ pressed }) => [
                styles.cardBody,
                pressed && styles.cardPressed,
              ]}
            >
              <View style={styles.cardHeader}>
                <Text
                  style={[
                    styles.cardTitle,
                    { color: mutedInkColor, fontFamily: fonts.medium },
                  ]}
                >
                  EVENTS
                </Text>
                <View style={[styles.countBadge, badgeSurfaceStyle]}>
                  <Text
                    style={[
                      styles.countText,
                      { color: mutedInkColor, fontFamily: fonts.medium },
                    ]}
                  >
                    {upcomingEvents.length}
                  </Text>
                </View>
              </View>

              {!hasCalendarPermission ? (
                <Text
                  style={[
                    styles.emptyStateText,
                    { color: subtleInkColor, fontFamily: fonts.regular },
                  ]}
                  numberOfLines={2}
                >
                  Grant calendar access
                </Text>
              ) : visibleEvents.length === 0 ? (
                <Text
                  style={[
                    styles.emptyStateText,
                    { color: subtleInkColor, fontFamily: fonts.regular },
                  ]}
                  numberOfLines={1}
                >
                  No events today
                </Text>
              ) : (
                <View style={styles.cardList}>
                  {visibleEvents.map((event) => (
                    <Pressable
                      key={event.id}
                      onPressIn={onTouchStart}
                      onPress={() => {
                        void handleOpenCalendarToday(event.begin);
                      }}
                      hitSlop={4}
                      style={({ pressed }) => [pressed && styles.pressed]}
                    >
                      <Text
                        style={[
                          styles.itemText,
                          { color: inkColor, fontFamily: fonts.regular },
                          inkShadowStyle,
                        ]}
                        numberOfLines={1}
                      >
                        {formatEventTime(event)} · {event.title}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              )}
            </Pressable>
          </View>
        )}

        <View style={[styles.card, cardSurfaceStyle]}>
          <View style={styles.cardHeader}>
            <View style={styles.tasksHeaderLeft}>
              <Text
                style={[
                  styles.cardTitle,
                  { color: mutedInkColor, fontFamily: fonts.medium },
                ]}
              >
                TASKS
              </Text>
              {tasksError && isTasksConnected ? (
                <Text
                  style={[
                    styles.errorIndicator,
                    { color: subtleInkColor, fontFamily: fonts.regular },
                  ]}
                >
                  !
                </Text>
              ) : null}
            </View>
            <View style={[styles.countBadge, badgeSurfaceStyle]}>
              <Text
                style={[
                  styles.countText,
                  { color: mutedInkColor, fontFamily: fonts.medium },
                ]}
              >
                {remainingIncompleteCount}
              </Text>
            </View>
          </View>

          {!isTasksConnected ? (
            <Pressable
              onPressIn={onTouchStart}
              onPress={onPressConnectTasks}
              hitSlop={8}
              style={({ pressed }) => [pressed && styles.pressed]}
            >
              <Text
                style={[
                  styles.connectText,
                  { color: inkColor, fontFamily: fonts.regular },
                  inkShadowStyle,
                ]}
                numberOfLines={2}
              >
                Connect Google Tasks
              </Text>
            </Pressable>
          ) : visiblePendingTasks.length === 0 ? (
            <Text
              style={[
                styles.emptyStateText,
                { color: subtleInkColor, fontFamily: fonts.regular },
              ]}
              numberOfLines={1}
            >
              All done for today
            </Text>
          ) : (
            <View style={styles.cardList}>
              {visiblePendingTasks.map((task) => {
                const key = getGoogleTaskKey(task);
                return (
                  <TaskCardRow
                    key={key}
                    task={task}
                    isCompleting={completingIds.has(key)}
                    onToggle={onToggleTask}
                    onTouchStart={onTouchStart}
                  />
                );
              })}
            </View>
          )}
        </View>
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  container: {
    marginTop: 12,
    paddingLeft: 44,
    paddingRight: 48,
    gap: 10,
  },
  weatherLine: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  weatherText: {
    fontSize: 12.5,
    letterSpacing: 0.4,
  },
  cardsRow: {
    flexDirection: 'row',
    gap: 10,
    alignItems: 'stretch',
  },
  card: {
    flex: 1,
    minWidth: 0,
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 11,
    paddingVertical: 10,
    gap: 6,
  },
  cardBody: {
    gap: 6,
  },
  cardPressed: {
    opacity: 0.78,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  tasksHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  cardTitle: {
    fontSize: 10,
    letterSpacing: 1.4,
  },
  errorIndicator: {
    fontSize: 10,
    opacity: 0.75,
  },
  countBadge: {
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 999,
  },
  countText: {
    fontSize: 10,
  },
  cardList: {
    gap: 6,
  },
  itemText: {
    fontSize: 12,
    lineHeight: 16,
    letterSpacing: 0.15,
  },
  emptyStateText: {
    fontSize: 11.5,
    lineHeight: 16,
  },
  connectText: {
    fontSize: 11.5,
    lineHeight: 16,
    opacity: 0.85,
  },
  taskRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 1,
  },
  taskCircle: {
    fontSize: 11.5,
  },
  taskLabel: {
    flex: 1,
  },
  taskCompletedText: {
    textDecorationLine: 'line-through',
    opacity: 0.6,
  },
  pressed: {
    opacity: 0.6,
  },
});
