import React, { useState } from 'react';
import {
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import { LauncherWidgetView } from '../../modules/launcher-core';
import type { StoredWidgetRecord } from '../db/launcherDb';

interface WidgetStackProps {
  enabled: boolean;
  widgets: StoredWidgetRecord[];
}

export const WidgetStack = React.memo(function WidgetStack({
  enabled,
  widgets,
}: WidgetStackProps) {
  const { width: screenWidth } = useWindowDimensions();
  const [activePage, setActivePage] = useState(0);

  if (!enabled || widgets.length === 0) {
    return null;
  }

  const cardWidth = Math.max(200, screenWidth - 96);

  const handleMomentumEnd = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const x = e.nativeEvent.contentOffset.x;
    const nextPage = Math.round(x / cardWidth);
    setActivePage(Math.max(0, Math.min(widgets.length - 1, nextPage)));
  };

  return (
    <View style={styles.container}>
      <ScrollView
        horizontal
        pagingEnabled
        nestedScrollEnabled
        showsHorizontalScrollIndicator={false}
        onMomentumScrollEnd={handleMomentumEnd}
        style={[styles.pager, { width: cardWidth }]}
      >
        {widgets.map((widget) => {
          const cardHeight = Math.max(110, Math.min(180, widget.minHeight || 140));
          return (
            <View
              key={widget.appWidgetId}
              style={[styles.card, { width: cardWidth, height: cardHeight }]}
            >
              <LauncherWidgetView
                appWidgetId={widget.appWidgetId}
                style={styles.nativeWidget}
              />
            </View>
          );
        })}
      </ScrollView>

      {widgets.length > 1 && (
        <View style={styles.dots}>
          {widgets.map((w, idx) => (
            <View
              key={w.appWidgetId}
              style={[
                styles.dot,
                idx === activePage ? styles.dotActive : styles.dotInactive,
              ]}
            />
          ))}
        </View>
      )}
    </View>
  );
});

const styles = StyleSheet.create({
  container: {
    marginTop: 18,
    marginLeft: 48,
    marginRight: 48,
    alignItems: 'center',
  },
  pager: {
    borderRadius: 16,
  },
  card: {
    borderRadius: 16,
    overflow: 'hidden',
    backgroundColor: 'rgba(28, 28, 28, 0.72)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(245, 245, 245, 0.14)',
  },
  nativeWidget: {
    flex: 1,
    width: '100%',
    height: '100%',
  },
  dots: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginTop: 8,
  },
  dot: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
  },
  dotActive: {
    backgroundColor: '#F5F5F5',
  },
  dotInactive: {
    backgroundColor: 'rgba(245, 245, 245, 0.3)',
  },
});
