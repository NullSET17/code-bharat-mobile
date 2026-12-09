import React, { useMemo } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import {
  CommandSkeleton,
  DemoChips,
  ErrorBanner,
  TelemetryBar,
  useCopyBanner,
} from '@components/mesh/MeshChrome';
import { useMesh } from '@components/mesh/MeshContext';
import { TacticalMap } from '@components/mesh/TacticalMap';
import { formatGps } from '@components/mesh/geo';
import { ACCENT, CANVAS, INK, LINE, MONO, SAFE, SLATE, SURFACE } from '@components/mesh/theme';
import type { CommandSurvivor } from '@components/mesh/types';
import { SCREEN_DEMO_SAMPLES } from '@/lib/mock-data';

const STEPS = [
  'Polling Tower Gateway Uplinks',
  'Deduplicating packet_id Records',
  'Plotting Master Tactical Map',
] as const;

export default function RescueCommandScreen() {
  const mesh = useMesh();
  const clipboard = useCopyBanner();
  const showSkeleton =
    mesh.isBusy && (mesh.busyKind === 'dispatch' || mesh.busyKind === 'scenario');

  const feed = useMemo(() => {
    return [...mesh.commandFeed].sort((a, b) => {
      if (a.status !== b.status) {
        return a.status === 'UNASSIGNED' ? -1 : 1;
      }
      return a.timestamp.localeCompare(b.timestamp);
    });
  }, [mesh.commandFeed]);

  if (showSkeleton) {
    return (
      <SafeAreaView style={styles.safe} edges={['top']}>
        <CommandSkeleton steps={STEPS} activeIndex={mesh.loadingStepIndex} />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.kpiRow}>
        <Kpi value={String(feed.length)} label="Total SOS Survivors" />
        <Kpi value={String(mesh.safeZones.length)} label="Active Safe Zones" />
        <Kpi value={String(mesh.gatewayCount)} label="Active Tower Gateways" />
      </View>

      {mesh.errorMessage ? (
        <View style={styles.bannerPad}>
          <ErrorBanner
            message={mesh.errorMessage}
            disabled={mesh.isBusy}
            onRetry={mesh.retryLast}
            onDismiss={mesh.dismissError}
          />
        </View>
      ) : null}

      <View style={styles.split}>
        <View style={styles.mapPane}>
          <TacticalMap
            user={mesh.user}
            peers={mesh.peers}
            safeZones={mesh.safeZones}
            sosOrigin={null}
            routeLabels={[]}
            commandPins={feed}
            pulsePeers={false}
          />
        </View>

        <View style={styles.feedPane}>
          <FlatList
            data={feed}
            keyExtractor={(item) => item.packet_id}
            contentContainerStyle={styles.feedContent}
            ListHeaderComponent={
              <View style={styles.feedHeader}>
                <Text style={styles.sectionLabel}>Survivor dispatch feed</Text>
                <Text style={styles.helper}>
                  Sorted by SOS time. Pins appear after a tower gateway uplink.
                </Text>
                {mesh.telemetry ? <TelemetryBar telemetry={mesh.telemetry} /> : null}
                {clipboard.banner}
              </View>
            }
            ListEmptyComponent={
              <DemoChips
                samples={SCREEN_DEMO_SAMPLES.command}
                disabled={mesh.isBusy}
                onSelect={(sample) => mesh.applyScenario(sample.id)}
              />
            }
            ItemSeparatorComponent={() => <View style={styles.separator} />}
            renderItem={({ item }) => (
              <SurvivorCard
                survivor={item}
                disabled={mesh.isBusy}
                onCopy={() => {
                  const text = `${item.packet_id} | ${item.lat.toFixed(5)}, ${item.lng.toFixed(5)}`;
                  void clipboard.copy(text);
                }}
                onDispatch={() => mesh.dispatchRescue(item.packet_id)}
              />
            )}
          />
        </View>
      </View>
    </SafeAreaView>
  );
}

function Kpi({ value, label }: { value: string; label: string }) {
  return (
    <View style={styles.kpi}>
      <Text style={styles.kpiValue}>{value}</Text>
      <Text style={styles.kpiLabel}>{label}</Text>
    </View>
  );
}

function SurvivorCard({
  survivor,
  disabled,
  onCopy,
  onDispatch,
}: {
  survivor: CommandSurvivor;
  disabled: boolean;
  onCopy: () => void;
  onDispatch: () => void;
}) {
  const assigned = survivor.status === 'RESCUE EN ROUTE';
  return (
    <View style={styles.card}>
      <Text style={styles.cardTitle}>{survivor.status}</Text>
      <Text style={styles.gps}>{formatGps(survivor)}</Text>
      <Text style={styles.meta}>
        Hops {survivor.hop_count} · {formatStamp(survivor.timestamp)}
      </Text>
      {survivor.dispatchAt ? (
        <Text style={styles.meta}>Dispatched {formatStamp(survivor.dispatchAt)}</Text>
      ) : null}
      <Text style={styles.packetId}>{survivor.packet_id}</Text>
      <View style={styles.cardActions}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Copy coordinates for ${survivor.packet_id}`}
          disabled={disabled}
          onPress={onCopy}
          style={({ pressed }) => [
            styles.copyButton,
            disabled ? styles.disabled : null,
            pressed ? styles.pressed : null,
          ]}
        >
          <Text style={styles.copyText}>Copy GPS</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Dispatch rescue"
          disabled={disabled || assigned}
          onPress={onDispatch}
          style={({ pressed }) => [
            styles.dispatchButton,
            assigned ? styles.dispatchDone : null,
            disabled && !assigned ? styles.disabled : null,
            pressed ? styles.pressed : null,
          ]}
        >
          <Text style={styles.dispatchText}>
            {assigned ? 'RESCUE EN ROUTE' : 'DISPATCH RESCUE'}
          </Text>
        </Pressable>
      </View>
    </View>
  );
}

function formatStamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return iso;
  }
  return date.toLocaleString();
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: CANVAS,
  },
  kpiRow: {
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: 12,
    paddingTop: 8,
  },
  kpi: {
    flex: 1,
    minWidth: 0,
    minHeight: 72,
    backgroundColor: SURFACE,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: LINE,
    paddingHorizontal: 8,
    paddingVertical: 8,
    gap: 2,
  },
  kpiValue: {
    fontSize: 22,
    fontWeight: '800',
    color: ACCENT,
  },
  kpiLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: SLATE,
    lineHeight: 16,
  },
  bannerPad: {
    paddingHorizontal: 12,
    paddingTop: 8,
  },
  split: {
    flex: 1,
  },
  mapPane: {
    flex: 65,
    paddingHorizontal: 12,
    paddingTop: 8,
  },
  feedPane: {
    flex: 35,
    paddingTop: 8,
  },
  feedContent: {
    paddingHorizontal: 12,
    paddingBottom: 16,
  },
  feedHeader: {
    gap: 8,
    marginBottom: 8,
  },
  sectionLabel: {
    fontSize: 16,
    fontWeight: '800',
    color: INK,
  },
  helper: {
    fontSize: 15,
    lineHeight: 21,
    color: SLATE,
  },
  separator: {
    height: 8,
  },
  card: {
    backgroundColor: SURFACE,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: LINE,
    padding: 14,
    gap: 4,
  },
  cardTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: INK,
  },
  gps: {
    fontFamily: MONO,
    fontSize: 14,
    color: INK,
  },
  meta: {
    fontSize: 15,
    color: SLATE,
  },
  packetId: {
    fontFamily: MONO,
    fontSize: 12,
    color: SLATE,
  },
  cardActions: {
    marginTop: 8,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  copyButton: {
    minHeight: 48,
    minWidth: 96,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    backgroundColor: SURFACE,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  copyText: {
    fontSize: 15,
    fontWeight: '700',
    color: ACCENT,
  },
  dispatchButton: {
    flex: 1,
    minHeight: 48,
    minWidth: 48,
    borderRadius: 12,
    backgroundColor: ACCENT,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  dispatchDone: {
    backgroundColor: SAFE,
  },
  dispatchText: {
    fontSize: 15,
    fontWeight: '800',
    color: SURFACE,
  },
  disabled: {
    opacity: 0.55,
  },
  pressed: {
    opacity: 0.88,
    transform: [{ scale: 0.97 }],
  },
});
