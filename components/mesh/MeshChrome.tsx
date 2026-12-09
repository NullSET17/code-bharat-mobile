import * as Clipboard from 'expo-clipboard';
import React, { useEffect, useRef, useState } from 'react';
import { Animated, Pressable, StyleSheet, Text, View } from 'react-native';

import { SCREEN_DEMO_SAMPLES, type ScreenDemoChip } from '@/lib/mock-data';

import { triggerLightHaptic } from './haptics';
import { ACCENT, CANVAS, INK, LINE, MONO, MUTED, SLATE, SOS, SURFACE } from './theme';
import type { MeshTelemetry } from './types';

export function ErrorBanner({
  message,
  disabled,
  onRetry,
  onDismiss,
}: {
  message: string;
  disabled: boolean;
  onRetry: () => void;
  onDismiss: () => void;
}) {
  return (
    <View style={styles.errorBanner} accessibilityRole="alert">
      <View style={styles.errorTextWrap}>
        <Text style={styles.errorTitle}>Offline Mesh Notice</Text>
        <Text style={styles.errorBody}>{message}</Text>
      </View>
      <View style={styles.errorActions}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Retry action"
          disabled={disabled}
          hitSlop={4}
          onPress={() => {
            void triggerLightHaptic();
            onRetry();
          }}
          style={({ pressed }) => [
            styles.retryButton,
            disabled ? styles.disabled : null,
            pressed ? styles.pressed : null,
          ]}
        >
          <Text style={styles.retryText}>RETRY</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Dismiss notice"
          disabled={disabled}
          hitSlop={4}
          onPress={() => {
            void triggerLightHaptic();
            onDismiss();
          }}
          style={({ pressed }) => [
            styles.dismissButton,
            disabled ? styles.disabled : null,
            pressed ? styles.pressed : null,
          ]}
        >
          <Text style={styles.dismissText}>Dismiss</Text>
        </Pressable>
      </View>
    </View>
  );
}

export function DemoChips({
  samples = SCREEN_DEMO_SAMPLES.radar,
  disabled,
  onSelect,
}: {
  samples?: readonly ScreenDemoChip[];
  disabled: boolean;
  onSelect: (sample: ScreenDemoChip) => void;
}) {
  return (
    <View style={styles.card}>
      <Text style={styles.cardLabel}>Offline Demo Samples</Text>
      <Text style={styles.body}>
        Tap a cached flood scenario to drive the mesh with zero internet.
      </Text>
      <View style={styles.chipList}>
        {samples.map((sample) => (
          <Pressable
            key={sample.id}
            accessibilityRole="button"
            accessibilityLabel={`Load ${sample.label}`}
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

function useShimmerOpacity(): Animated.Value {
  const [pulse] = useState(() => new Animated.Value(0.45));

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

  return pulse;
}

function StepPills({
  steps,
  activeIndex,
}: {
  steps: readonly string[];
  activeIndex: number;
}) {
  return (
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
  );
}

export function RadarSkeleton({
  steps,
  activeIndex,
}: {
  steps: readonly string[];
  activeIndex: number;
}) {
  const pulse = useShimmerOpacity();
  return (
    <View style={styles.skelScreen}>
      <View style={styles.skelBody}>
        <Animated.View style={[styles.skelPillBar, { opacity: pulse }]} />
        <StepPills steps={steps} activeIndex={activeIndex} />
        <Animated.View style={[styles.skelMapLarge, { opacity: pulse }]}>
          <View style={styles.skelRing} />
          <View style={styles.skelPinRow}>
            <View style={styles.skelPinDot} />
            <View style={styles.skelPinDot} />
            <View style={styles.skelPinDot} />
          </View>
        </Animated.View>
      </View>
      <View style={styles.skelDock}>
        <Animated.View style={[styles.skelCta, { opacity: pulse }]} />
        <Animated.View style={[styles.skelToggle, { opacity: pulse }]} />
      </View>
    </View>
  );
}

export function MeshSkeleton({
  steps,
  activeIndex,
}: {
  steps: readonly string[];
  activeIndex: number;
}) {
  const pulse = useShimmerOpacity();
  return (
    <View style={styles.skelScreen}>
      <View style={styles.skelPad}>
        <View style={styles.card}>
          <Animated.View style={[styles.skelSm, { opacity: pulse }]} />
          <Animated.View style={[styles.skelLg, { opacity: pulse }]} />
          <Animated.View style={[styles.skelMd, { opacity: pulse }]} />
        </View>
        <StepPills steps={steps} activeIndex={activeIndex} />
        <Animated.View style={[styles.skelCta, { opacity: pulse }]} />
        <View style={styles.skelHopRow}>
          {[0, 1, 2, 3].map((slot) => (
            <Animated.View
              key={slot}
              style={[styles.skelHopNode, { opacity: pulse }]}
            />
          ))}
        </View>
        {[0, 1].map((slot) => (
          <View key={slot} style={styles.card}>
            <Animated.View style={[styles.skelMd, { opacity: pulse }]} />
            <Animated.View style={[styles.skelLg, { opacity: pulse }]} />
            <Animated.View style={[styles.skelSm, { opacity: pulse }]} />
          </View>
        ))}
      </View>
    </View>
  );
}

export function CommandSkeleton({
  steps,
  activeIndex,
}: {
  steps: readonly string[];
  activeIndex: number;
}) {
  const pulse = useShimmerOpacity();
  return (
    <View style={styles.skelScreen}>
      <View style={styles.skelKpiRow}>
        {[0, 1, 2].map((slot) => (
          <Animated.View key={slot} style={[styles.skelKpi, { opacity: pulse }]} />
        ))}
      </View>
      <View style={styles.skelPad}>
        <StepPills steps={steps} activeIndex={activeIndex} />
      </View>
      <View style={styles.skelSplit}>
        <Animated.View style={[styles.skelMapCommand, { opacity: pulse }]} />
        <View style={styles.skelFeed}>
          <View style={styles.card}>
            <Animated.View style={[styles.skelMd, { opacity: pulse }]} />
            <Animated.View style={[styles.skelLg, { opacity: pulse }]} />
            <Animated.View style={[styles.skelCta, { opacity: pulse }]} />
          </View>
        </View>
      </View>
    </View>
  );
}

export function TelemetryBar({ telemetry }: { telemetry: MeshTelemetry }) {
  const rttBadge =
    telemetry.uplinkMs != null
      ? `UPLINK: ${telemetry.uplinkMs}ms`
      : `BLE RTT: ${telemetry.latencyMs}ms`;
  const badges = [
    rttBadge,
    `HOP: ${telemetry.hopSummary}`,
    `SIGNAL CONF: ${Math.round(telemetry.confidence * 100)}%`,
    `TOWER DIST: ${telemetry.towerSummary}`,
  ];

  return (
    <View style={styles.telemetry}>
      {badges.map((badge) => (
        <View key={badge} style={styles.telemetryBadge}>
          <Text style={styles.telemetryText}>{badge}</Text>
        </View>
      ))}
    </View>
  );
}

export function useCopyBanner(): {
  visible: boolean;
  copy: (text: string) => Promise<void>;
  banner: React.ReactNode;
} {
  const [visible, setVisible] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
      }
    };
  }, []);

  const copy = async (text: string) => {
    await triggerLightHaptic();
    await Clipboard.setStringAsync(text);
    setVisible(true);
    if (timerRef.current) {
      clearTimeout(timerRef.current);
    }
    timerRef.current = setTimeout(() => {
      setVisible(false);
    }, 2200);
  };

  const banner = visible ? (
    <View style={styles.copied}>
      <Text style={styles.copiedText}>Copied!</Text>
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
    backgroundColor: SURFACE,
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
  skelScreen: {
    flex: 1,
    justifyContent: 'space-between',
  },
  skelBody: {
    flex: 1,
    paddingHorizontal: 12,
    paddingTop: 8,
    gap: 10,
  },
  skelPad: {
    paddingHorizontal: 12,
    paddingTop: 8,
    gap: 10,
  },
  skelPillBar: {
    height: 52,
    borderRadius: 999,
    backgroundColor: LINE,
  },
  skelMapLarge: {
    flex: 1,
    borderRadius: 18,
    backgroundColor: '#E2E8F0',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 16,
  },
  skelRing: {
    width: 112,
    height: 112,
    borderRadius: 56,
    borderWidth: 3,
    borderColor: '#CBD5E1',
  },
  skelPinRow: {
    flexDirection: 'row',
    gap: 20,
  },
  skelPinDot: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: '#CBD5E1',
  },
  skelDock: {
    gap: 8,
    paddingHorizontal: 12,
    paddingTop: 8,
    paddingBottom: 10,
    backgroundColor: SURFACE,
    borderTopWidth: 1,
    borderTopColor: LINE,
  },
  skelCta: {
    height: 52,
    borderRadius: 14,
    backgroundColor: LINE,
  },
  skelToggle: {
    height: 48,
    borderRadius: 12,
    backgroundColor: LINE,
  },
  skelHopRow: {
    flexDirection: 'row',
    gap: 8,
  },
  skelHopNode: {
    flex: 1,
    height: 56,
    borderRadius: 12,
    backgroundColor: LINE,
  },
  skelKpiRow: {
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: 12,
    paddingTop: 8,
  },
  skelKpi: {
    flex: 1,
    height: 72,
    borderRadius: 14,
    backgroundColor: LINE,
  },
  skelSplit: {
    flex: 1,
    paddingHorizontal: 12,
    paddingTop: 8,
    gap: 10,
  },
  skelMapCommand: {
    flex: 65,
    borderRadius: 18,
    backgroundColor: LINE,
  },
  skelFeed: {
    flex: 35,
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
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  telemetryBadge: {
    maxWidth: '100%',
    borderRadius: 8,
    backgroundColor: SURFACE,
    borderWidth: 1,
    borderColor: LINE,
    paddingHorizontal: 8,
    paddingVertical: 5,
  },
  telemetryText: {
    flexShrink: 1,
    fontFamily: MONO,
    fontSize: 11,
    fontWeight: '700',
    color: INK,
  },
  errorBanner: {
    backgroundColor: '#FEF2F2',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#FECACA',
    padding: 12,
    gap: 10,
  },
  errorTextWrap: {
    gap: 2,
  },
  errorTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: '#991B1B',
  },
  errorBody: {
    fontSize: 15,
    lineHeight: 20,
    color: '#B91C1C',
  },
  errorActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  retryButton: {
    minHeight: 48,
    minWidth: 96,
    borderRadius: 10,
    backgroundColor: SOS,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 14,
  },
  retryText: {
    fontSize: 15,
    fontWeight: '800',
    color: SURFACE,
  },
  dismissButton: {
    minHeight: 48,
    minWidth: 88,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#FCA5A5',
    backgroundColor: SURFACE,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 14,
  },
  dismissText: {
    fontSize: 15,
    fontWeight: '700',
    color: '#991B1B',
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
    fontWeight: '700',
    color: '#065F46',
  },
  disabled: {
    opacity: 0.5,
  },
  pressed: {
    opacity: 0.88,
    transform: [{ scale: 0.97 }],
  },
});
