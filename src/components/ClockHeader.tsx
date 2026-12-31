import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

interface ClockHeaderProps {
  isDefaultLauncher: boolean;
  onRequestDefaultLauncher: () => void;
}

function formatClock(now: Date): { time: string; date: string } {
  const hours = now.getHours().toString().padStart(2, '0');
  const minutes = now.getMinutes().toString().padStart(2, '0');
  const date = now.toLocaleDateString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
  return { time: `${hours}:${minutes}`, date };
}

export const ClockHeader = React.memo(function ClockHeader({
  isDefaultLauncher,
  onRequestDefaultLauncher,
}: ClockHeaderProps) {
  const [clock, setClock] = useState(() => formatClock(new Date()));

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;

    const scheduleNextTick = () => {
      const now = new Date();
      setClock(formatClock(now));
      const msUntilNextMinute =
        (60 - now.getSeconds()) * 1000 - now.getMilliseconds() + 20;
      timer = setTimeout(scheduleNextTick, msUntilNextMinute);
    };

    scheduleNextTick();
    return () => {
      if (timer) clearTimeout(timer);
    };
  }, []);

  return (
    <View style={styles.container}>
      <Text style={styles.timeText}>{clock.time}</Text>
      <Text style={styles.dateText}>{clock.date}</Text>

      {!isDefaultLauncher && (
        <Pressable
          onPress={onRequestDefaultLauncher}
          style={({ pressed }) => [
            styles.defaultPill,
            pressed && styles.defaultPillPressed,
          ]}
        >
          <View style={styles.defaultDot} />
          <Text style={styles.defaultText}>Set as default launcher</Text>
        </Pressable>
      )}
    </View>
  );
});

const styles = StyleSheet.create({
  container: {
    paddingTop: 28,
    paddingHorizontal: 28,
    alignItems: 'flex-start',
  },
  timeText: {
    color: '#FFFFFF',
    fontSize: 58,
    fontWeight: '300',
    letterSpacing: -1.5,
    fontVariant: ['tabular-nums'],
    textShadowColor: 'rgba(0, 0, 0, 0.45)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 8,
  },
  dateText: {
    color: 'rgba(255, 255, 255, 0.86)',
    fontSize: 16,
    fontWeight: '500',
    letterSpacing: 0.4,
    marginTop: 2,
    textShadowColor: 'rgba(0, 0, 0, 0.45)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 6,
  },
  defaultPill: {
    marginTop: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: 'rgba(18, 22, 30, 0.62)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.24)',
  },
  defaultPillPressed: {
    opacity: 0.78,
  },
  defaultDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: '#7DD3FC',
  },
  defaultText: {
    color: '#F8FAFC',
    fontSize: 12.5,
    fontWeight: '600',
  },
});
