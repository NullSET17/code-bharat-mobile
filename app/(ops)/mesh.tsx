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
import {
  formatDistance,
  formatGps,
  haversineMeters,
  nearestOperationalTower,
} from '@components/mesh/geo';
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
  const showSkeleton =
    mesh.isBusy && (mesh.busyKind === 'relay' || mesh.busyKind === 'scenario');
  const discovery =
    mesh.isBusy && (mesh.busyKind === 'sos' || mesh.busyKind === 'scenario')
      ? 'SCANNING'
      : mesh.discovered
        ? 'ACTIVE'
        : 'IDLE';

  if (showSkeleton) {
    return (
      <SafeAreaView style={styles.safe} edges={['bottom']}>
        <MeshSkeleton steps={STEPS} activeIndex={mesh.loadingStepIndex} />
      </SafeAreaView>
    );
  }

  const roleColor =
    mesh.role === 'Tower Gateway'
      ? SAFE
      : mesh.role === 'Distress Node'
        ? SOS
        : WARN;

  return (
    <SafeAreaView style={styles.safe} edges={['bottom']}>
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
          <View style={styles.rowBetween}>
            <Text style={styles.eyebrow}>P2P HARDWARE SCANNER</Text>
            <View style={[styles.rolePill, { borderColor: roleColor }]}>
              <View style={[styles.roleDot, { backgroundColor: roleColor }]} />
              <Text style={[styles.roleText, { color: roleColor }]}>{mesh.role}</Text>
            </View>
          </View>
          <Text style={styles.title}>Local peer discovery · {discovery}</Text>
          <Text style={styles.body}>
            BLE / Wi-Fi Direct mesh · next hop{' '}
            <Text style={styles.monoInline}>{mesh.nextHopLabel}</Text>
          </Text>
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
        <Text style={styles.sectionLabel}>Hop-Chain Routing</Text>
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
                {index > 0 ? <View style={styles.dashedConnector} /> : null}
                <View
                  style={[
                    styles.hopNode,
                    stop.kind === 'tower' ? styles.hopTower : null,
                    stop.kind === 'self' ? styles.hopSelf : null,
                    isCurrentHop ? styles.hopCurrent : null,
                  ]}
                >
                  <Text style={styles.hopNodeText}>{stop.label}</Text>
                  <Text
                    style={[
                      styles.hopNodeMeta,
                      stop.kind === 'tower' ? { color: ACCENT } : null,
                    ]}
                  >
                    {hopMeta}
                  </Text>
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
            <Text style={styles.sectionLabel}>Offline Packet Queue</Text>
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
  const isSos = packet.kind === 'SOS';
  return (
    <View style={styles.card}>
      <View style={styles.rowBetween}>
        <View style={styles.kindRow}>
          <View
            style={[
              styles.kindDot,
              { backgroundColor: isSos ? SOS : SAFE },
            ]}
          />
          <Text style={styles.cardLabel}>
            {isSos ? 'SOS DISTRESS' : 'SAFE ZONE BEACON'}
          </Text>
        </View>
        <View style={[styles.badge, uploaded ? styles.badgeUp : styles.badgeOff]}>
          <Text
            style={[
              styles.badgeText,
              { color: uploaded ? SAFE : WARN },
            ]}
          >
            {uploaded ? 'UPLOADED TO HQ' : 'RELAYING OFFLINE'}
          </Text>
        </View>
      </View>

      <Text style={styles.mono}>ID {packet.packet_id}</Text>
      <Text style={styles.body}>
        GPS <Text style={styles.monoInline}>{formatGps(packet)}</Text>
      </Text>
      <Text style={styles.body}>
        Hops <Text style={styles.monoInline}>{packet.hop_count}</Text> · {packet.status}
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
    paddingTop: 10,
    gap: 8,
  },
  card: {
    backgroundColor: GLASS,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: LINE,
    padding: 14,
    gap: 6,
  },
  eyebrow: {
    fontFamily: MONO,
    fontSize: 11,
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
  monoInline: {
    fontFamily: MONO,
    fontSize: 14,
    color: INK,
  },
  cardLabel: {
    flexShrink: 1,
    fontSize: 15,
    fontWeight: '800',
    color: INK,
  },
  kindRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  kindDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  rolePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: 999,
    borderWidth: 1,
    backgroundColor: SURFACE,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  roleDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  roleText: {
    fontFamily: MONO,
    fontSize: 11,
    fontWeight: '800',
  },
  pulseButton: {
    minHeight: 50,
    minWidth: 48,
    borderRadius: 12,
    backgroundColor: ACCENT,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pulseText: {
    fontSize: 15,
    fontWeight: '800',
    color: CANVAS,
    letterSpacing: 0.4,
  },
  hopPane: {
    paddingHorizontal: 12,
    paddingTop: 12,
    gap: 8,
    maxHeight: 140,
  },
  sectionLabel: {
    fontSize: 16,
    fontWeight: '800',
    color: INK,
  },
  hopRow: {
    alignItems: 'center',
    paddingRight: 12,
  },
  hopItem: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  dashedConnector: {
    width: 24,
    height: 0,
    borderTopWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: ACCENT,
    marginHorizontal: 4,
  },
  hopNode: {
    minHeight: 52,
    minWidth: 96,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: LINE,
    backgroundColor: GLASS,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
    paddingVertical: 6,
    gap: 2,
  },
  hopSelf: {
    borderColor: LINE_STRONG,
  },
  hopTower: {
    borderColor: ACCENT,
    backgroundColor: 'rgba(6, 182, 212, 0.12)',
  },
  hopCurrent: {
    borderWidth: 1.5,
    borderColor: WARN,
  },
  hopNodeText: {
    fontSize: 14,
    fontWeight: '700',
    color: INK,
  },
  hopNodeMeta: {
    fontFamily: MONO,
    fontSize: 11,
    color: MUTED,
  },
  list: {
    flex: 1,
  },
  listContent: {
    paddingHorizontal: 12,
    paddingTop: 10,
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
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 9,
    paddingVertical: 4,
  },
  badgeOff: {
    borderColor: 'rgba(245, 158, 11, 0.45)',
    backgroundColor: 'rgba(245, 158, 11, 0.14)',
  },
  badgeUp: {
    borderColor: 'rgba(16, 185, 129, 0.45)',
    backgroundColor: 'rgba(16, 185, 129, 0.14)',
  },
  badgeText: {
    fontFamily: MONO,
    fontSize: 11,
    fontWeight: '800',
  },
  mono: {
    fontFamily: MONO,
    fontSize: 12,
    color: MUTED,
  },
  copyButton: {
    minHeight: 48,
    minWidth: 48,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: LINE_STRONG,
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
    opacity: 0.85,
    transform: [{ scale: 0.97 }],
  },
});
