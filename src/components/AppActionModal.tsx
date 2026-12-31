import React from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import type { InstalledApp } from '../../modules/launcher-core';
import { type IconMode, MonochromeAppIcon } from './MonochromeAppIcon';

interface AppActionModalProps {
  app: InstalledApp | null;
  iconMode: IconMode;
  isFavorite: boolean;
  canMoveUp: boolean;
  canMoveDown: boolean;
  onClose: () => void;
  onToggleFavorite: (app: InstalledApp) => void;
  onMoveFavorite: (id: string, direction: -1 | 1) => void;
  onOpenAppInfo: (app: InstalledApp) => void;
}

export function AppActionModal({
  app,
  iconMode,
  isFavorite,
  canMoveUp,
  canMoveDown,
  onClose,
  onToggleFavorite,
  onMoveFavorite,
  onOpenAppInfo,
}: AppActionModalProps) {
  if (!app) return null;

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable style={styles.sheet} onPress={(e) => e.stopPropagation()}>
          <View style={styles.header}>
            <View style={styles.iconWrap}>
              <MonochromeAppIcon
                packageName={app.packageName}
                label={app.label}
                iconUri={app.iconUri}
                monochromeIconUri={app.monochromeIconUri}
                packIconUri={app.packIconUri}
                iconMode={iconMode}
              />
            </View>
            <View style={styles.headerText}>
              <Text style={styles.title} numberOfLines={1}>
                {app.label}
              </Text>
              <Text style={styles.subtitle} numberOfLines={1}>
                {app.packageName}
                {app.profileType !== 'personal' ? ` · ${app.profileType}` : ''}
              </Text>
            </View>
          </View>

          <View style={styles.divider} />

          <ActionButton
            label={isFavorite ? 'Remove from Favorites' : 'Pin to Favorites'}
            onPress={() => {
              onToggleFavorite(app);
              onClose();
            }}
          />

          {isFavorite && canMoveUp && (
            <ActionButton
              label="Move Up in Favorites"
              onPress={() => {
                onMoveFavorite(app.id, -1);
                onClose();
              }}
            />
          )}

          {isFavorite && canMoveDown && (
            <ActionButton
              label="Move Down in Favorites"
              onPress={() => {
                onMoveFavorite(app.id, 1);
                onClose();
              }}
            />
          )}

          <ActionButton
            label="App Info"
            onPress={() => {
              onOpenAppInfo(app);
              onClose();
            }}
          />
        </Pressable>
      </Pressable>
    </Modal>
  );
}

function ActionButton({
  label,
  onPress,
}: {
  label: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.actionBtn, pressed && styles.actionBtnPressed]}
    >
      <Text style={styles.actionText}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.65)',
    justifyContent: 'flex-end',
    padding: 16,
    paddingBottom: 32,
  },
  sheet: {
    borderRadius: 20,
    backgroundColor: '#161616',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(245, 245, 245, 0.16)',
    paddingVertical: 14,
    paddingHorizontal: 16,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
    paddingHorizontal: 8,
    gap: 16,
  },
  iconWrap: {
    width: 24,
    height: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerText: {
    flex: 1,
  },
  title: {
    color: '#F5F5F5',
    fontSize: 16.5,
    fontWeight: '600',
  },
  subtitle: {
    color: 'rgba(245, 245, 245, 0.5)',
    fontSize: 12,
    marginTop: 2,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: 'rgba(245, 245, 245, 0.14)',
    marginVertical: 8,
  },
  actionBtn: {
    paddingVertical: 13,
    paddingHorizontal: 10,
    borderRadius: 10,
  },
  actionBtnPressed: {
    backgroundColor: 'rgba(245, 245, 245, 0.08)',
  },
  actionText: {
    color: '#F5F5F5',
    fontSize: 15,
    fontWeight: '500',
  },
});
