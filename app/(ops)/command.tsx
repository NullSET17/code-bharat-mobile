import React, { useMemo } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import {
  DemoChips,
  ErrorBanner,
  SkeletonBlock,
  TelemetryBar,
  useCopyBanner,
} from '@components/mesh/MeshChrome';
import { useMesh } from '@components/mesh/MeshContext';
import { TacticalMap } from '@components/mesh/TacticalMap';
import { formatGps } from '@components/mesh/geo';
import { ACCENT, CANVAS, INK, LINE, MONO, SAFE, SLATE, SURFACE } from '@components/mesh/theme';
import type { CommandSurvivor } from '@components/mesh/types';

const STEPS = ['Dedupe', 'Plot Pins', 'Dispatch Queue'] as const;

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
          />
        </View>
      ) : null}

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
        {showSkeleton ? (
          <View style={styles.feedPad}>
            <SkeletonBlock steps={STEPS} activeIndex={mesh.loadingStepIndex} />
          </View>
        ) : (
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
                {mesh.telemetry ? (
                  <TelemetryBar
                    latencyMs={mesh.telemetry.latencyMs}
                    confidence={mesh.telemetry.confidence}
                    source={mesh.telemetry.source}
                    action={mesh.telemetry.action}
                  />
                ) : null}
                {clipboard.banner}
                {feed.length > 0 ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Copy survivor feed"
                    disabled={mesh.isBusy}
                    onPress={() => {
                      void clipboard.copy(JSON.stringify(feed, null, 2));
                    }}
                    style={({ pressed }) => [
                      styles.copyButton,
                      mesh.isBusy ? styles.disabled : null,
                      pressed ? styles.pressed : null,
                    ]}
                  >
                    <Text style={styles.copyText}>Copy Feed</Text>
                  </Pressable>
                ) : null}
              </View>
            }
            ListEmptyComponent={
              <DemoChips
                disabled={mesh.isBusy}
                onSelect={(sample) => mesh.applyScenario(sample.id)}
              />
            }
            ItemSeparatorComponent={() => <View style={styles.separator} />}
            renderItem={({ item }) => (
              <SurvivorCard
                survivor={item}
                disabled={mesh.isBusy}
                onDispatch={() => mesh.dispatchRescue(item.packet_id)}
              />
            )}
          />
        )}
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
  onDispatch,
}: {
  survivor: CommandSurvivor;
  disabled: boolean;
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
  mapPane: {
    flex: 13,
    paddingHorizontal: 12,
    paddingTop: 8,
  },
  feedPane: {
    flex: 10,
    paddingTop: 8,
  },
  feedPad: {
    paddingHorizontal: 12,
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
    fontSize: 13,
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
  dispatchButton: {
    marginTop: 8,
    minHeight: 48,
    minWidth: 48,
    borderRadius: 12,
    backgroundColor: ACCENT,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dispatchDone: {
    backgroundColor: SAFE,
  },
  dispatchText: {
    fontSize: 15,
    fontWeight: '800',
    color: SURFACE,
  },
  copyButton: {
    minHeight: 48,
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
  disabled: {
    opacity: 0.55,
  },
  pressed: {
    opacity: 0.86,
  },
});
