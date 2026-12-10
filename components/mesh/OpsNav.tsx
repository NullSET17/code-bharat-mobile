import React from 'react';
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useMesh } from './MeshContext';
import { triggerLightHaptic } from './haptics';
import {
  ACCENT,
  GLASS_STRONG,
  INK,
  LINE,
  MONO,
  MUTED,
  SAFE,
  SURFACE,
  WARN,
} from './theme';

const FULL_LABELS: Record<string, string> = {
  index: 'Tactical Radar',
  mesh: 'Mesh Relay',
  command: 'Rescue Command',
};

const COMPACT_LABELS: Record<string, string> = {
  index: 'Radar',
  mesh: 'Mesh',
  command: 'Command',
};

interface OpsNavProps {
  activeRoute: string;
  routes: readonly { key: string; name: string }[];
  onSelect: (routeName: string) => void;
}

export function OpsNav({ activeRoute, routes, onSelect }: OpsNavProps) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const mesh = useMesh();
  const wide = width >= 720;

  const isGateway = mesh.role === 'Tower Gateway';
  const statusColor = isGateway ? SAFE : mesh.discovered ? ACCENT : WARN;
  const statusLabel = isGateway
    ? 'UPLINK LIVE'
    : mesh.discovered
      ? `${mesh.peers.length} PEERS`
      : 'MESH IDLE';

  return (
    <View
      style={[
        styles.bar,
        {
          paddingTop: Math.max(insets.top, 4),
          minHeight: 56 + Math.max(insets.top, 4),
        },
        Platform.OS === 'web'
          ? ({ backdropFilter: 'blur(12px)' } as Record<string, unknown>)
          : null,
      ]}
    >
      <View style={styles.brandWrap}>
        <View style={[styles.brandDot, { backgroundColor: ACCENT }]} />
        <Text style={styles.brand} numberOfLines={1}>
          FloodMesh
        </Text>
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.tabsScroll}
        contentContainerStyle={styles.tabsRow}
      >
        {routes.map((route) => {
          const active = activeRoute === route.name;
          const label = (wide ? FULL_LABELS : COMPACT_LABELS)[route.name] ?? route.name;
          return (
            <Pressable
              key={route.key}
              accessibilityRole="button"
              accessibilityLabel={FULL_LABELS[route.name] ?? route.name}
              accessibilityState={{ selected: active }}
              hitSlop={4}
              onPress={() => {
                if (active) {
                  return;
                }
                void triggerLightHaptic();
                onSelect(route.name);
              }}
              style={({ pressed }) => [
                styles.tab,
                active ? styles.tabActive : null,
                pressed ? styles.pressed : null,
              ]}
            >
              <Text
                style={[styles.label, active ? styles.labelActive : null]}
                numberOfLines={1}
              >
                {label}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>

      <View
        style={[
          styles.statusPill,
          { borderColor: statusColor },
        ]}
      >
        <View style={[styles.statusDot, { backgroundColor: statusColor }]} />
        <Text style={[styles.statusText, { color: statusColor }]} numberOfLines={1}>
          {statusLabel}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingHorizontal: 12,
    paddingBottom: 4,
    backgroundColor: GLASS_STRONG,
    borderBottomWidth: 1,
    borderBottomColor: LINE,
  },
  brandWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  brandDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  brand: {
    fontSize: 16,
    fontWeight: '800',
    letterSpacing: -0.2,
    color: INK,
  },
  tabsScroll: {
    flexGrow: 0,
    flexShrink: 1,
  },
  tabsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  tab: {
    minHeight: 48,
    minWidth: 48,
    borderRadius: 10,
    paddingHorizontal: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'transparent',
    borderWidth: 1,
    borderColor: 'transparent',
  },
  tabActive: {
    backgroundColor: 'rgba(6, 182, 212, 0.14)',
    borderColor: 'rgba(6, 182, 212, 0.45)',
  },
  label: {
    fontSize: 14,
    fontWeight: '700',
    color: MUTED,
  },
  labelActive: {
    color: INK,
  },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderRadius: 999,
    borderWidth: 1,
    backgroundColor: SURFACE,
    paddingHorizontal: 9,
    paddingVertical: 5,
  },
  statusDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  statusText: {
    fontFamily: MONO,
    fontSize: 11,
    fontWeight: '800',
  },
  pressed: {
    opacity: 0.85,
    transform: [{ scale: 0.97 }],
  },
});
