import React, { useMemo, useState } from 'react';
import { Image, type ImageStyle, StyleSheet, View } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { useTheme } from '../context/ThemeContext';

export const MatteGreyFallback = React.memo(function MatteGreyFallback() {
  return (
    <View style={styles.container} pointerEvents="none">
      <Svg width="100%" height="100%" style={StyleSheet.absoluteFill}>
        <Defs>
          <LinearGradient id="matteGreyGrad" x1="0%" y1="0%" x2="0%" y2="100%">
            <Stop offset="0%" stopColor="#323232" stopOpacity="1" />
            <Stop offset="50%" stopColor="#202020" stopOpacity="1" />
            <Stop offset="100%" stopColor="#0E0E0E" stopOpacity="1" />
          </LinearGradient>
        </Defs>
        <Rect x="0" y="0" width="100%" height="100%" fill="url(#matteGreyGrad)" />
      </Svg>
    </View>
  );
});

export const CustomWallpaperBackground = React.memo(
  function CustomWallpaperBackground() {
    const {
      backgroundTheme,
      customWallpaperUri,
      wallpaperDimOpacity,
      wallpaperBlurRadius,
      wallpaperAlignment,
    } = useTheme();
    const [failedUri, setFailedUri] = useState<string | null>(null);

    const imageStyle = useMemo<ImageStyle>(() => {
      if (wallpaperAlignment === 'top') {
        return {
          position: 'absolute',
          left: 0,
          right: 0,
          top: 0,
          height: '112%',
        };
      }
      if (wallpaperAlignment === 'bottom') {
        return {
          position: 'absolute',
          left: 0,
          right: 0,
          bottom: 0,
          height: '112%',
        };
      }
      return StyleSheet.absoluteFill;
    }, [wallpaperAlignment]);

    const dimOverlayStyle = useMemo(
      () => [
        StyleSheet.absoluteFill,
        { backgroundColor: `rgba(0, 0, 0, ${wallpaperDimOpacity})` },
      ],
      [wallpaperDimOpacity]
    );

    if (backgroundTheme !== 'custom_image') {
      return null;
    }

    if (!customWallpaperUri || failedUri === customWallpaperUri) {
      return <MatteGreyFallback />;
    }

    return (
      <View style={styles.container} pointerEvents="none">
        <Image
          source={{ uri: customWallpaperUri }}
          resizeMode="cover"
          fadeDuration={0}
          blurRadius={wallpaperBlurRadius > 0 ? wallpaperBlurRadius : undefined}
          onError={(event) => {
            console.warn(
              '[WALLPAPER] Image render error:',
              customWallpaperUri,
              event?.nativeEvent?.error
            );
            setFailedUri(customWallpaperUri);
          }}
          style={imageStyle}
        />

        <View style={dimOverlayStyle} pointerEvents="none" />

        <Svg
          width="100%"
          height="100%"
          style={StyleSheet.absoluteFill}
          pointerEvents="none"
        >
          <Defs>
            <LinearGradient id="customTopScrim" x1="0%" y1="0%" x2="0%" y2="100%">
              <Stop offset="0%" stopColor="#000000" stopOpacity="0.34" />
              <Stop offset="24%" stopColor="#000000" stopOpacity="0.06" />
              <Stop offset="100%" stopColor="#000000" stopOpacity="0.18" />
            </LinearGradient>
            <LinearGradient id="customLeftScrim" x1="0%" y1="0%" x2="100%" y2="0%">
              <Stop offset="0%" stopColor="#000000" stopOpacity="0.24" />
              <Stop offset="60%" stopColor="#000000" stopOpacity="0.04" />
              <Stop offset="100%" stopColor="#000000" stopOpacity="0" />
            </LinearGradient>
          </Defs>
          <Rect
            x="0"
            y="0"
            width="100%"
            height="100%"
            fill="url(#customTopScrim)"
          />
          <Rect
            x="0"
            y="0"
            width="100%"
            height="100%"
            fill="url(#customLeftScrim)"
          />
        </Svg>
      </View>
    );
  }
);

const styles = StyleSheet.create({
  container: {
    ...StyleSheet.absoluteFill,
    overflow: 'hidden',
    backgroundColor: 'transparent',
  },
});
