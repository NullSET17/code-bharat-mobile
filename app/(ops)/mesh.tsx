import React from 'react';
import { FlatList, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import {
  DemoChips,
  ErrorBanner,
  MeshSkeleton,
  TelemetryBar,
  useCopyBanner,
} from '@components/mesh/MeshChrome';
import { useMesh } from '@components/mesh/MeshContext';
import { formatDistance, formatGps, haversineMeters, nearestOperationalTower } from '@components/mesh/geo';
import { ACCENT, CANVAS, INK, LINE, MONO, MUTED, SLATE, SURFACE } from '@components/mesh/theme';
import type { DistressPacket } from '@components/mesh/types';
import { SCREEN_DEMO_SAMPLES } from '@/lib/mock-data';

const STEPS = [
  'Reading Local Offline Packet Queue',
  'Evaluating Shortest Tower Vector',
  'Syncing Multi-Hop Chain',
] as const;

export default function MeshRelayScreen() {
  const mesh = useMesh();
  const clipboard = useCopyBanner();
  const showSkeleton = mesh.isBusy && (mesh.busyKind === 'relay' || mesh.busyKind === 'scenario');
  const discovery =
    mesh.isBusy && (mesh.busyKind === 'sos' || mesh.busyKind === 'scenario')
      ? 'SCANNING'
      : mesh.discovered
        ? 'ACTIVE'
        : 'IDLE';

  if (showSkeleton) {
    return (
      <SafeAreaView style={styles.safe} edges={['top']}>
        <MeshSkeleton steps={STEPS} activeIndex={mesh.loadingStepIndex} />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.headerBlock}>
        {mesh.errorMessage ? (
          <ErrorBanner
            message={mesh.errorMessage}
            disabled={mesh.isBusy}
            onRetry={mesh.retryLast}
            onDismiss={mesh.dismissError}
          />
        ) : null}

        <View style={styles.card}>
          <Text style={styles.eyebrow}>HARDWARE SCANNER</Text>
          <Text style={styles.title}>Local peer discovery {discovery}</Text>
          <Text style={styles.body}>
            BLE / Wi-Fi Direct simulation · next hop {mesh.nextHopLabel}
          </Text>
          <View style={styles.rolePill}>
            <Text style={styles.roleText}>{mesh.role}</Text>
          </View>
        </View>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Sync and relay pulse"
          disabled={mesh.isBusy}
          onPress={mesh.relayPulse}
          style={({ pressed }) => [
            styles.pulseButton,
            mesh.isBusy ? styles.disabled : null,
            pressed ? styles.pressed : null,
          ]}
        >
          <Text style={styles.pulseText}>SYNC & RELAY PULSE</Text>
        </Pressable>
      </View>

      <View style={styles.hopPane}>
        <Text style={styles.sectionLabel}>Hop chain</Text>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.hopRow}
        >
          {mesh.route.map((stop, index) => {
            const latestPacket = mesh.packets[0];
            const isCurrentHop =
              latestPacket != null &&
              (latestPacket.delivery === 'Uploaded to Rescue HQ'
                ? stop.kind === 'tower'
                : index === latestPacket.hop_count);
            const tower = nearestOperationalTower(mesh.user);
            const hopMeta =
              stop.kind === 'tower'
                ? 'UPLINK'
                : tower
                  ? formatDistance(haversineMeters(stop, tower))
                  : '--';
            return (
              <View key={stop.key} style={styles.hopItem}>
                {index > 0 ? <Text style={styles.arrow}>→</Text> : null}
                <View
                  style={[
                    styles.hopNode,
                    stop.kind === 'tower' ? styles.hopTower : null,
                    stop.kind === 'self' ? styles.hopSelf : null,
                    isCurrentHop ? styles.hopCurrent : null,
                  ]}
                >
                  <Text style={styles.hopNodeText}>{stop.label}</Text>
                  <Text style={styles.hopNodeMeta}>{hopMeta}</Text>
                </View>
              </View>
            );
          })}
        </ScrollView>
      </View>

      <FlatList
        style={styles.list}
        data={mesh.packets}
        keyExtractor={(item) => item.packet_id}
        contentContainerStyle={styles.listContent}
        ListHeaderComponent={
          <View style={styles.listHeader}>
            <Text style={styles.sectionLabel}>Local offline packet queue</Text>
            {mesh.telemetry ? <TelemetryBar telemetry={mesh.telemetry} /> : null}
            {clipboard.banner}
            {mesh.packets.length > 0 ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Copy packet queue JSON"
                disabled={mesh.isBusy}
                onPress={() => {
                  const exportQueue = mesh.packets.map((packet) => ({
                    packet_id: packet.packet_id,
                    lat: packet.lat,
                    lng: packet.lng,
                    timestamp: packet.timestamp,
                    hop_count: packet.hop_count,
                    status: packet.status,
                  }));
                  void clipboard.copy(JSON.stringify(exportQueue, null, 2));
                }}
                style={({ pressed }) => [
                  styles.copyButton,
                  mesh.isBusy ? styles.disabled : null,
                  pressed ? styles.pressed : null,
                ]}
              >
                <Text style={styles.copyText}>Copy Queue JSON</Text>
              </Pressable>
            ) : null}
          </View>
        }
        ListEmptyComponent={
          <DemoChips
            samples={SCREEN_DEMO_SAMPLES.mesh}
            disabled={mesh.isBusy}
            onSelect={(sample) => mesh.applyScenario(sample.id)}
          />
        }
        renderItem={({ item }) => (
          <PacketRow
            packet={item}
            disabled={mesh.isBusy}
            onCopy={() => {
              const payload = {
                packet_id: item.packet_id,
                lat: item.lat,
                lng: item.lng,
                timestamp: item.timestamp,
                hop_count: item.hop_count,
                status: item.status,
              };
              void clipboard.copy(JSON.stringify(payload, null, 2));
            }}
          />
        )}
        ItemSeparatorComponent={() => <View style={styles.separator} />}
      />
    </SafeAreaView>
  );
}

function PacketRow({
  packet,
  disabled,
  onCopy,
}: {
  packet: DistressPacket;
  disabled: boolean;
  onCopy: () => void;
}) {
  const uploaded = packet.delivery === 'Uploaded to Rescue HQ';
  return (
    <View style={styles.card}>
      <View style={styles.rowBetween}>
        <Text style={styles.cardLabel}>{packet.kind === 'SOS' ? 'SOS' : 'SAFE ZONE'}</Text>
        <Text style={[styles.badge, uploaded ? styles.badgeUp : styles.badgeOff]}>
          {packet.delivery}
        </Text>
      </View>
      <Text style={styles.mono}>ID {packet.packet_id}</Text>
      <Text style={styles.body}>Origin GPS {formatGps(packet)}</Text>
      <Text style={styles.body}>
        Hop count {packet.hop_count} · {packet.status}
      </Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Copy packet ${packet.packet_id}`}
        disabled={disabled}
        onPress={onCopy}
        style={({ pressed }) => [
          styles.copyButton,
          disabled ? styles.disabled : null,
          pressed ? styles.pressed : null,
        ]}
      >
        <Text style={styles.copyText}>Copy Packet JSON</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: CANVAS,
  },
  headerBlock: {
    paddingHorizontal: 12,
    paddingTop: 8,
    gap: 8,
  },
  card: {
    backgroundColor: SURFACE,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: LINE,
    padding: 14,
    gap: 6,
  },
  eyebrow: {
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 0.6,
    color: ACCENT,
  },
  title: {
    fontSize: 18,
    fontWeight: '800',
    color: INK,
  },
  body: {
    fontSize: 15,
    lineHeight: 21,
    color: SLATE,
  },
  cardLabel: {
    flexShrink: 1,
    fontSize: 16,
    fontWeight: '800',
    color: INK,
  },
  rolePill: {
    alignSelf: 'flex-start',
    marginTop: 4,
    minHeight: 32,
    borderRadius: 999,
    backgroundColor: '#EFF6FF',
    paddingHorizontal: 12,
    justifyContent: 'center',
  },
  roleText: {
    fontSize: 15,
    fontWeight: '800',
    color: ACCENT,
  },
  pulseButton: {
    minHeight: 52,
    minWidth: 48,
    borderRadius: 14,
    backgroundColor: ACCENT,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pulseText: {
    fontSize: 16,
    fontWeight: '800',
    color: SURFACE,
    letterSpacing: 0.3,
  },
  hopPane: {
    paddingHorizontal: 12,
    paddingTop: 12,
    gap: 8,
    maxHeight: 168,
  },
  sectionLabel: {
    fontSize: 16,
    fontWeight: '800',
    color: INK,
  },
  hopRow: {
    alignItems: 'center',
    gap: 8,
    paddingRight: 12,
  },
  hopItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  arrow: {
    fontSize: 18,
    fontWeight: '700',
    color: MUTED,
  },
  hopNode: {
    minHeight: 48,
    minWidth: 88,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: LINE,
    backgroundColor: SURFACE,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  hopSelf: {
    borderColor: INK,
  },
  hopTower: {
    borderColor: ACCENT,
    backgroundColor: '#EFF6FF',
  },
  hopCurrent: {
    borderWidth: 2,
    borderColor: ACCENT,
  },
  hopNodeText: {
    fontSize: 15,
    fontWeight: '700',
    color: INK,
  },
  hopNodeMeta: {
    fontFamily: MONO,
    fontSize: 11,
    color: SLATE,
  },
  list: {
    flex: 1,
  },
  listContent: {
    paddingHorizontal: 12,
    paddingTop: 8,
    paddingBottom: 16,
  },
  listHeader: {
    gap: 8,
    marginBottom: 8,
  },
  separator: {
    height: 8,
  },
  rowBetween: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  badge: {
    fontSize: 12,
    fontWeight: '800',
    overflow: 'hidden',
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  badgeOff: {
    color: '#9A3412',
    backgroundColor: '#FFEDD5',
  },
  badgeUp: {
    color: '#065F46',
    backgroundColor: '#D1FAE5',
  },
  mono: {
    fontFamily: MONO,
    fontSize: 12,
    color: SLATE,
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
  disabled: {
    opacity: 0.5,
  },
  pressed: {
    opacity: 0.88,
    transform: [{ scale: 0.97 }],
  },
});
