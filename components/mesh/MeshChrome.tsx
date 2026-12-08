import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import React, { useEffect, useRef, useState } from 'react';
import { Animated, Pressable, StyleSheet, Text, View } from 'react-native';

import { DEMO_SAMPLES } from '@/lib/mock-data';
import type { DemoSample } from '@/types/api';

import { ACCENT, CANVAS, INK, LINE, MONO, MUTED, SLATE, SOS, SURFACE } from './theme';

export function ErrorBanner({
  message,
  disabled,
  onRetry,
}: {
  message: string;
  disabled: boolean;
  onRetry: () => void;
}) {
  return (
    <View style={styles.errorBanner} accessibilityRole="alert">
      <View style={styles.errorTextWrap}>
        <Text style={styles.errorTitle}>Action needed</Text>
        <Text style={styles.errorBody}>{message}</Text>
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Retry"
        disabled={disabled}
        onPress={onRetry}
        style={({ pressed }) => [
          styles.retryButton,
          disabled ? styles.disabled : null,
          pressed ? styles.pressed : null,
        ]}
      >
        <Text style={styles.retryText}>Retry</Text>
      </Pressable>
    </View>
  );
}

export function DemoChips({
  disabled,
  onSelect,
}: {
  disabled: boolean;
  onSelect: (sample: DemoSample) => void;
}) {
  return (
    <View style={styles.card}>
      <Text style={styles.cardLabel}>Offline Demo Samples</Text>
      <Text style={styles.body}>
        Tap a cached flood sample to drive the mesh without a network.
      </Text>
      <View style={styles.chipList}>
        {DEMO_SAMPLES.map((sample) => (
          <Pressable
            key={sample.id}
            accessibilityRole="button"
            accessibilityLabel={`Load ${sample.label} demo`}
            disabled={disabled}
            onPress={() => onSelect(sample)}
            style={({ pressed }) => [
              styles.chip,
              disabled ? styles.disabled : null,
              pressed ? styles.pressed : null,
            ]}
          >
            <Text style={styles.chipCategory}>{sample.category}</Text>
            <Text style={styles.chipLabel}>{sample.label}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

export function SkeletonBlock({
  steps,
  activeIndex,
}: {
  steps: readonly string[];
  activeIndex: number;
}) {
  const pulse = useRef(new Animated.Value(0.45)).current;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, {
          toValue: 1,
          duration: 520,
          useNativeDriver: true,
        }),
        Animated.timing(pulse, {
          toValue: 0.45,
          duration: 520,
          useNativeDriver: true,
        }),
      ])
    );
    loop.start();
    return () => {
      loop.stop();
    };
  }, [pulse]);

  return (
    <View style={styles.card}>
      <Text style={styles.cardLabel}>Mesh Working</Text>
      <View style={styles.stepRow}>
        {steps.map((step, index) => {
          const active = index === activeIndex % steps.length;
          return (
            <View
              key={step}
              style={[styles.stepPill, active ? styles.stepPillActive : null]}
            >
              <Text style={[styles.stepText, active ? styles.stepTextActive : null]}>
                {step}
              </Text>
            </View>
          );
        })}
      </View>
      <Animated.View style={[styles.skelLg, { opacity: pulse }]} />
      <Animated.View style={[styles.skelMd, { opacity: pulse }]} />
      <Animated.View style={[styles.skelSm, { opacity: pulse }]} />
    </View>
  );
}

export function TelemetryBar({
  latencyMs,
  confidence,
  source,
  action,
}: {
  latencyMs: number;
  confidence: number;
  source: string;
  action: string;
}) {
  return (
    <View style={styles.telemetry}>
      <Text style={styles.telemetryText}>
        {action} {latencyMs}ms | CONF {Math.round(confidence * 100)}% | {source}
      </Text>
    </View>
  );
}

export function useCopyBanner(): {
  visible: boolean;
  copy: (text: string) => Promise<void>;
  banner: React.ReactNode;
} {
  const [visible, setVisible] = useState(false);

  const copy = async (text: string) => {
    try {
      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    } catch {
      // ignore missing haptics
    }
    await Clipboard.setStringAsync(text);
    setVisible(true);
    setTimeout(() => {
      setVisible(false);
    }, 2200);
  };

  const banner = visible ? (
    <View style={styles.copied}>
      <Text style={styles.copiedText}>Copied to clipboard.</Text>
    </View>
  ) : null;

  return { visible, copy, banner };
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: SURFACE,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: LINE,
    padding: 14,
    gap: 10,
  },
  cardLabel: {
    fontSize: 16,
    fontWeight: '700',
    color: INK,
  },
  body: {
    fontSize: 15,
    lineHeight: 21,
    color: SLATE,
  },
  chipList: {
    gap: 8,
  },
  chip: {
    minHeight: 48,
    minWidth: 48,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    backgroundColor: CANVAS,
    paddingHorizontal: 14,
    paddingVertical: 8,
    justifyContent: 'center',
  },
  chipCategory: {
    fontSize: 12,
    fontWeight: '700',
    color: ACCENT,
  },
  chipLabel: {
    fontSize: 15,
    fontWeight: '700',
    color: INK,
  },
  stepRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  stepPill: {
    borderRadius: 999,
    borderWidth: 1,
    borderColor: LINE,
    backgroundColor: CANVAS,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  stepPillActive: {
    borderColor: ACCENT,
    backgroundColor: '#EFF6FF',
  },
  stepText: {
    fontSize: 13,
    fontWeight: '700',
    color: MUTED,
  },
  stepTextActive: {
    color: ACCENT,
  },
  skelLg: {
    height: 18,
    width: '92%',
    borderRadius: 8,
    backgroundColor: LINE,
  },
  skelMd: {
    height: 14,
    width: '74%',
    borderRadius: 8,
    backgroundColor: LINE,
  },
  skelSm: {
    height: 14,
    width: '52%',
    borderRadius: 8,
    backgroundColor: LINE,
  },
  telemetry: {
    borderRadius: 10,
    backgroundColor: CANVAS,
    borderWidth: 1,
    borderColor: LINE,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  telemetryText: {
    fontFamily: MONO,
    fontSize: 12,
    color: SLATE,
  },
  errorBanner: {
    backgroundColor: '#FEF2F2',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#FECACA',
    padding: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  errorTextWrap: {
    flex: 1,
    gap: 2,
  },
  errorTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: '#991B1B',
  },
  errorBody: {
    fontSize: 15,
    lineHeight: 20,
    color: '#B91C1C',
  },
  retryButton: {
    minHeight: 48,
    minWidth: 72,
    borderRadius: 10,
    backgroundColor: SOS,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  retryText: {
    fontSize: 15,
    fontWeight: '700',
    color: SURFACE,
  },
  copied: {
    borderRadius: 10,
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#A7F3D0',
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  copiedText: {
    fontSize: 15,
    fontWeight: '600',
    color: '#065F46',
  },
  disabled: {
    opacity: 0.5,
  },
  pressed: {
    opacity: 0.85,
  },
});
