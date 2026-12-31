import React from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import type { MediaInfo } from '../../modules/launcher-core';
import { useTheme } from '../context/ThemeContext';

interface MediaCardProps {
  media: MediaInfo | null;
  onPlayPause: () => void;
  onNext: () => void;
  onPrevious: () => void;
  onOpenApp?: (packageName: string) => void;
}

export const MediaCard = React.memo(function MediaCard({
  media,
  onPlayPause,
  onNext,
  onPrevious,
  onOpenApp,
}: MediaCardProps) {
  const { inkColor, mutedInkColor, subtleInkColor, fonts, inkShadowStyle } =
    useTheme();

  if (
    !media ||
    (media.playbackState !== 'playing' &&
      media.playbackState !== 'paused' &&
      media.playbackState !== 'buffering')
  ) {
    return null;
  }

  return (
    <View style={styles.card}>
      <Pressable
        onPress={() => onOpenApp?.(media.packageName)}
        style={styles.trackArea}
      >
        {media.albumArtUri ? (
          <Image
            source={{ uri: media.albumArtUri }}
            style={styles.artwork}
            fadeDuration={0}
          />
        ) : (
          <View
            style={[
              styles.artworkFallback,
              { borderColor: subtleInkColor },
            ]}
          >
            <Text style={[styles.artworkGlyph, { color: inkColor }]}>♪</Text>
          </View>
        )}

        <View style={styles.meta}>
          <Text
            style={[
              styles.title,
              { color: inkColor, fontFamily: fonts.medium },
              inkShadowStyle,
            ]}
            numberOfLines={1}
          >
            {media.title}
          </Text>
          {media.artist ? (
            <Text
              style={[
                styles.artist,
                { color: mutedInkColor, fontFamily: fonts.regular },
                inkShadowStyle,
              ]}
              numberOfLines={1}
            >
              {media.artist}
            </Text>
          ) : null}
        </View>
      </Pressable>

      <View style={styles.controls}>
        <Pressable
          onPress={onPrevious}
          hitSlop={8}
          style={({ pressed }) => [
            styles.ctrlBtn,
            pressed && styles.ctrlBtnPressed,
          ]}
        >
          <Text style={[styles.ctrlIcon, { color: inkColor }]}>‹‹</Text>
        </Pressable>

        <Pressable
          onPress={onPlayPause}
          hitSlop={8}
          style={({ pressed }) => [
            styles.playBtn,
            { borderColor: subtleInkColor },
            pressed && styles.ctrlBtnPressed,
          ]}
        >
          <Text style={[styles.playIcon, { color: inkColor }]}>
            {media.isPlaying ? '❚❚' : '▶'}
          </Text>
        </Pressable>

        <Pressable
          onPress={onNext}
          hitSlop={8}
          style={({ pressed }) => [
            styles.ctrlBtn,
            pressed && styles.ctrlBtnPressed,
          ]}
        >
          <Text style={[styles.ctrlIcon, { color: inkColor }]}>››</Text>
        </Pressable>
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  card: {
    marginTop: 18,
    marginLeft: 48,
    marginRight: 52,
    paddingVertical: 6,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  trackArea: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  artwork: {
    width: 32,
    height: 32,
    borderRadius: 6,
    backgroundColor: 'rgba(245, 245, 245, 0.08)',
  },
  artworkFallback: {
    width: 32,
    height: 32,
    borderRadius: 6,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  artworkGlyph: {
    fontSize: 15,
    fontWeight: '400',
  },
  meta: {
    flex: 1,
  },
  title: {
    fontSize: 14,
  },
  artist: {
    fontSize: 12,
    marginTop: 1,
  },
  controls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  ctrlBtn: {
    width: 28,
    height: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
  playBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ctrlBtnPressed: {
    opacity: 0.55,
  },
  ctrlIcon: {
    fontSize: 14,
    fontWeight: '500',
  },
  playIcon: {
    fontSize: 10.5,
    fontWeight: '600',
  },
});
