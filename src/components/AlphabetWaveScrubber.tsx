import React, { useMemo } from 'react';
import {
  StyleSheet,
  Text,
  type TextStyle,
  View,
  type LayoutChangeEvent,
} from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  type SharedValue,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Circle } from 'react-native-svg';
import { scheduleOnRN } from 'react-native-worklets';
import { useTheme } from '../context/ThemeContext';
import { ALPHABET_LETTERS, type AlphabetLetter } from '../hooks/useLauncherApps';

export const SCRUBBER_ITEMS = ['☆', ...ALPHABET_LETTERS, '○'] as const;
export type ScrubberItem = (typeof SCRUBBER_ITEMS)[number];
export const SCRUBBER_RIGHT_WIDTH = 42;

interface AlphabetWaveScrubberProps {
  topOffset: number;
  bottomOffset: number;
  disabled?: boolean;
  letterAvailability: boolean[];
  activeLetter: AlphabetLetter | null;
  onActiveLetterChange: (letter: AlphabetLetter) => void;
  onSelectFavorites: () => void;
  onOpenSearchMenu: () => void;
  onScrubStart?: () => void;
}

interface WaveLetterItemProps {
  item: ScrubberItem;
  index: number;
  total: number;
  hasApps: boolean;
  isSelected: boolean;
  inkColor: string;
  fontFamily: string;
  inkShadowStyle: TextStyle;
  touchY: SharedValue<number>;
  isScrubbing: SharedValue<number>;
  barHeight: SharedValue<number>;
}

const MAX_WAVE_BOW_PX = 58;
const WAVE_RADIUS_ITEMS = 4.3;

const WaveLetterItem = React.memo(function WaveLetterItem({
  item,
  index,
  total,
  hasApps,
  isSelected,
  inkColor,
  fontFamily,
  inkShadowStyle,
  touchY,
  isScrubbing,
  barHeight,
}: WaveLetterItemProps) {
  const animatedStyle = useAnimatedStyle(() => {
    const h = barHeight.value;
    if (h <= 1) {
      return {
        transform: [{ translateX: 0 }, { scale: 1 }],
        opacity: hasApps ? 0.92 : 0.36,
      };
    }

    const itemHeight = h / total;
    const centerY = (index + 0.5) * itemHeight;
    const dist = Math.abs(touchY.value - centerY);
    const radius = itemHeight * WAVE_RADIUS_ITEMS;
    const t = Math.max(0, 1 - dist / radius);
    const wave = t * t * (3 - 2 * t);
    const active = isScrubbing.value;

    const translateX = -wave * MAX_WAVE_BOW_PX * active;
    const scale = 1 + wave * 0.78 * active;
    const baseOpacity = hasApps ? 0.92 : 0.36;
    const opacity = baseOpacity + wave * (1 - baseOpacity) * active;

    return {
      transform: [{ translateX }, { scale }],
      opacity,
    };
  });

  return (
    <Animated.View style={[styles.letterSlot, animatedStyle]}>
      {item === '○' ? (
        <Svg width={10} height={10} viewBox="0 0 10 10" fill="none">
          <Circle
            cx="5"
            cy="5"
            r="3.2"
            stroke={inkColor}
            strokeWidth={1.35}
          />
        </Svg>
      ) : (
        <Text
          style={[
            styles.letterText,
            { color: inkColor, fontFamily },
            inkShadowStyle,
            item === '☆' && styles.starText,
            isSelected && styles.letterSelected,
          ]}
        >
          {item}
        </Text>
      )}
    </Animated.View>
  );
});

export const AlphabetWaveScrubber = React.memo(function AlphabetWaveScrubber({
  topOffset,
  bottomOffset,
  disabled = false,
  letterAvailability,
  activeLetter,
  onActiveLetterChange,
  onSelectFavorites,
  onOpenSearchMenu,
  onScrubStart,
}: AlphabetWaveScrubberProps) {
  const { inkColor, fonts, isDarkInk, inkShadowStyle } = useTheme();
  const total = SCRUBBER_ITEMS.length;
  const touchY = useSharedValue(-1000);
  const isScrubbing = useSharedValue(0);
  const barHeight = useSharedValue(1);
  const activeIndex = useSharedValue(-1);

  const handleIndexSelected = React.useCallback(
    (idx: number, isFinalRelease: boolean) => {
      const item = SCRUBBER_ITEMS[idx];
      if (!item) return;

      if (item === '☆') {
        onSelectFavorites();
        return;
      }
      if (item === '○') {
        if (isFinalRelease) {
          onOpenSearchMenu();
        }
        return;
      }
      onActiveLetterChange(item);
    },
    [onActiveLetterChange, onOpenSearchMenu, onSelectFavorites]
  );

  const bubbleAnimatedStyle = useAnimatedStyle(() => {
    const h = barHeight.value;
    const clampedY = Math.max(24, Math.min(h - 24, touchY.value));
    const idx = activeIndex.value;
    const isCircle = idx === total - 1;
    return {
      opacity: isScrubbing.value * (isCircle ? 0.9 : 1),
      transform: [
        { translateY: clampedY - 24 },
        { translateX: -94 * isScrubbing.value },
        { scale: 0.78 + 0.22 * isScrubbing.value },
      ],
    };
  });

  const panGesture = useMemo(
    () =>
      Gesture.Pan()
        .enabled(!disabled)
        .minDistance(0)
        .onBegin((event) => {
          'worklet';
          touchY.value = event.y;
          isScrubbing.value = withSpring(1, {
            damping: 22,
            stiffness: 320,
            mass: 0.6,
          });
          const h = Math.max(1, barHeight.value);
          const idx = Math.max(
            0,
            Math.min(total - 1, Math.floor((event.y / h) * total))
          );
          activeIndex.value = idx;
          if (onScrubStart) {
            scheduleOnRN(onScrubStart);
          }
          scheduleOnRN(handleIndexSelected, idx, false);
        })
        .onUpdate((event) => {
          'worklet';
          touchY.value = event.y;
          const h = Math.max(1, barHeight.value);
          const idx = Math.max(
            0,
            Math.min(total - 1, Math.floor((event.y / h) * total))
          );
          if (idx !== activeIndex.value) {
            activeIndex.value = idx;
            scheduleOnRN(handleIndexSelected, idx, false);
          }
        })
        .onFinalize(() => {
          'worklet';
          const releasedIdx = activeIndex.value;
          isScrubbing.value = withTiming(0, { duration: 180 });
          touchY.value = -1000;
          activeIndex.value = -1;
          if (releasedIdx === total - 1) {
            scheduleOnRN(handleIndexSelected, releasedIdx, true);
          }
        }),
    [
      activeIndex,
      barHeight,
      disabled,
      handleIndexSelected,
      isScrubbing,
      onScrubStart,
      total,
      touchY,
    ]
  );

  const handleLayout = (event: LayoutChangeEvent) => {
    barHeight.value = Math.max(1, event.nativeEvent.layout.height);
  };

  return (
    <View
      style={[styles.wrapper, { top: topOffset, bottom: bottomOffset }]}
      pointerEvents={disabled ? 'none' : 'box-none'}
    >
      <Animated.View
        style={[
          styles.floatingBubble,
          isDarkInk ? styles.bubbleLight : styles.bubbleDark,
          bubbleAnimatedStyle,
        ]}
        pointerEvents="none"
      >
        <Text
          style={[
            styles.bubbleText,
            { color: inkColor, fontFamily: fonts.display },
          ]}
        >
          {activeLetter ?? '☆'}
        </Text>
      </Animated.View>

      <GestureDetector gesture={panGesture}>
        <View style={styles.rail} onLayout={handleLayout}>
          {SCRUBBER_ITEMS.map((item, index) => {
            const hasApps =
              item === '☆' || item === '○'
                ? true
                : (letterAvailability[index - 1] ?? false);

            return (
              <WaveLetterItem
                key={item}
                item={item}
                index={index}
                total={total}
                hasApps={hasApps}
                isSelected={
                  item === '☆'
                    ? activeLetter === null
                    : activeLetter === item
                }
                inkColor={inkColor}
                fontFamily={fonts.medium}
                inkShadowStyle={inkShadowStyle}
                touchY={touchY}
                isScrubbing={isScrubbing}
                barHeight={barHeight}
              />
            );
          })}
        </View>
      </GestureDetector>
    </View>
  );
});

const styles = StyleSheet.create({
  wrapper: {
    position: 'absolute',
    right: 2,
    width: 40,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 20,
  },
  rail: {
    flex: 1,
    width: 40,
    paddingRight: 8,
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  letterSlot: {
    flex: 1,
    width: 30,
    alignItems: 'center',
    justifyContent: 'center',
  },
  letterText: {
    fontSize: 11.5,
    letterSpacing: 0.2,
  },
  starText: {
    fontSize: 12,
  },
  letterSelected: {
    fontWeight: '700',
  },
  floatingBubble: {
    position: 'absolute',
    right: 8,
    top: 0,
    width: 46,
    height: 46,
    borderRadius: 23,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bubbleDark: {
    backgroundColor: 'rgba(20, 20, 20, 0.88)',
    borderColor: 'rgba(245, 245, 245, 0.26)',
  },
  bubbleLight: {
    backgroundColor: 'rgba(245, 245, 245, 0.88)',
    borderColor: 'rgba(18, 18, 18, 0.2)',
  },
  bubbleText: {
    fontSize: 20,
  },
});
