import { Feather } from '@expo/vector-icons';
import React, { useEffect } from 'react';
import { StyleSheet } from 'react-native';
import { Pressable } from 'react-native-gesture-handler';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../context/ThemeContext';
import { SCRUBBER_RIGHT_WIDTH } from './AlphabetWaveScrubber';

interface SearchFabProps {
  visible: boolean;
  onPress: () => void;
}

const FAB_SIZE = 50;
const FAB_HIT_SLOP = { top: 8, bottom: 8, left: 8, right: 8 };

export const SearchFab = React.memo(function SearchFab({
  visible,
  onPress,
}: SearchFabProps) {
  const insets = useSafeAreaInsets();
  const { isDarkInk, inkColor } = useTheme();
  const visibility = useSharedValue(visible ? 1 : 0);

  useEffect(() => {
    visibility.value = withTiming(visible ? 1 : 0, { duration: 140 });
  }, [visibility, visible]);

  const animatedStyle = useAnimatedStyle(() => ({
    opacity: visibility.value,
    transform: [{ scale: 0.9 + 0.1 * visibility.value }],
  }));

  return (
    <Animated.View
      pointerEvents={visible ? 'auto' : 'none'}
      style={[
        styles.wrapper,
        {
          bottom: insets.bottom + 18,
          right: SCRUBBER_RIGHT_WIDTH + 14,
        },
        animatedStyle,
      ]}
    >
      <Pressable
        onPress={onPress}
        hitSlop={FAB_HIT_SLOP}
        accessibilityRole="button"
        accessibilityLabel="Search apps"
        style={({ pressed }) => [
          styles.button,
          isDarkInk ? styles.buttonLightTheme : styles.buttonDarkTheme,
          pressed && styles.buttonPressed,
        ]}
      >
        <Feather name="search" size={20} color={inkColor} />
      </Pressable>
    </Animated.View>
  );
});

const styles = StyleSheet.create({
  wrapper: {
    position: 'absolute',
    zIndex: 25,
  },
  button: {
    width: FAB_SIZE,
    height: FAB_SIZE,
    borderRadius: FAB_SIZE / 2,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.24,
    shadowRadius: 8,
    elevation: 4,
  },
  buttonDarkTheme: {
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
    borderColor: 'rgba(255, 255, 255, 0.18)',
  },
  buttonLightTheme: {
    backgroundColor: 'rgba(18, 18, 18, 0.14)',
    borderColor: 'rgba(18, 18, 18, 0.18)',
  },
  buttonPressed: {
    opacity: 0.65,
    transform: [{ scale: 0.94 }],
  },
});
