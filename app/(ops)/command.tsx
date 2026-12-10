import React, { useMemo } from 'react';
import {
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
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
import {
  ACCENT,
  CANVAS,
  GLASS,
  INK,
  LINE,
  LINE_STRONG,
  MONO,
  MUTED,
  SAFE,
  SLATE,
  SOS,
  SURFACE,
  WARN,
} from '@components/mesh/theme';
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
  const { width } = useWindowDimensions();
  const wide = width >= 768;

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
      <SafeAreaView style={styles.safe} edges={['bottom']}>
        <CommandSkeleton steps={STEPS} activeIndex={mesh.loadingStepIndex} />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe} edges={['bottom']}>
      <View style={styles.kpiRow}>
        <Kpi value={String(feed.length)} label="Total SOS Survivors" accent={SOS} />
        <Kpi
          value={String(mesh.safeZones.length)}
          label="Active Safe Zones"
          accent={SAFE}
        />
        <Kpi
          value={String(mesh.gatewayCount)}
          label="Active Tower Gateways"
          accent={ACCENT}
        />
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

      <View style={[styles.split, wide ? styles.splitWide : null]}>
        <View style={wide ? styles.mapPaneWide : styles.mapPane}>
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

        <View style={wide ? styles.feedPaneWide : styles.feedPane}>
          <FlatList
            data={feed}
            keyExtractor={(item) => item.packet_id}
            contentContainerStyle={styles.feedContent}
            ListHeaderComponent={
              <View style={styles.feedHeader}>
                <Text style={styles.sectionLabel}>Survivor Dispatch Feed</Text>
                <Text style={styles.helper}>
                  Prioritized by unassigned SOS & hop telemetry.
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

function Kpi({
  value,
  label,
  accent,
}: {
  value: string;
  label: string;
  accent: string;
}) {
  return (
    <View style={styles.kpi}>
      <Text style={[styles.kpiValue, { color: accent }]}>{value}</Text>
      <Text style={styles.kpiLabel} numberOfLines={2}>
        {label}
      </Text>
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
      <View style={styles.cardTopRow}>
        <View
          style={[
            styles.statusDot,
            { backgroundColor: assigned ? SAFE : SOS },
          ]}
        />
        <Text
          style={[
            styles.cardTitle,
            { color: assigned ? SAFE : SOS },
          ]}
        >
          {survivor.status}
        </Text>
        <Text style={styles.hopBadge}>HOPS {survivor.hop_count}</Text>
      </View>

      <Text style={styles.gps}>{formatGps(survivor)}</Text>
      <Text style={styles.meta}>
        {formatStamp(survivor.timestamp)}
        {survivor.dispatchAt ? ` · Dispatched ${formatStamp(survivor.dispatchAt)}` : ''}
      </Text>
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
          <Text
            style={[
              styles.dispatchText,
              assigned ? styles.dispatchDoneText : null,
            ]}
          >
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
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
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
    paddingTop: 10,
  },
  kpi: {
    flex: 1,
    minWidth: 0,
    minHeight: 70,
    backgroundColor: GLASS,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: LINE,
    paddingHorizontal: 10,
    paddingVertical: 8,
    justifyContent: 'center',
    gap: 2,
  },
  kpiValue: {
    fontFamily: MONO,
    fontSize: 22,
    fontWeight: '800',
  },
  kpiLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: MUTED,
    lineHeight: 15,
  },
  bannerPad: {
    paddingHorizontal: 12,
    paddingTop: 8,
  },
  split: {
    flex: 1,
  },
  splitWide: {
    flexDirection: 'row',
  },
  mapPane: {
    flex: 55,
    paddingHorizontal: 12,
    paddingTop: 10,
  },
  mapPaneWide: {
    flex: 60,
    paddingLeft: 12,
    paddingTop: 10,
    paddingBottom: 12,
  },
  feedPane: {
    flex: 45,
    paddingTop: 8,
  },
  feedPaneWide: {
    flex: 40,
    paddingTop: 10,
  },
  feedContent: {
    paddingHorizontal: 12,
    paddingBottom: 16,
  },
  feedHeader: {
    gap: 6,
    marginBottom: 8,
  },
  sectionLabel: {
    fontSize: 16,
    fontWeight: '800',
    color: INK,
  },
  helper: {
    fontSize: 15,
    lineHeight: 20,
    color: SLATE,
  },
  separator: {
    height: 8,
  },
  card: {
    backgroundColor: GLASS,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: LINE,
    padding: 14,
    gap: 4,
  },
  cardTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  statusDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  cardTitle: {
    flex: 1,
    fontFamily: MONO,
    fontSize: 13,
    fontWeight: '800',
  },
  hopBadge: {
    fontFamily: MONO,
    fontSize: 11,
    fontWeight: '700',
    color: WARN,
    backgroundColor: 'rgba(245, 158, 11, 0.14)',
    borderRadius: 999,
    overflow: 'hidden',
    paddingHorizontal: 8,
    paddingVertical: 3,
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
    color: MUTED,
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
    borderColor: LINE_STRONG,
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
    backgroundColor: 'rgba(16, 185, 129, 0.18)',
    borderWidth: 1,
    borderColor: SAFE,
  },
  dispatchText: {
    fontSize: 15,
    fontWeight: '800',
    color: CANVAS,
  },
  dispatchDoneText: {
    color: SAFE,
  },
  disabled: {
    opacity: 0.55,
  },
  pressed: {
    opacity: 0.85,
    transform: [{ scale: 0.97 }],
  },
});
