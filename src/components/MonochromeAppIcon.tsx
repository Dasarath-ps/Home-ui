import { Feather, MaterialCommunityIcons } from '@expo/vector-icons';
import React from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { useTheme } from '../context/ThemeContext';

export type IconMode = 'monochrome' | 'color' | 'dots';

interface MonochromeAppIconProps {
  packageName: string;
  label: string;
  iconUri: string | null;
  monochromeIconUri: string | null;
  packIconUri: string | null;
  iconMode: IconMode;
}

const ICON_SIZE = 28;

type VectorSpec =
  | { lib: 'mci'; name: keyof typeof MaterialCommunityIcons.glyphMap }
  | { lib: 'feather'; name: keyof typeof Feather.glyphMap };

interface VectorRule {
  pkgs?: string[];
  labels?: string[];
  spec: VectorSpec;
}

const TIER1_RULES: VectorRule[] = [
  { pkgs: ['whatsapp'], labels: ['whatsapp'], spec: { lib: 'mci', name: 'whatsapp' } },
  { pkgs: ['instagram'], labels: ['instagram'], spec: { lib: 'mci', name: 'instagram' } },
  { pkgs: ['youtube.music', 'ytm'], labels: ['yt music', 'youtube music'], spec: { lib: 'mci', name: 'music-note-outline' } },
  { pkgs: ['youtube'], labels: ['youtube'], spec: { lib: 'mci', name: 'youtube' } },
  { pkgs: ['chrome'], labels: ['chrome'], spec: { lib: 'mci', name: 'google-chrome' } },
  { pkgs: ['brave'], labels: ['brave'], spec: { lib: 'mci', name: 'shield-outline' } },
  { pkgs: ['firefox', 'mozilla'], labels: ['firefox'], spec: { lib: 'mci', name: 'firefox' } },
  { pkgs: ['emmx', 'edge'], labels: ['edge'], spec: { lib: 'mci', name: 'microsoft-edge' } },
  { pkgs: ['duckduckgo'], labels: ['duckduckgo'], spec: { lib: 'mci', name: 'duck' } },
  { pkgs: ['opera', 'browser'], labels: ['browser'], spec: { lib: 'mci', name: 'compass-outline' } },
  { pkgs: ['dialer', 'telecom', 'incallui'], labels: ['phone', 'dialer'], spec: { lib: 'mci', name: 'phone-outline' } },
  { pkgs: ['contacts'], labels: ['contacts'], spec: { lib: 'mci', name: 'contacts-outline' } },
  { pkgs: ['messaging', 'mms', 'sms'], labels: ['messages', 'sms'], spec: { lib: 'mci', name: 'message-outline' } },
  { pkgs: ['camera'], labels: ['camera'], spec: { lib: 'mci', name: 'camera-outline' } },
  { pkgs: ['photos', 'gallery', 'album'], labels: ['photos', 'gallery'], spec: { lib: 'mci', name: 'image-outline' } },
  { pkgs: ['settings'], labels: ['settings'], spec: { lib: 'mci', name: 'cog-outline' } },
  { pkgs: ['deskclock', 'clock', 'alarm'], labels: ['clock'], spec: { lib: 'mci', name: 'clock-outline' } },
  { pkgs: ['calendar'], labels: ['calendar'], spec: { lib: 'mci', name: 'calendar-blank-outline' } },
  { pkgs: ['calculator'], labels: ['calculator'], spec: { lib: 'mci', name: 'calculator-variant-outline' } },
  { pkgs: ['maps', 'waze'], labels: ['maps'], spec: { lib: 'mci', name: 'map-marker-outline' } },
  { pkgs: ['.gm', 'gmail'], labels: ['gmail'], spec: { lib: 'mci', name: 'gmail' } },
  { pkgs: ['mail', 'outlook', 'protonmail', 'k9'], labels: ['mail', 'email'], spec: { lib: 'mci', name: 'email-outline' } },
  { pkgs: ['spotify'], labels: ['spotify'], spec: { lib: 'mci', name: 'spotify' } },
  { pkgs: ['music', 'audiomack', 'soundcloud', 'vlc'], labels: ['music'], spec: { lib: 'mci', name: 'music-note-outline' } },
  { pkgs: ['telegram'], labels: ['telegram'], spec: { lib: 'mci', name: 'send-outline' } },
  { pkgs: ['discord'], labels: ['discord'], spec: { lib: 'mci', name: 'headset' } },
  { pkgs: ['slack'], labels: ['slack'], spec: { lib: 'mci', name: 'slack' } },
  { pkgs: ['reddit'], labels: ['reddit'], spec: { lib: 'mci', name: 'reddit' } },
  { pkgs: ['github'], labels: ['github'], spec: { lib: 'mci', name: 'github' } },
  { pkgs: ['vending', 'finsky'], labels: ['play store'], spec: { lib: 'mci', name: 'google-play' } },
  { pkgs: ['documentsui', 'files', 'filemanager'], labels: ['files'], spec: { lib: 'mci', name: 'folder-outline' } },
  { pkgs: ['docs', 'drive'], labels: ['drive', 'docs'], spec: { lib: 'mci', name: 'google-drive' } },
  { pkgs: ['keep', 'notes', 'notion', 'obsidian'], labels: ['notes', 'keep'], spec: { lib: 'mci', name: 'note-text-outline' } },
  { pkgs: ['navi', 'paisa', 'gpay', 'wallet', 'paytm', 'phonepe'], labels: ['navi', 'wallet', 'gpay'], spec: { lib: 'mci', name: 'currency-usd' } },
  { pkgs: ['netflix', 'primevideo', 'hotstar'], labels: ['netflix'], spec: { lib: 'mci', name: 'netflix' } },
  { pkgs: ['amazon', 'flipkart', 'myntra', 'zomato', 'swiggy'], labels: ['amazon', 'shop'], spec: { lib: 'mci', name: 'shopping-outline' } },
  { pkgs: ['uber', 'ola', 'rapido'], labels: ['uber'], spec: { lib: 'mci', name: 'car-outline' } },
  { pkgs: ['linkedin'], labels: ['linkedin'], spec: { lib: 'mci', name: 'linkedin' } },
  { pkgs: ['twitch'], labels: ['twitch'], spec: { lib: 'mci', name: 'twitch' } },
  { pkgs: ['snapchat'], labels: ['snapchat'], spec: { lib: 'mci', name: 'snapchat' } },
  { pkgs: ['termux', 'terminal'], labels: ['termux', 'terminal'], spec: { lib: 'mci', name: 'console' } },
  { pkgs: ['translate'], labels: ['translate'], spec: { lib: 'mci', name: 'google-translate' } },
  { pkgs: ['weather'], labels: ['weather'], spec: { lib: 'mci', name: 'weather-partly-cloudy' } },
  { pkgs: ['meet', 'zoom', 'video'], labels: ['meet', 'zoom'], spec: { lib: 'mci', name: 'video-outline' } },
  { pkgs: ['kindle', 'reader'], labels: ['kindle'], spec: { lib: 'mci', name: 'book-open-outline' } },
  { pkgs: ['authenticator', 'bitwarden', '1password', 'keepass'], labels: ['authenticator'], spec: { lib: 'mci', name: 'lock-outline' } },
  { pkgs: ['fitness', 'health'], labels: ['fit', 'health'], spec: { lib: 'mci', name: 'heart-outline' } },
  { pkgs: ['twitter', 'x.android'], labels: ['x', 'twitter'], spec: { lib: 'mci', name: 'chat-outline' } },
];

function findTier1Spec(packageName: string, label: string): VectorSpec | null {
  const pkg = packageName.toLowerCase();
  const lbl = label.trim().toLowerCase();

  for (const rule of TIER1_RULES) {
    if (rule.pkgs?.some((token) => pkg.includes(token))) {
      return rule.spec;
    }
    if (rule.labels?.some((token) => lbl === token)) {
      return rule.spec;
    }
  }
  return null;
}

export const MonochromeAppIcon = React.memo(function MonochromeAppIcon({
  packageName,
  label,
  iconUri,
  monochromeIconUri,
  packIconUri,
  iconMode,
}: MonochromeAppIconProps) {
  const { inkColor, dotColor } = useTheme();

  // Minimal Dots Mode: skip icon bitmaps completely and draw a clean 8x8px circle
  if (iconMode === 'dots') {
    return (
      <View style={styles.vectorWrap}>
        <View style={[styles.minimalDotMode, { backgroundColor: dotColor }]} />
      </View>
    );
  }

  // Tier 3: Active third-party icon pack takes priority when resolved
  if (packIconUri) {
    return (
      <Image
        source={{ uri: packIconUri }}
        style={styles.rasterIcon}
        fadeDuration={0}
        resizeMode="contain"
      />
    );
  }

  // Tier 1: Expanded built-in monochrome outline icons
  if (iconMode === 'monochrome') {
    const vectorSpec = findTier1Spec(packageName, label);
    if (vectorSpec) {
      return (
        <View style={styles.vectorWrap}>
          {vectorSpec.lib === 'mci' ? (
            <MaterialCommunityIcons
              name={vectorSpec.name}
              size={ICON_SIZE}
              color={inkColor}
            />
          ) : (
            <Feather name={vectorSpec.name} size={26} color={inkColor} />
          )}
        </View>
      );
    }
  }

  // Tier 2: Real Android cached PNG (desaturated monochrome or original color)
  const resolvedUri =
    iconMode === 'monochrome' ? monochromeIconUri ?? iconUri : iconUri;

  if (resolvedUri) {
    return (
      <Image
        source={{ uri: resolvedUri }}
        style={[
          styles.rasterIcon,
          iconMode === 'monochrome' && styles.monochromeRaster,
        ]}
        fadeDuration={0}
        resizeMode="contain"
      />
    );
  }

  // Minimal fallback dot only if an app genuinely has no icon drawable at all
  return (
    <View style={styles.vectorWrap}>
      <View style={[styles.fallbackDot, { backgroundColor: inkColor }]} />
    </View>
  );
});

const styles = StyleSheet.create({
  vectorWrap: {
    width: ICON_SIZE,
    height: ICON_SIZE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rasterIcon: {
    width: ICON_SIZE,
    height: ICON_SIZE,
    borderRadius: 6,
  },
  monochromeRaster: {
    opacity: 0.92,
  },
  minimalDotMode: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  fallbackDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
});
