import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Animated,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { analyzeWithStageFallback } from '@/lib/api-client';
import { DEMO_SAMPLES } from '@/lib/mock-data';
import { MAX_INPUT_CHARS, type AnalysisResult, type DemoSample } from '@/types/api';

type UiPhase = 'empty' | 'loading' | 'populated';

const LOADING_STEPS = ['Validating', 'Edge Request', 'Schema Check'] as const;

const MONOSPACE_FONT = Platform.select({
  ios: 'Menlo',
  android: 'monospace',
  default: 'monospace',
});

export default function CoreUtilityScreen() {
  const [input, setInput] = useState('');
  const [selectedSampleId, setSelectedSampleId] = useState<string | undefined>(
    undefined
  );
  const [isLoading, setIsLoading] = useState(false);
  const [loadingStepIndex, setLoadingStepIndex] = useState(0);
  const [result, setResult] = useState<AnalysisResult | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [fallbackNotice, setFallbackNotice] = useState<string | null>(null);
  const [copiedBannerVisible, setCopiedBannerVisible] = useState(false);

  const activeControllerRef = useRef<AbortController | null>(null);
  const pulseAnim = useRef(new Animated.Value(0.45)).current;

  useEffect(() => {
    if (!isLoading) {
      setLoadingStepIndex(0);
      return;
    }

    const pulseLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, {
          toValue: 1,
          duration: 550,
          useNativeDriver: true,
        }),
        Animated.timing(pulseAnim, {
          toValue: 0.45,
          duration: 550,
          useNativeDriver: true,
        }),
      ])
    );
    pulseLoop.start();

    const stepTimer = setInterval(() => {
      setLoadingStepIndex((prev) => (prev + 1) % LOADING_STEPS.length);
    }, 650);

    return () => {
      pulseLoop.stop();
      clearInterval(stepTimer);
    };
  }, [isLoading, pulseAnim]);

  useEffect(() => {
    return () => {
      activeControllerRef.current?.abort();
    };
  }, []);

  const triggerHaptic = useCallback((type: 'tap' | 'chip' | 'success') => {
    if (type === 'chip') {
      void Haptics.selectionAsync().catch(() => {});
      return;
    }
    if (type === 'success') {
      void Haptics.notificationAsync(
        Haptics.NotificationFeedbackType.Success
      ).catch(() => {});
      return;
    }
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
  }, []);

  const runAnalysis = useCallback(
    async (textToAnalyze: string, sampleId?: string) => {
      if (isLoading) {
        return;
      }

      const trimmed = textToAnalyze.trim();
      if (!trimmed) {
        setErrorMessage('Enter field notes or tap a demo sample below to start.');
        return;
      }

      if (trimmed.length > MAX_INPUT_CHARS) {
        setErrorMessage(
          `Input exceeds ${MAX_INPUT_CHARS.toLocaleString()} characters.`
        );
        return;
      }

      Keyboard.dismiss();
      triggerHaptic('tap');

      activeControllerRef.current?.abort();
      const controller = new AbortController();
      activeControllerRef.current = controller;

      setIsLoading(true);
      setErrorMessage(null);
      setFallbackNotice(null);
      setCopiedBannerVisible(false);

      try {
        const outcome = await analyzeWithStageFallback(
          { input: trimmed, sampleId },
          controller.signal
        );

        if (controller.signal.aborted) {
          return;
        }

        if (outcome.response.success && outcome.response.data) {
          setResult(outcome.response.data);
          setFallbackNotice(outcome.usedFallback ? outcome.notice ?? null : null);
          triggerHaptic('success');
        } else {
          setErrorMessage(
            outcome.response.error ?? 'Unable to complete analysis. Tap Retry.'
          );
        }
      } catch {
        if (!controller.signal.aborted) {
          setErrorMessage('Unexpected error occurred. Tap Retry to try again.');
        }
      } finally {
        if (activeControllerRef.current === controller) {
          activeControllerRef.current = null;
        }
        setIsLoading(false);
      }
    },
    [isLoading, triggerHaptic]
  );

  const handleSelectDemoChip = useCallback(
    (sample: DemoSample) => {
      if (isLoading) {
        return;
      }
      triggerHaptic('chip');
      setInput(sample.input);
      setSelectedSampleId(sample.id);
      setErrorMessage(null);
      void runAnalysis(sample.input, sample.id);
    },
    [isLoading, runAnalysis, triggerHaptic]
  );

  const handleCopyResult = useCallback(async () => {
    if (!result || isLoading) {
      return;
    }
    triggerHaptic('tap');
    const items = result.actionItems ?? [];
    const formatted = [
      result.summary,
      '',
      ...items.map((item, index) => `${index + 1}. ${item}`),
    ].join('\n');

    await Clipboard.setStringAsync(formatted);
    setCopiedBannerVisible(true);
    setTimeout(() => {
      setCopiedBannerVisible(false);
    }, 2400);
  }, [isLoading, result, triggerHaptic]);

  const handleClear = useCallback(() => {
    if (isLoading) {
      return;
    }
    triggerHaptic('chip');
    setInput('');
    setSelectedSampleId(undefined);
    setResult(null);
    setErrorMessage(null);
    setFallbackNotice(null);
    setCopiedBannerVisible(false);
  }, [isLoading, triggerHaptic]);

  const phase: UiPhase = isLoading ? 'loading' : result ? 'populated' : 'empty';
  const actionItems = result?.actionItems ?? [];

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
      <KeyboardAvoidingView
        style={styles.keyboardContainer}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <ScrollView
          style={styles.scrollView}
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.header}>
            <Text style={styles.eyebrow}>MOBILE AI TRIAGE</Text>
            <Text style={styles.title}>Field Brief Analyzer</Text>
            <Text style={styles.subtitle}>
              Paste field notes or tap a verified sample to generate structured
              action steps.
            </Text>
          </View>

          {/* State 4: Non-blocking Error Banner with Retry Trigger */}
          {errorMessage ? (
            <View style={styles.errorBanner} accessibilityRole="alert">
              <View style={styles.errorTextWrap}>
                <Text style={styles.errorTitle}>Action needed</Text>
                <Text style={styles.errorBody}>{errorMessage}</Text>
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Retry analysis"
                disabled={isLoading}
                onPress={() => void runAnalysis(input, selectedSampleId)}
                style={({ pressed }) => [
                  styles.retryButton,
                  isLoading ? styles.disabledControl : null,
                  pressed ? styles.pressedControl : null,
                ]}
              >
                <Text style={styles.retryButtonText}>Retry</Text>
              </Pressable>
            </View>
          ) : null}

          <View style={styles.card}>
            <View style={styles.cardHeaderRow}>
              <Text style={styles.cardLabel}>Input Brief</Text>
              <Text style={styles.counterText}>
                {input.length}/{MAX_INPUT_CHARS}
              </Text>
            </View>
            <TextInput
              value={input}
              onChangeText={(text) => {
                setInput(text);
                setSelectedSampleId(undefined);
                if (errorMessage) {
                  setErrorMessage(null);
                }
              }}
              placeholder="Describe the incident, vitals, or dispatch note..."
              placeholderTextColor="#94A3B8"
              multiline
              maxLength={MAX_INPUT_CHARS}
              editable={!isLoading}
              textAlignVertical="top"
              style={styles.textInput}
            />
          </View>

          {/* State 1: Empty State with 3 Tappable Demo Chips */}
          {phase === 'empty' ? (
            <View style={styles.card}>
              <Text style={styles.cardLabel}>Quick Demo Samples</Text>
              <Text style={styles.helperCopy}>
                Tap any sample below to test live or offline stage fallback.
              </Text>
              <View style={styles.chipList}>
                {DEMO_SAMPLES.map((sample) => (
                  <Pressable
                    key={sample.id}
                    accessibilityRole="button"
                    accessibilityLabel={`Load ${sample.label} demo`}
                    disabled={isLoading}
                    onPress={() => handleSelectDemoChip(sample)}
                    style={({ pressed }) => [
                      styles.demoChip,
                      isLoading ? styles.disabledControl : null,
                      pressed ? styles.pressedControl : null,
                    ]}
                  >
                    <Text style={styles.demoChipCategory}>{sample.category}</Text>
                    <Text style={styles.demoChipLabel}>{sample.label}</Text>
                  </Pressable>
                ))}
              </View>
            </View>
          ) : null}

          {/* State 2: Skeleton Loading State with Step Pills (no bare spinners) */}
          {phase === 'loading' ? (
            <View style={styles.card}>
              <Text style={styles.cardLabel}>Processing Request</Text>
              <View style={styles.stepPillRow}>
                {LOADING_STEPS.map((step, index) => {
                  const active = index === loadingStepIndex;
                  return (
                    <View
                      key={step}
                      style={[
                        styles.stepPill,
                        active ? styles.stepPillActive : null,
                      ]}
                    >
                      <Text
                        style={[
                          styles.stepPillText,
                          active ? styles.stepPillTextActive : null,
                        ]}
                      >
                        {step}
                      </Text>
                    </View>
                  );
                })}
              </View>
              <Animated.View
                style={[styles.skeletonBlockLg, { opacity: pulseAnim }]}
              />
              <Animated.View
                style={[styles.skeletonBlockMd, { opacity: pulseAnim }]}
              />
              <Animated.View
                style={[styles.skeletonBlockSm, { opacity: pulseAnim }]}
              />
            </View>
          ) : null}

          {/* State 3: Populated State with Clipboard Copy + Telemetry */}
          {phase === 'populated' && result ? (
            <View style={styles.card}>
              <View style={styles.cardHeaderRow}>
                <Text style={styles.cardLabel}>Structured Result</Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Copy result to clipboard"
                  disabled={isLoading}
                  onPress={() => void handleCopyResult()}
                  style={({ pressed }) => [
                    styles.copyButton,
                    pressed ? styles.pressedControl : null,
                  ]}
                >
                  <Text style={styles.copyButtonText}>Copy Result</Text>
                </Pressable>
              </View>

              {copiedBannerVisible ? (
                <View style={styles.feedbackBanner}>
                  <Text style={styles.feedbackBannerText}>
                    Copied summary and action items to clipboard.
                  </Text>
                </View>
              ) : null}

              {fallbackNotice ? (
                <View style={styles.fallbackBanner}>
                  <Text style={styles.fallbackBannerText}>
                    Stage Demo Fallback active: {fallbackNotice}
                  </Text>
                </View>
              ) : null}

              <Text style={styles.resultSummary}>{result.summary}</Text>

              <View style={styles.actionList}>
                {actionItems.map((item, idx) => (
                  <View key={`${result.id}-${idx}`} style={styles.actionRow}>
                    <Text style={styles.actionIndex}>{idx + 1}.</Text>
                    <Text style={styles.actionText}>{item}</Text>
                  </View>
                ))}
              </View>

              <View style={styles.telemetryBar}>
                <Text style={styles.telemetryText}>
                  LATENCY {result.latencyMs}ms | CONF{' '}
                  {Math.round(result.confidence * 100)}% |{' '}
                  {result.source.toUpperCase()}
                </Text>
              </View>
            </View>
          ) : null}
        </ScrollView>

        {/* Bottom Thumb-Zone Primary Action Bar */}
        <View style={styles.thumbBar}>
          {input.length > 0 || result ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Clear input and result"
              disabled={isLoading}
              onPress={handleClear}
              style={({ pressed }) => [
                styles.secondaryButton,
                isLoading ? styles.disabledControl : null,
                pressed ? styles.pressedControl : null,
              ]}
            >
              <Text style={styles.secondaryButtonText}>Clear</Text>
            </Pressable>
          ) : null}

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Analyze brief"
            disabled={isLoading}
            onPress={() => void runAnalysis(input, selectedSampleId)}
            style={({ pressed }) => [
              styles.primaryButton,
              isLoading ? styles.disabledControl : null,
              pressed ? styles.pressedControl : null,
            ]}
          >
            <Text style={styles.primaryButtonText}>
              {isLoading ? 'Analyzing...' : 'Analyze Brief'}
            </Text>
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#F8FAFC',
  },
  keyboardContainer: {
    flex: 1,
  },
  scrollView: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 24,
    gap: 14,
  },
  header: {
    gap: 4,
  },
  eyebrow: {
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.8,
    color: '#2563EB',
  },
  title: {
    fontSize: 26,
    fontWeight: '800',
    color: '#0F172A',
  },
  subtitle: {
    fontSize: 15,
    lineHeight: 22,
    color: '#475569',
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: 16,
    gap: 12,
  },
  cardHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  cardLabel: {
    fontSize: 16,
    fontWeight: '700',
    color: '#0F172A',
  },
  counterText: {
    fontFamily: MONOSPACE_FONT,
    fontSize: 12,
    color: '#64748B',
  },
  helperCopy: {
    fontSize: 15,
    lineHeight: 21,
    color: '#475569',
  },
  textInput: {
    minHeight: 112,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    backgroundColor: '#F8FAFC',
    padding: 12,
    fontSize: 15,
    lineHeight: 22,
    color: '#0F172A',
  },
  chipList: {
    gap: 10,
  },
  demoChip: {
    minHeight: 48,
    minWidth: 48,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    backgroundColor: '#F8FAFC',
    paddingHorizontal: 14,
    paddingVertical: 10,
    justifyContent: 'center',
    gap: 2,
  },
  demoChipCategory: {
    fontSize: 12,
    fontWeight: '700',
    color: '#2563EB',
  },
  demoChipLabel: {
    fontSize: 15,
    fontWeight: '600',
    color: '#0F172A',
  },
  stepPillRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  stepPill: {
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    backgroundColor: '#F8FAFC',
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  stepPillActive: {
    borderColor: '#2563EB',
    backgroundColor: '#EFF6FF',
  },
  stepPillText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#64748B',
  },
  stepPillTextActive: {
    color: '#2563EB',
  },
  skeletonBlockLg: {
    height: 20,
    borderRadius: 8,
    backgroundColor: '#E2E8F0',
    width: '92%',
  },
  skeletonBlockMd: {
    height: 16,
    borderRadius: 8,
    backgroundColor: '#E2E8F0',
    width: '76%',
  },
  skeletonBlockSm: {
    height: 16,
    borderRadius: 8,
    backgroundColor: '#E2E8F0',
    width: '58%',
  },
  copyButton: {
    minHeight: 48,
    minWidth: 48,
    paddingHorizontal: 14,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    backgroundColor: '#F8FAFC',
    alignItems: 'center',
    justifyContent: 'center',
  },
  copyButtonText: {
    fontSize: 15,
    fontWeight: '600',
    color: '#2563EB',
  },
  feedbackBanner: {
    borderRadius: 10,
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#A7F3D0',
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  feedbackBannerText: {
    fontSize: 15,
    fontWeight: '600',
    color: '#065F46',
  },
  fallbackBanner: {
    borderRadius: 10,
    backgroundColor: '#EFF6FF',
    borderWidth: 1,
    borderColor: '#BFDBFE',
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  fallbackBannerText: {
    fontSize: 15,
    color: '#1E40AF',
  },
  resultSummary: {
    fontSize: 16,
    lineHeight: 24,
    fontWeight: '600',
    color: '#0F172A',
  },
  actionList: {
    gap: 8,
  },
  actionRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
  },
  actionIndex: {
    fontSize: 15,
    fontWeight: '700',
    color: '#2563EB',
  },
  actionText: {
    flex: 1,
    fontSize: 15,
    lineHeight: 22,
    color: '#334155',
  },
  telemetryBar: {
    marginTop: 4,
    borderRadius: 10,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  telemetryText: {
    fontFamily: MONOSPACE_FONT,
    fontSize: 12,
    color: '#475569',
  },
  errorBanner: {
    backgroundColor: '#FEF2F2',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#FECACA',
    padding: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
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
    backgroundColor: '#DC2626',
    paddingHorizontal: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  retryButtonText: {
    fontSize: 15,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  thumbBar: {
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
    backgroundColor: '#FFFFFF',
  },
  secondaryButton: {
    minHeight: 50,
    minWidth: 88,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    backgroundColor: '#F8FAFC',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  secondaryButtonText: {
    fontSize: 15,
    fontWeight: '700',
    color: '#334155',
  },
  primaryButton: {
    flex: 1,
    minHeight: 50,
    minWidth: 48,
    borderRadius: 12,
    backgroundColor: '#2563EB',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 20,
  },
  primaryButtonText: {
    fontSize: 16,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  disabledControl: {
    opacity: 0.5,
  },
  pressedControl: {
    opacity: 0.85,
  },
});
