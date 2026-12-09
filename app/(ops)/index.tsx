import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import {
  DemoChips,
  ErrorBanner,
  RadarSkeleton,
  TelemetryBar,
  useCopyBanner,
} from '@components/mesh/MeshChrome';
import { useMesh } from '@components/mesh/MeshContext';
import { TacticalMap } from '@components/mesh/TacticalMap';
import { ACCENT, CANVAS, INK, LINE, SAFE, SOS, SURFACE } from '@components/mesh/theme';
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

  if (showSkeleton) {
    return (
      <SafeAreaView style={styles.safe} edges={['top']}>
        <RadarSkeleton steps={STEPS} activeIndex={mesh.loadingStepIndex} />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.body}>
        {mesh.errorMessage ? (
          <ErrorBanner
            message={mesh.errorMessage}
            disabled={mesh.isBusy}
            onRetry={mesh.retryLast}
            onDismiss={mesh.dismissError}
          />
        ) : null}
        {clipboard.banner}

        <View style={styles.viewport}>
          <TacticalMap
            user={mesh.user}
            peers={mesh.peers}
            safeZones={mesh.safeZones}
            sosOrigin={
              latestSos ? { lat: latestSos.lat, lng: latestSos.lng } : null
            }
            routeLabels={latestSos?.routeLabels ?? []}
            commandPins={[]}
            pulsePeers={mesh.discovered}
          />

          <View style={styles.pillWrap} pointerEvents="none">
            <View style={styles.pill}>
              <Text style={styles.pillTitle}>OFFLINE MESH ACTIVE</Text>
              <Text style={styles.pillBody}>
                {mesh.peers.length} nearby peers · {mesh.nearestTowerLabel}{' '}
                {mesh.nearestTowerDistance} {mesh.nearestTowerBearing}
              </Text>
            </View>
          </View>

          {!mesh.discovered ? (
            <View style={styles.overlay}>
              <DemoChips
                samples={SCREEN_DEMO_SAMPLES.radar}
                disabled={mesh.isBusy}
                onSelect={(sample) => mesh.applyScenario(sample.id)}
              />
            </View>
          ) : null}
        </View>

        {mesh.discovered && mesh.telemetry ? (
          <TelemetryBar telemetry={mesh.telemetry} />
        ) : null}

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
              styles.copyButton,
              mesh.isBusy ? styles.disabled : null,
              pressed ? styles.pressed : null,
            ]}
          >
            <Text style={styles.copyText}>Copy SOS JSON Packet</Text>
          </Pressable>
        ) : null}
      </View>

      <View style={styles.dock}>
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
          <Text style={styles.sosText}>
            {mesh.isBusy && mesh.busyKind === 'sos' ? 'BROADCASTING...' : 'BROADCAST SOS'}
          </Text>
        </Pressable>

        <Pressable
          accessibilityRole="switch"
          accessibilityLabel="Mark my location as safe zone"
          accessibilityState={{ checked: mesh.safeZoneActive, disabled: mesh.isBusy }}
          disabled={mesh.isBusy}
          onPress={mesh.toggleSafeZone}
          style={({ pressed }) => [
            styles.safeRow,
            mesh.safeZoneActive ? styles.safeRowOn : null,
            mesh.isBusy ? styles.disabled : null,
            pressed ? styles.pressed : null,
          ]}
        >
          <Text style={styles.safeLabel}>MARK MY LOCATION AS SAFE ZONE</Text>
          <View style={[styles.track, mesh.safeZoneActive ? styles.trackOn : null]}>
            <View style={[styles.knob, mesh.safeZoneActive ? styles.knobOn : null]} />
          </View>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: CANVAS,
  },
  body: {
    flex: 1,
    paddingHorizontal: 12,
    paddingTop: 8,
    gap: 8,
  },
  viewport: {
    flex: 1,
  },
  pillWrap: {
    position: 'absolute',
    top: 10,
    left: 10,
    right: 66,
  },
  pill: {
    alignSelf: 'flex-start',
    maxWidth: '100%',
    backgroundColor: SURFACE,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: LINE,
    paddingHorizontal: 14,
    paddingVertical: 8,
    gap: 2,
  },
  pillTitle: {
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 0.6,
    color: ACCENT,
  },
  pillBody: {
    fontSize: 15,
    fontWeight: '600',
    color: INK,
  },
  overlay: {
    position: 'absolute',
    left: 8,
    right: 8,
    bottom: 8,
  },
  copyButton: {
    minHeight: 48,
    minWidth: 48,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    backgroundColor: SURFACE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  copyText: {
    fontSize: 15,
    fontWeight: '700',
    color: ACCENT,
  },
  dock: {
    gap: 8,
    paddingHorizontal: 12,
    paddingTop: 8,
    paddingBottom: 10,
    backgroundColor: SURFACE,
    borderTopWidth: 1,
    borderTopColor: LINE,
  },
  sosButton: {
    minHeight: 52,
    minWidth: 48,
    borderRadius: 14,
    backgroundColor: SOS,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sosText: {
    fontSize: 16,
    fontWeight: '800',
    letterSpacing: 0.4,
    color: SURFACE,
  },
  safeRow: {
    minHeight: 48,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: LINE,
    backgroundColor: CANVAS,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  safeRowOn: {
    borderColor: SAFE,
    backgroundColor: '#ECFDF5',
  },
  safeLabel: {
    flex: 1,
    fontSize: 15,
    fontWeight: '800',
    color: INK,
  },
  track: {
    width: 52,
    height: 30,
    borderRadius: 15,
    backgroundColor: '#CBD5E1',
    justifyContent: 'center',
    paddingHorizontal: 3,
  },
  trackOn: {
    backgroundColor: SAFE,
  },
  knob: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: SURFACE,
  },
  knobOn: {
    alignSelf: 'flex-end',
  },
  disabled: {
    opacity: 0.5,
  },
  pressed: {
    opacity: 0.88,
    transform: [{ scale: 0.97 }],
  },
});
