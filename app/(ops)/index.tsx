import React, { useEffect, useState } from 'react';
import { Animated, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import {
  DemoChips,
  ErrorBanner,
  RadarSkeleton,
  useCopyBanner,
} from '@components/mesh/MeshChrome';
import { useMesh } from '@components/mesh/MeshContext';
import { TacticalMap } from '@components/mesh/TacticalMap';
import {
  ACCENT,
  CANVAS,
  GLASS,
  GLASS_STRONG,
  INK,
  LINE,
  LINE_STRONG,
  MONO,
  MUTED,
  SAFE,
  SLATE,
  SOS,
} from '@components/mesh/theme';
import { SCREEN_DEMO_SAMPLES } from '@/lib/mock-data';

const STEPS = [
  'Loading Pre-Cached Offline Map',
  'Scanning BLE / Wi-Fi Direct Peers',
  'Calculating Nearest Cell Tower Vector',
] as const;

export default function TacticalRadarScreen() {
  const mesh = useMesh();
  const clipboard = useCopyBanner();
  const latestSos = mesh.packets.find((packet) => packet.kind === 'SOS') ?? null;
  const showSkeleton =
    mesh.isBusy &&
    (mesh.busyKind === 'sos' || mesh.busyKind === 'scenario' || mesh.busyKind === 'scan');

  const [sosGlow] = useState(() => new Animated.Value(0.85));

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(sosGlow, {
          toValue: 1,
          duration: 900,
          useNativeDriver: true,
        }),
        Animated.timing(sosGlow, {
          toValue: 0.78,
          duration: 900,
          useNativeDriver: true,
        }),
      ])
    );
    loop.start();
    return () => {
      loop.stop();
    };
  }, [sosGlow]);

  if (showSkeleton) {
    return (
      <SafeAreaView style={styles.safe} edges={['bottom']}>
        <RadarSkeleton steps={STEPS} activeIndex={mesh.loadingStepIndex} />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe} edges={['bottom']}>
      <View style={styles.viewport}>
        <TacticalMap
          user={mesh.user}
          peers={mesh.peers}
          safeZones={mesh.safeZones}
          sosOrigin={latestSos ? { lat: latestSos.lat, lng: latestSos.lng } : null}
          routeLabels={latestSos?.routeLabels ?? []}
          commandPins={[]}
          pulsePeers={mesh.discovered}
          fullBleed
          popupBottomOffset={92}
        />

        {/* Top-Left Compact Telemetry Pill */}
        <View style={styles.hudTopLeft} pointerEvents="box-none">
          <View
            style={[
              styles.telemetryPill,
              Platform.OS === 'web'
                ? ({ backdropFilter: 'blur(12px)' } as Record<string, unknown>)
                : null,
            ]}
            pointerEvents="none"
          >
            <View style={styles.telemetryItem}>
              <Text style={styles.telemetryLabel}>PEERS DETECTED</Text>
              <Text style={styles.telemetryVal}>{mesh.peers.length}</Text>
            </View>
            <View style={styles.telemetryDivider} />
            <View style={styles.telemetryItem}>
              <Text style={styles.telemetryLabel}>NEAREST TOWER</Text>
              <Text style={styles.telemetryVal} numberOfLines={1}>
                {mesh.nearestTowerDistance} {mesh.nearestTowerBearing}
              </Text>
            </View>
          </View>

          {mesh.errorMessage ? (
            <View style={styles.floatingAlert}>
              <ErrorBanner
                message={mesh.errorMessage}
                disabled={mesh.isBusy}
                onRetry={mesh.retryLast}
                onDismiss={mesh.dismissError}
              />
            </View>
          ) : null}

          {clipboard.banner ? (
            <View style={styles.floatingAlert}>{clipboard.banner}</View>
          ) : null}
        </View>

        {/* Empty State Demo Chips */}
        {!mesh.discovered ? (
          <View style={styles.demoOverlay}>
            <DemoChips
              samples={SCREEN_DEMO_SAMPLES.radar}
              disabled={mesh.isBusy}
              onSelect={(sample) => mesh.applyScenario(sample.id)}
            />
          </View>
        ) : null}

        {/* Slim Single-Line Floating Bottom Action Dock */}
        <View style={styles.dockOuter} pointerEvents="box-none">
          <View
            style={[
              styles.dockBar,
              Platform.OS === 'web'
                ? ({ backdropFilter: 'blur(12px)' } as Record<string, unknown>)
                : null,
            ]}
          >
            <Animated.View style={[styles.sosWrap, { opacity: sosGlow }]}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Broadcast SOS"
                disabled={mesh.isBusy}
                onPress={mesh.broadcastSos}
                style={({ pressed }) => [
                  styles.sosButton,
                  mesh.isBusy ? styles.disabled : null,
                  pressed ? styles.pressed : null,
                ]}
              >
                <Text style={styles.sosText} numberOfLines={1}>
                  {mesh.isBusy && mesh.busyKind === 'sos'
                    ? 'BROADCASTING...'
                    : 'BROADCAST SOS'}
                </Text>
              </Pressable>
            </Animated.View>

            <Pressable
              accessibilityRole="switch"
              accessibilityLabel="Mark my location as safe zone"
              accessibilityState={{ checked: mesh.safeZoneActive, disabled: mesh.isBusy }}
              disabled={mesh.isBusy}
              onPress={mesh.toggleSafeZone}
              style={({ pressed }) => [
                styles.safeToggle,
                mesh.safeZoneActive ? styles.safeToggleOn : null,
                mesh.isBusy ? styles.disabled : null,
                pressed ? styles.pressed : null,
              ]}
            >
              <View
                style={[
                  styles.safeDot,
                  { backgroundColor: mesh.safeZoneActive ? SAFE : MUTED },
                ]}
              />
              <Text
                style={[
                  styles.safeText,
                  mesh.safeZoneActive ? styles.safeTextOn : null,
                ]}
                numberOfLines={1}
              >
                SAFE ZONE
              </Text>
            </Pressable>

            {mesh.discovered && latestSos ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Copy SOS JSON packet"
                disabled={mesh.isBusy}
                onPress={() => {
                  const payload = {
                    packet_id: latestSos.packet_id,
                    lat: latestSos.lat,
                    lng: latestSos.lng,
                    timestamp: latestSos.timestamp,
                    hop_count: latestSos.hop_count,
                    status: latestSos.status,
                  };
                  void clipboard.copy(JSON.stringify(payload, null, 2));
                }}
                style={({ pressed }) => [
                  styles.copyChip,
                  mesh.isBusy ? styles.disabled : null,
                  pressed ? styles.pressed : null,
                ]}
              >
                <Text style={styles.copyChipText}>JSON</Text>
              </Pressable>
            ) : null}
          </View>
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: CANVAS,
  },
  viewport: {
    flex: 1,
    position: 'relative',
  },
  hudTopLeft: {
    position: 'absolute',
    top: 12,
    left: 12,
    right: 72,
    zIndex: 900,
    gap: 8,
  },
  telemetryPill: {
    alignSelf: 'flex-start',
    maxWidth: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: GLASS,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: LINE,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  telemetryItem: {
    gap: 1,
  },
  telemetryLabel: {
    fontFamily: MONO,
    fontSize: 10,
    fontWeight: '700',
    color: MUTED,
    letterSpacing: 0.4,
  },
  telemetryVal: {
    fontFamily: MONO,
    fontSize: 14,
    fontWeight: '800',
    color: ACCENT,
  },
  telemetryDivider: {
    width: 1,
    height: 24,
    backgroundColor: LINE_STRONG,
  },
  floatingAlert: {
    maxWidth: 420,
  },
  demoOverlay: {
    position: 'absolute',
    left: 12,
    right: 12,
    bottom: 92,
    maxWidth: 576,
    alignSelf: 'center',
    zIndex: 920,
  },
  dockOuter: {
    position: 'absolute',
    left: 12,
    right: 12,
    bottom: 16,
    zIndex: 980,
    alignItems: 'center',
  },
  dockBar: {
    width: '100%',
    maxWidth: 576,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: GLASS_STRONG,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: LINE_STRONG,
    padding: 8,
  },
  sosWrap: {
    flex: 1,
  },
  sosButton: {
    minHeight: 48,
    minWidth: 48,
    borderRadius: 12,
    backgroundColor: SOS,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 14,
  },
  sosText: {
    fontSize: 15,
    fontWeight: '800',
    letterSpacing: 0.4,
    color: INK,
  },
  safeToggle: {
    minHeight: 48,
    minWidth: 48,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: LINE_STRONG,
    backgroundColor: 'rgba(9, 13, 22, 0.75)',
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  safeToggleOn: {
    borderColor: SAFE,
    backgroundColor: 'rgba(16, 185, 129, 0.16)',
  },
  safeDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  safeText: {
    fontSize: 15,
    fontWeight: '800',
    color: SLATE,
  },
  safeTextOn: {
    color: SAFE,
  },
  copyChip: {
    minHeight: 48,
    minWidth: 54,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: LINE_STRONG,
    backgroundColor: 'rgba(6, 182, 212, 0.12)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 10,
  },
  copyChipText: {
    fontFamily: MONO,
    fontSize: 12,
    fontWeight: '800',
    color: ACCENT,
  },
  disabled: {
    opacity: 0.5,
  },
  pressed: {
    opacity: 0.85,
    transform: [{ scale: 0.97 }],
  },
});
