import React, { useEffect, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import type { InstalledApp } from '../../modules/launcher-core';
import { useTheme } from '../context/ThemeContext';

interface MindfulPauseModalProps {
  app: InstalledApp | null;
  onCancel: () => void;
  onContinue: (app: InstalledApp) => void;
}

const PAUSE_SECONDS = 5;

export function MindfulPauseModal({
  app,
  onCancel,
  onContinue,
}: MindfulPauseModalProps) {
  const { fonts } = useTheme();
  const [secondsLeft, setSecondsLeft] = useState(PAUSE_SECONDS);

  useEffect(() => {
    if (!app) return;
    const timer = setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          clearInterval(timer);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [app]);

  if (!app) return null;

  const canContinue = secondsLeft === 0;

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onCancel}>
      <View style={styles.overlay}>
        <View style={styles.center}>
          <Text style={[styles.kicker, { fontFamily: fonts.medium }]}>
            MINDFUL PAUSE
          </Text>
          <Text style={[styles.heading, { fontFamily: fonts.regular }]}>
            Take a breath — still want to open {app.label}?
          </Text>

          <Text style={[styles.timer, { fontFamily: fonts.display }]}>
            {canContinue ? 'Ready' : `${secondsLeft}s`}
          </Text>

          <View style={styles.actions}>
            <Pressable
              onPress={onCancel}
              style={({ pressed }) => [
                styles.backBtn,
                pressed && styles.pressed,
              ]}
            >
              <Text style={[styles.backText, { fontFamily: fonts.medium }]}>
                Go Back
              </Text>
            </Pressable>

            <Pressable
              disabled={!canContinue}
              onPress={() => onContinue(app)}
              style={({ pressed }) => [
                styles.continueBtn,
                !canContinue && styles.continueDisabled,
                pressed && canContinue && styles.pressed,
              ]}
            >
              <Text
                style={[styles.continueText, { fontFamily: fonts.medium }]}
              >
                {canContinue ? `Continue` : `Wait ${secondsLeft}s`}
              </Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(10, 10, 10, 0.96)',
    justifyContent: 'center',
    paddingHorizontal: 32,
  },
  center: {
    alignItems: 'center',
  },
  kicker: {
    color: 'rgba(245, 245, 245, 0.45)',
    fontSize: 11.5,
    letterSpacing: 2.4,
    marginBottom: 14,
  },
  heading: {
    color: '#F5F5F5',
    fontSize: 22,
    lineHeight: 30,
    textAlign: 'center',
  },
  timer: {
    color: 'rgba(245, 245, 245, 0.72)',
    fontSize: 44,
    marginTop: 28,
    marginBottom: 34,
    fontVariant: ['tabular-nums'],
  },
  actions: {
    width: '100%',
    gap: 12,
  },
  backBtn: {
    width: '100%',
    paddingVertical: 14,
    borderRadius: 999,
    backgroundColor: '#F5F5F5',
    alignItems: 'center',
  },
  backText: {
    color: '#0B0B0B',
    fontSize: 15,
    fontWeight: '600',
  },
  continueBtn: {
    width: '100%',
    paddingVertical: 14,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(245, 245, 245, 0.28)',
    alignItems: 'center',
  },
  continueDisabled: {
    opacity: 0.35,
  },
  continueText: {
    color: '#F5F5F5',
    fontSize: 14.5,
    fontWeight: '500',
  },
  pressed: {
    opacity: 0.7,
  },
});
