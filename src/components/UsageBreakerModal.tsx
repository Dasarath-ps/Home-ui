import React, { useMemo, useState } from 'react';
import {
  FlatList,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import type { InstalledApp } from '../../modules/launcher-core';
import { type IconMode, MonochromeAppIcon } from './MonochromeAppIcon';

interface UsageBreakerModalProps {
  visible: boolean;
  apps: InstalledApp[];
  mindfulIdSet: Set<string>;
  iconMode: IconMode;
  onClose: () => void;
  onToggleMindfulApp: (appId: string) => void;
}

export function UsageBreakerModal({
  visible,
  apps,
  mindfulIdSet,
  iconMode,
  onClose,
  onToggleMindfulApp,
}: UsageBreakerModalProps) {
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    if (!visible) return [];
    const q = query.trim().toLowerCase();
    if (!q) return apps;
    return apps.filter(
      (a) =>
        a.label.toLowerCase().includes(q) ||
        a.packageName.toLowerCase().includes(q)
    );
  }, [apps, query, visible]);

  if (!visible) return null;

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable style={styles.sheet} onPress={(e) => e.stopPropagation()}>
          <View style={styles.header}>
            <Text style={styles.title}>Usage Breaker</Text>
            <Pressable onPress={onClose} hitSlop={12}>
              <Text style={styles.doneText}>Done</Text>
            </Pressable>
          </View>

          <Text style={styles.subtitle}>
            Flag distracting apps to require a calm 5-second pause before
            opening.
          </Text>

          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Filter apps…"
            placeholderTextColor="rgba(245, 245, 245, 0.38)"
            style={styles.searchInput}
            autoCorrect={false}
          />

          <FlatList
            data={filtered}
            keyExtractor={(item) => item.id}
            keyboardShouldPersistTaps="handled"
            style={styles.list}
            renderItem={({ item }) => {
              const flagged = mindfulIdSet.has(item.id);
              return (
                <Pressable
                  onPress={() => onToggleMindfulApp(item.id)}
                  style={({ pressed }) => [
                    styles.row,
                    pressed && styles.rowPressed,
                  ]}
                >
                  <MonochromeAppIcon
                    packageName={item.packageName}
                    label={item.label}
                    iconUri={item.iconUri}
                    monochromeIconUri={item.monochromeIconUri}
                    packIconUri={item.packIconUri}
                    iconMode={iconMode}
                  />
                  <Text style={styles.label} numberOfLines={1}>
                    {item.label}
                  </Text>
                  <Text style={[styles.badge, flagged && styles.badgeActive]}>
                    {flagged ? '5s Pause' : 'Off'}
                  </Text>
                </Pressable>
              );
            }}
          />
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.65)',
    justifyContent: 'flex-end',
    padding: 16,
    paddingBottom: 24,
  },
  sheet: {
    maxHeight: '80%',
    borderRadius: 20,
    backgroundColor: '#161616',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(245, 245, 245, 0.16)',
    padding: 18,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  title: {
    color: '#F5F5F5',
    fontSize: 17,
    fontWeight: '600',
  },
  doneText: {
    color: '#F5F5F5',
    fontSize: 14,
    fontWeight: '500',
  },
  subtitle: {
    color: 'rgba(245, 245, 245, 0.56)',
    fontSize: 12.5,
    lineHeight: 17,
    marginBottom: 12,
  },
  searchInput: {
    color: '#F5F5F5',
    fontSize: 14,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: 'rgba(245, 245, 245, 0.06)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(245, 245, 245, 0.14)',
    marginBottom: 10,
  },
  list: {
    maxHeight: 400,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingVertical: 10,
    paddingHorizontal: 8,
    borderRadius: 12,
  },
  rowPressed: {
    backgroundColor: 'rgba(245, 245, 245, 0.08)',
  },
  label: {
    flex: 1,
    color: '#F5F5F5',
    fontSize: 14.5,
    fontWeight: '500',
  },
  badge: {
    color: 'rgba(245, 245, 245, 0.45)',
    fontSize: 12,
    fontWeight: '500',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(245, 245, 245, 0.16)',
  },
  badgeActive: {
    color: '#0B0B0B',
    backgroundColor: '#F5F5F5',
    borderColor: '#F5F5F5',
  },
});
