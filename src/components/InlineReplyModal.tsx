import React, { useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import type { GroupedNotification } from '../../modules/launcher-core';

interface InlineReplyModalProps {
  notification: GroupedNotification | null;
  appLabel?: string;
  onClose: () => void;
  onSendReply: (key: string, replyText: string) => Promise<boolean>;
}

export function InlineReplyModal({
  notification,
  appLabel,
  onClose,
  onSendReply,
}: InlineReplyModalProps) {
  const [replyText, setReplyText] = useState('');
  const [isSending, setIsSending] = useState(false);

  if (!notification) return null;

  const handleSend = async () => {
    const trimmed = replyText.trim();
    if (!trimmed || isSending) return;
    setIsSending(true);
    try {
      await onSendReply(notification.latestKey, trimmed);
      setReplyText('');
      onClose();
    } finally {
      setIsSending(false);
    }
  };

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <KeyboardAvoidingView
        style={styles.flexOne}
        behavior={Platform.OS === 'android' ? 'padding' : undefined}
      >
        <Pressable style={styles.backdrop} onPress={onClose}>
          <Pressable style={styles.card} onPress={(e) => e.stopPropagation()}>
            <View style={styles.header}>
              <Text style={styles.appTag} numberOfLines={1}>
                {appLabel || notification.packageName}
              </Text>
              <Pressable onPress={onClose} hitSlop={10}>
                <Text style={styles.cancelText}>Cancel</Text>
              </Pressable>
            </View>

            <Text style={styles.sender} numberOfLines={1}>
              {notification.title}
            </Text>
            {notification.text ? (
              <Text style={styles.preview} numberOfLines={3}>
                {notification.text}
              </Text>
            ) : null}

            <View style={styles.inputRow}>
              <TextInput
                value={replyText}
                onChangeText={setReplyText}
                placeholder={`${notification.replyLabel || 'Reply'}…`}
                placeholderTextColor="rgba(245, 245, 245, 0.4)"
                style={styles.input}
                autoFocus
                returnKeyType="send"
                onSubmitEditing={() => {
                  void handleSend();
                }}
              />
              <Pressable
                onPress={() => {
                  void handleSend();
                }}
                disabled={!replyText.trim() || isSending}
                style={({ pressed }) => [
                  styles.sendBtn,
                  (!replyText.trim() || isSending) && styles.sendBtnDisabled,
                  pressed && styles.sendBtnPressed,
                ]}
              >
                <Text style={styles.sendText}>
                  {isSending ? '…' : 'Send'}
                </Text>
              </Pressable>
            </View>
          </Pressable>
        </Pressable>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  flexOne: {
    flex: 1,
  },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.65)',
    justifyContent: 'flex-end',
    padding: 16,
    paddingBottom: 24,
  },
  card: {
    borderRadius: 18,
    backgroundColor: '#121212',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(245, 245, 245, 0.16)',
    padding: 16,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  appTag: {
    color: 'rgba(245, 245, 245, 0.6)',
    fontSize: 12,
    fontWeight: '500',
    flex: 1,
    marginRight: 12,
  },
  cancelText: {
    color: 'rgba(245, 245, 245, 0.6)',
    fontSize: 13,
    fontWeight: '500',
  },
  sender: {
    color: '#F5F5F5',
    fontSize: 15.5,
    fontWeight: '600',
  },
  preview: {
    color: 'rgba(245, 245, 245, 0.7)',
    fontSize: 13.5,
    lineHeight: 19,
    marginTop: 4,
    marginBottom: 14,
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  input: {
    flex: 1,
    color: '#F5F5F5',
    fontSize: 15,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: 'rgba(245, 245, 245, 0.06)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(245, 245, 245, 0.16)',
  },
  sendBtn: {
    paddingHorizontal: 16,
    paddingVertical: 11,
    borderRadius: 12,
    backgroundColor: '#F5F5F5',
  },
  sendBtnDisabled: {
    opacity: 0.4,
  },
  sendBtnPressed: {
    opacity: 0.8,
  },
  sendText: {
    color: '#0A0A0A',
    fontSize: 14,
    fontWeight: '600',
  },
});
