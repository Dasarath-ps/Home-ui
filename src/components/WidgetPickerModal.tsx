import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Image,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import type { WidgetProviderInfo } from '../../modules/launcher-core';

interface WidgetPickerModalProps {
  visible: boolean;
  providers: WidgetProviderInfo[];
  isLoading: boolean;
  onClose: () => void;
  onPickProvider: (provider: WidgetProviderInfo) => Promise<void>;
}

export function WidgetPickerModal({
  visible,
  providers,
  isLoading,
  onClose,
  onPickProvider,
}: WidgetPickerModalProps) {
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    if (!visible) return [];
    const q = query.trim().toLowerCase();
    if (!q) return providers;
    return providers.filter(
      (p) =>
        p.label.toLowerCase().includes(q) ||
        p.appLabel.toLowerCase().includes(q)
    );
  }, [providers, query, visible]);

  if (!visible) return null;

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable style={styles.sheet} onPress={(e) => e.stopPropagation()}>
          <View style={styles.header}>
            <Text style={styles.title}>Add Android Widget</Text>
            <Pressable onPress={onClose} hitSlop={12}>
              <Text style={styles.closeText}>Cancel</Text>
            </Pressable>
          </View>

          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Filter widgets…"
            placeholderTextColor="rgba(245, 245, 245, 0.38)"
            style={styles.searchInput}
            autoCorrect={false}
          />

          {isLoading ? (
            <ActivityIndicator color="#F5F5F5" style={styles.loader} />
          ) : (
            <FlatList
              data={filtered}
              keyExtractor={(item) =>
                `${item.providerPackage}/${item.providerClass}`
              }
              keyboardShouldPersistTaps="handled"
              style={styles.list}
              renderItem={({ item }) => (
                <Pressable
                  onPress={() => {
                    void onPickProvider(item);
                  }}
                  style={({ pressed }) => [
                    styles.row,
                    pressed && styles.rowPressed,
                  ]}
                >
                  {item.previewUri ? (
                    <Image
                      source={{ uri: item.previewUri }}
                      style={styles.preview}
                      fadeDuration={0}
                      resizeMode="contain"
                    />
                  ) : (
                    <View style={styles.previewFallback} />
                  )}
                  <View style={styles.meta}>
                    <Text style={styles.label} numberOfLines={1}>
                      {item.label}
                    </Text>
                    <Text style={styles.sublabel} numberOfLines={1}>
                      {item.appLabel}
                    </Text>
                  </View>
                </Pressable>
              )}
              ListEmptyComponent={
                <Text style={styles.emptyText}>No widgets found.</Text>
              }
            />
          )}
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
    maxHeight: '78%',
    borderRadius: 20,
    backgroundColor: '#1C1C1C',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(245, 245, 245, 0.16)',
    padding: 18,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  title: {
    color: '#F5F5F5',
    fontSize: 17,
    fontWeight: '600',
  },
  closeText: {
    color: 'rgba(245, 245, 245, 0.68)',
    fontSize: 14,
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
  loader: {
    marginVertical: 24,
  },
  list: {
    maxHeight: 420,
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
  preview: {
    width: 34,
    height: 34,
    borderRadius: 8,
  },
  previewFallback: {
    width: 34,
    height: 34,
    borderRadius: 8,
    backgroundColor: 'rgba(245, 245, 245, 0.1)',
  },
  meta: {
    flex: 1,
  },
  label: {
    color: '#F5F5F5',
    fontSize: 14.5,
    fontWeight: '500',
  },
  sublabel: {
    color: 'rgba(245, 245, 245, 0.52)',
    fontSize: 12,
    marginTop: 2,
  },
  emptyText: {
    color: 'rgba(245, 245, 245, 0.5)',
    fontSize: 13,
    textAlign: 'center',
    paddingVertical: 20,
  },
});
