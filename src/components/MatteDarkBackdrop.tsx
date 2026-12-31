import React from 'react';
import { StyleSheet, View } from 'react-native';
import { useTheme } from '../context/ThemeContext';
import {
  CustomWallpaperBackground,
  MatteGreyFallback,
} from './CustomWallpaperBackground';

export const MatteDarkBackdrop = React.memo(function MatteDarkBackdrop() {
  const { backgroundTheme } = useTheme();

  if (backgroundTheme === 'wallpaper') {
    return null;
  }

  if (backgroundTheme === 'amoled_black') {
    return <View style={styles.amoled} pointerEvents="none" />;
  }

  if (backgroundTheme === 'custom_image') {
    return <CustomWallpaperBackground />;
  }

  return <MatteGreyFallback />;
});

const styles = StyleSheet.create({
  amoled: {
    ...StyleSheet.absoluteFill,
    backgroundColor: '#000000',
  },
});
