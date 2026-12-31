import React, { useCallback, useEffect, useState } from 'react';
import { Linking, StyleSheet, Text, View } from 'react-native';
import { Pressable } from 'react-native-gesture-handler';
import Svg, { Defs, Mask, Rect, Text as SvgText } from 'react-native-svg';
import LauncherCore from '../../modules/launcher-core';
import { useTheme } from '../context/ThemeContext';

interface SplitDayClockProps {
  use24Hour?: boolean;
  onLongPress?: () => void;
}

const WEEKDAYS = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'] as const;
const MONTHS = [
  'JAN',
  'FEB',
  'MAR',
  'APR',
  'MAY',
  'JUN',
  'JUL',
  'AUG',
  'SEP',
  'OCT',
  'NOV',
  'DEC',
] as const;

function formatSplitClock(now: Date, use24Hour: boolean) {
  const day = WEEKDAYS[now.getDay()];
  const rawHours = now.getHours();
  const hours = use24Hour
    ? rawHours.toString().padStart(2, '0')
    : (rawHours % 12 || 12).toString();
  const minutes = now.getMinutes().toString().padStart(2, '0');
  const dateNum = now.getDate();
  const month = MONTHS[now.getMonth()];

  return {
    day,
    time: `${hours}:${minutes}`,
    date: `${dateNum} ${month}`,
  };
}

const CLOCK_WIDTH = 326;
const CLOCK_HEIGHT = 106;
const CUTOUT_TOP = 38;
const CUTOUT_HEIGHT = 30;
const HIT_SLOP = { top: 12, bottom: 12, left: 12, right: 12 };

export const SplitDayClock = React.memo(function SplitDayClock({
  use24Hour = false,
  onLongPress,
}: SplitDayClockProps) {
  const { inkColor, fonts, inkShadowStyle } = useTheme();
  const [clock, setClock] = useState(() =>
    formatSplitClock(new Date(), use24Hour)
  );

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;

    const scheduleTick = () => {
      const now = new Date();
      setClock(formatSplitClock(now, use24Hour));
      const msUntilNextMinute =
        (60 - now.getSeconds()) * 1000 - now.getMilliseconds() + 20;
      timer = setTimeout(scheduleTick, msUntilNextMinute);
    };

    scheduleTick();
    return () => {
      if (timer) clearTimeout(timer);
    };
  }, [use24Hour]);

  const handlePressTime = useCallback(() => {
    if (!LauncherCore) return;
    void LauncherCore.openClockApp();
  }, []);

  const handlePressDate = useCallback(async () => {
    const calendarUrl = `content://com.android.calendar/time/${Date.now()}`;
    try {
      await Linking.openURL(calendarUrl);
    } catch {
      await LauncherCore?.openCalendarApp();
    }
  }, []);

  return (
    <View style={styles.wrapper}>
      <View style={styles.svgContainer}>
        <Pressable
          onLongPress={onLongPress}
          delayLongPress={400}
          style={styles.svgPressable}
        >
          <Svg
            width={CLOCK_WIDTH}
            height={CLOCK_HEIGHT}
            viewBox={`0 0 ${CLOCK_WIDTH} ${CLOCK_HEIGHT}`}
            pointerEvents="none"
          >
            <Defs>
              <Mask id="splitDayMask">
                <Rect
                  x="0"
                  y="0"
                  width={CLOCK_WIDTH}
                  height={CLOCK_HEIGHT}
                  fill="white"
                />
                <Rect
                  x="0"
                  y={CUTOUT_TOP}
                  width={CLOCK_WIDTH}
                  height={CUTOUT_HEIGHT}
                  fill="black"
                />
              </Mask>
            </Defs>

            <SvgText
              x={CLOCK_WIDTH / 2 + 9}
              y="86"
              textAnchor="middle"
              fill={inkColor}
              fontFamily={fonts.display}
              fontSize="90"
              letterSpacing="18"
              mask="url(#splitDayMask)"
            >
              {clock.day}
            </SvgText>
          </Svg>
        </Pressable>

        <View style={styles.cutoutBand} pointerEvents="box-none">
          <Pressable
            onPress={handlePressTime}
            onLongPress={onLongPress}
            delayLongPress={400}
            hitSlop={HIT_SLOP}
            style={({ pressed }) => [
              styles.bandBtn,
              pressed && styles.bandBtnPressed,
            ]}
          >
            <Text
              style={[
                styles.bandText,
                { color: inkColor, fontFamily: fonts.regular },
                inkShadowStyle,
              ]}
            >
              {clock.time}
            </Text>
          </Pressable>

          <Pressable
            onPress={() => {
              void handlePressDate();
            }}
            onLongPress={onLongPress}
            delayLongPress={400}
            hitSlop={HIT_SLOP}
            style={({ pressed }) => [
              styles.bandBtn,
              pressed && styles.bandBtnPressed,
            ]}
          >
            <Text
              style={[
                styles.bandText,
                { color: inkColor, fontFamily: fonts.regular },
                inkShadowStyle,
              ]}
            >
              {clock.date}
            </Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  wrapper: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  svgContainer: {
    width: CLOCK_WIDTH,
    height: CLOCK_HEIGHT,
    alignItems: 'center',
    justifyContent: 'center',
  },
  svgPressable: {
    width: CLOCK_WIDTH,
    height: CLOCK_HEIGHT,
  },
  cutoutBand: {
    position: 'absolute',
    top: CUTOUT_TOP,
    left: 0,
    right: 0,
    height: CUTOUT_HEIGHT,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 6,
  },
  bandBtn: {
    justifyContent: 'center',
    paddingVertical: 2,
  },
  bandBtnPressed: {
    opacity: 0.55,
  },
  bandText: {
    fontSize: 16.5,
    letterSpacing: 2.4,
    fontVariant: ['tabular-nums'],
  },
});
