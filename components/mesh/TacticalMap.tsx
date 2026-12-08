import React, { useEffect, useMemo, useState } from 'react';
import { Animated, Pressable, StyleSheet, Text, View } from 'react-native';

import {
  CACHED_ROADS,
  CELL_TOWERS,
  FLOOD_ZONES,
  RESCUE_CENTERS,
  SEED_PEERS,
  type GeoCoord,
  type MeshPeer,
} from '@/lib/mock-data';

import {
  bearingDegrees,
  boundsWidthMeters,
  compassLabel,
  formatDistance,
  formatGps,
  haversineMeters,
  nearestOperationalTower,
  projectToMap,
  projectUnclamped,
} from './geo';
import { triggerLightHaptic } from './haptics';
import { ACCENT, INK, LINE, MONO, SAFE, SLATE, SOS, SURFACE } from './theme';
import type { CommandSurvivor, SafeMarker } from './types';

interface TacticalMapProps {
  user: GeoCoord;
  peers: readonly MeshPeer[];
  safeZones: readonly SafeMarker[];
  sosOrigin: GeoCoord | null;
  routeLabels: readonly string[];
  commandPins: readonly CommandSurvivor[];
  pulsePeers: boolean;
}

interface Size {
  width: number;
  height: number;
}

interface SelectedFeature {
  title: string;
  detail: string;
  coords: string;
}

export function TacticalMap({
  user,
  peers,
  safeZones,
  sosOrigin,
  routeLabels,
  commandPins,
  pulsePeers,
}: TacticalMapProps) {
  const [size, setSize] = useState<Size>({ width: 0, height: 0 });
  const [zoom, setZoom] = useState<number>(1);
  const [selected, setSelected] = useState<SelectedFeature | null>(null);

  const center = zoom > 1 ? user : undefined;
  const project = (point: GeoCoord) =>
    projectToMap(point, size.width, size.height, center, zoom);
  const projectRaw = (point: GeoCoord) =>
    projectUnclamped(point, size.width, size.height, center, zoom);

  const ringScale = size.width > 0 ? size.width / boundsWidthMeters(zoom) : 0;

  const liveTrail = useMemo(
    () =>
      resolveTrail(routeLabels, sosOrigin ?? user, peers).map((point) =>
        projectToMap(point, size.width, size.height, center, zoom)
      ),
    [center, peers, routeLabels, size.height, size.width, sosOrigin, user, zoom]
  );

  const inspectPoint = (title: string, badge: string, point: GeoCoord) => {
    void triggerLightHaptic();
    const dist = formatDistance(haversineMeters(user, point));
    const dir = compassLabel(bearingDegrees(user, point));
    setSelected({
      title,
      detail: `${badge} · ${dist} ${dir} from you`,
      coords: formatGps(point),
    });
  };

  const adjustZoom = (delta: number) => {
    void triggerLightHaptic();
    setZoom((prev) => {
      if (delta === 0) {
        return 1;
      }
      return Math.min(2.2, Math.max(1, Number((prev + delta).toFixed(1))));
    });
  };

  return (
    <View
      style={styles.map}
      onLayout={(event) => {
        const { width, height } = event.nativeEvent.layout;
        setSize({ width, height });
      }}
    >
      {size.width > 0 ? (
        <>
          {[0.2, 0.4, 0.6, 0.8].map((ratio) => (
            <View
              key={`h-${ratio}`}
              pointerEvents="none"
              style={[styles.gridH, { top: size.height * ratio }]}
            />
          ))}
          {[0.2, 0.4, 0.6, 0.8].map((ratio) => (
            <View
              key={`v-${ratio}`}
              pointerEvents="none"
              style={[styles.gridV, { left: size.width * ratio }]}
            />
          ))}

          {FLOOD_ZONES.map((zone) => {
            const point = projectRaw(zone.center);
            const width = Math.max(72, zone.widthM * ringScale);
            const height = Math.max(48, zone.heightM * ringScale);
            return (
              <View
                key={zone.id}
                pointerEvents="none"
                style={[
                  styles.floodZone,
                  {
                    width,
                    height,
                    left: point.x - width / 2,
                    top: point.y - height / 2,
                  },
                ]}
              >
                <Text style={styles.floodLabel} numberOfLines={1}>
                  {zone.label}
                </Text>
              </View>
            );
          })}

          {CACHED_ROADS.map((road) => {
            const start = projectRaw(road.from);
            const end = projectRaw(road.to);
            const dx = end.x - start.x;
            const dy = end.y - start.y;
            const length = Math.hypot(dx, dy);
            const angle = (Math.atan2(dy, dx) * 180) / Math.PI;
            const midX = (start.x + end.x) / 2;
            const midY = (start.y + end.y) / 2;
            return (
              <View
                key={road.id}
                pointerEvents="none"
                style={[
                  styles.road,
                  {
                    width: length,
                    left: midX - length / 2,
                    top: midY - 2,
                    transform: [{ rotate: `${angle}deg` }],
                  },
                ]}
              />
            );
          })}

          {CELL_TOWERS.map((tower) => {
            const point = project(tower);
            const diameter = Math.max(36, tower.radiusM * 2 * ringScale);
            return (
              <View
                key={tower.id}
                pointerEvents="none"
                style={[
                  styles.towerRing,
                  {
                    width: diameter,
                    height: diameter,
                    left: point.x - diameter / 2,
                    top: point.y - diameter / 2,
                    borderColor: tower.operational ? ACCENT : '#94A3B8',
                    borderStyle: tower.operational ? 'solid' : 'dashed',
                    backgroundColor: tower.operational
                      ? 'rgba(37, 99, 235, 0.06)'
                      : 'rgba(148, 163, 184, 0.05)',
                  },
                ]}
              />
            );
          })}

          <TrailDots points={liveTrail} color={SOS} />

          {commandPins.map((pin) => {
            const trail = resolveTrail(pin.routeLabels, pin, SEED_PEERS).map((point) =>
              project(point)
            );
            return <TrailDots key={`trail-${pin.packet_id}`} points={trail} color="#F59E0B" />;
          })}

          {CELL_TOWERS.map((tower) => {
            const point = project(tower);
            return (
              <Pressable
                key={`pin-${tower.id}`}
                accessibilityRole="button"
                accessibilityLabel={tower.name}
                hitSlop={8}
                onPress={() =>
                  inspectPoint(
                    tower.name,
                    tower.operational
                      ? `Live Tower · ${tower.radiusM}m range`
                      : 'Tower Dark / Offline',
                    tower
                  )
                }
                style={({ pressed }) => [
                  styles.pinWrap,
                  { left: point.x - 36, top: point.y - 16 },
                  pressed ? styles.pressed : null,
                ]}
              >
                <View
                  style={[
                    styles.towerPin,
                    { backgroundColor: tower.operational ? ACCENT : '#94A3B8' },
                  ]}
                >
                  <Text style={styles.pinGlyph}>T</Text>
                </View>
                <Text style={styles.pinLabel} numberOfLines={1}>
                  {tower.operational ? tower.name : `${tower.name} DARK`}
                </Text>
              </Pressable>
            );
          })}

          {RESCUE_CENTERS.map((site) => {
            const point = project(site);
            return (
              <Pressable
                key={site.id}
                accessibilityRole="button"
                accessibilityLabel={site.name}
                hitSlop={8}
                onPress={() =>
                  inspectPoint(site.name, `${site.agency} Rescue Center`, site)
                }
                style={({ pressed }) => [
                  styles.pinWrap,
                  { left: point.x - 36, top: point.y - 18 },
                  pressed ? styles.pressed : null,
                ]}
              >
                <View style={styles.shieldOfficial}>
                  <Text style={styles.shieldText}>{site.agency}</Text>
                </View>
                <Text style={styles.pinLabel} numberOfLines={1}>
                  {site.name}
                </Text>
              </Pressable>
            );
          })}

          {safeZones.map((zone) => {
            const point = project(zone);
            return (
              <Pressable
                key={zone.id}
                accessibilityRole="button"
                accessibilityLabel={zone.label}
                hitSlop={8}
                onPress={() =>
                  inspectPoint(
                    zone.label,
                    zone.source === 'self' ? 'Your Safe Beacon' : 'Peer Safe Beacon',
                    zone
                  )
                }
                style={({ pressed }) => [
                  styles.pinWrap,
                  { left: point.x - 36, top: point.y - 18 },
                  pressed ? styles.pressed : null,
                ]}
              >
                <View style={styles.shield}>
                  <Text style={styles.shieldText}>SAFE</Text>
                </View>
                <Text style={styles.pinLabel} numberOfLines={1}>
                  {zone.label}
                </Text>
              </Pressable>
            );
          })}

          {peers.map((peer) => {
            const point = project(peer);
            return (
              <Pressable
                key={peer.id}
                accessibilityRole="button"
                accessibilityLabel={peer.label}
                hitSlop={8}
                onPress={() =>
                  inspectPoint(peer.label, `BLE/Wi-Fi Direct · ${peer.rssi} dBm`, peer)
                }
                style={({ pressed }) => [
                  styles.peerWrap,
                  { left: point.x - 32, top: point.y - 22 },
                  pressed ? styles.pressed : null,
                ]}
              >
                {pulsePeers ? <PulseRing /> : null}
                <View style={styles.peerDot} />
                <Text style={styles.pinLabel}>{peer.label}</Text>
              </Pressable>
            );
          })}

          {commandPins.map((pin) => {
            const point = project(pin);
            return (
              <Pressable
                key={pin.packet_id}
                accessibilityRole="button"
                accessibilityLabel={`SOS ${pin.packet_id}`}
                hitSlop={8}
                onPress={() =>
                  inspectPoint(
                    `SOS · ${pin.status}`,
                    `${pin.hop_count} mesh hops`,
                    pin
                  )
                }
                style={({ pressed }) => [
                  styles.pinWrap,
                  { left: point.x - 36, top: point.y - 12 },
                  pressed ? styles.pressed : null,
                ]}
              >
                <View
                  style={[
                    styles.sosDot,
                    pin.status === 'RESCUE EN ROUTE' ? styles.sosAssigned : null,
                  ]}
                />
              </Pressable>
            );
          })}

          {sosOrigin ? (
            <View
              pointerEvents="none"
              style={[
                styles.pinWrap,
                {
                  left: project(sosOrigin).x - 36,
                  top: project(sosOrigin).y - 11,
                },
              ]}
            >
              <View style={styles.sosDot} />
              <Text style={styles.sosLabel}>SOS</Text>
            </View>
          ) : null}

          <View
            pointerEvents="none"
            style={[
              styles.userWrap,
              { left: project(user).x - 16, top: project(user).y - 11 },
            ]}
          >
            <View style={styles.userDot} />
            <Text style={styles.youTag}>YOU</Text>
          </View>
        </>
      ) : null}

      <View style={styles.zoomStack}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Zoom in map"
          hitSlop={4}
          onPress={() => adjustZoom(0.4)}
          style={({ pressed }) => [styles.zoomButton, pressed ? styles.pressed : null]}
        >
          <Text style={styles.zoomText}>+</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Zoom out map"
          hitSlop={4}
          onPress={() => adjustZoom(-0.4)}
          style={({ pressed }) => [styles.zoomButton, pressed ? styles.pressed : null]}
        >
          <Text style={styles.zoomText}>-</Text>
        </Pressable>
        {zoom > 1 ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Reset map zoom"
            hitSlop={4}
            onPress={() => adjustZoom(0)}
            style={({ pressed }) => [styles.zoomButton, pressed ? styles.pressed : null]}
          >
            <Text style={styles.zoomReset}>1x</Text>
          </Pressable>
        ) : null}
      </View>

      {selected ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Dismiss pin details"
          hitSlop={4}
          onPress={() => {
            void triggerLightHaptic();
            setSelected(null);
          }}
          style={({ pressed }) => [styles.callout, pressed ? styles.pressed : null]}
        >
          <Text style={styles.calloutTitle}>{selected.title}</Text>
          <Text style={styles.calloutDetail}>{selected.detail}</Text>
          <Text style={styles.calloutCoords}>{selected.coords} · Tap to close</Text>
        </Pressable>
      ) : (
        <View style={styles.legend} pointerEvents="none">
          <View style={styles.legendRow}>
            <View style={[styles.legendDot, { backgroundColor: ACCENT }]} />
            <Text style={styles.legendText}>Tower</Text>
            <View style={[styles.legendDot, { backgroundColor: SAFE }]} />
            <Text style={styles.legendText}>Rescue / Safe</Text>
            <View style={[styles.legendDot, { backgroundColor: SOS }]} />
            <Text style={styles.legendText}>SOS</Text>
          </View>
        </View>
      )}
    </View>
  );
}

function TrailDots({
  points,
  color,
}: {
  points: { x: number; y: number }[];
  color: string;
}) {
  if (points.length < 2) {
    return null;
  }
  const dots: { x: number; y: number; key: string }[] = [];
  for (let index = 0; index < points.length - 1; index += 1) {
    const start = points[index];
    const end = points[index + 1];
    if (!start || !end) {
      continue;
    }
    for (let step = 1; step <= 6; step += 1) {
      const t = step / 7;
      dots.push({
        key: `${index}-${step}`,
        x: start.x + (end.x - start.x) * t,
        y: start.y + (end.y - start.y) * t,
      });
    }
  }
  return (
    <>
      {dots.map((dot) => (
        <View
          key={dot.key}
          pointerEvents="none"
          style={[
            styles.trailDot,
            { left: dot.x - 3, top: dot.y - 3, backgroundColor: color },
          ]}
        />
      ))}
    </>
  );
}

function PulseRing() {
  const [anim] = useState(() => new Animated.Value(0));

  useEffect(() => {
    const loop = Animated.loop(
      Animated.timing(anim, {
        toValue: 1,
        duration: 1500,
        useNativeDriver: true,
      })
    );
    loop.start();
    return () => {
      loop.stop();
    };
  }, [anim]);

  const scale = anim.interpolate({
    inputRange: [0, 1],
    outputRange: [0.55, 1.85],
  });
  const opacity = anim.interpolate({
    inputRange: [0, 1],
    outputRange: [0.6, 0],
  });

  return (
    <Animated.View
      pointerEvents="none"
      style={[styles.pulse, { opacity, transform: [{ scale }] }]}
    />
  );
}

function resolveTrail(
  labels: readonly string[],
  origin: GeoCoord,
  peers: readonly MeshPeer[]
): GeoCoord[] {
  if (labels.length === 0) {
    return [];
  }
  const tower = nearestOperationalTower(origin);
  return labels.map((label) => {
    if (label === 'You') {
      return origin;
    }
    const peer =
      peers.find((item) => item.label === label) ??
      SEED_PEERS.find((item) => item.label === label);
    if (peer) {
      return { lat: peer.lat, lng: peer.lng };
    }
    if (label === 'Cell Tower Uplink' && tower) {
      return { lat: tower.lat, lng: tower.lng };
    }
    const named = CELL_TOWERS.find((item) => label.includes(item.name));
    if (named) {
      return { lat: named.lat, lng: named.lng };
    }
    return origin;
  });
}

const styles = StyleSheet.create({
  map: {
    flex: 1,
    backgroundColor: '#EDF4FA',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: LINE,
    overflow: 'hidden',
  },
  gridH: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: 1,
    backgroundColor: '#DCE8F4',
  },
  gridV: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    width: 1,
    backgroundColor: '#DCE8F4',
  },
  floodZone: {
    position: 'absolute',
    borderRadius: 28,
    backgroundColor: 'rgba(59, 130, 246, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(37, 99, 235, 0.28)',
    borderStyle: 'dashed',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  floodLabel: {
    fontSize: 10,
    fontWeight: '700',
    color: '#1D4ED8',
    opacity: 0.85,
  },
  road: {
    position: 'absolute',
    height: 4,
    backgroundColor: 'rgba(255, 255, 255, 0.85)',
    borderRadius: 2,
  },
  towerRing: {
    position: 'absolute',
    borderRadius: 999,
    borderWidth: 1.5,
  },
  pinWrap: {
    position: 'absolute',
    width: 72,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'flex-start',
  },
  towerPin: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    borderColor: SURFACE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pinGlyph: {
    fontSize: 10,
    fontWeight: '800',
    color: SURFACE,
  },
  pinLabel: {
    marginTop: 2,
    fontSize: 10,
    fontWeight: '700',
    color: INK,
    backgroundColor: 'rgba(255,255,255,0.92)',
    overflow: 'hidden',
    borderRadius: 4,
    paddingHorizontal: 4,
    paddingVertical: 1,
  },
  shield: {
    minWidth: 40,
    height: 20,
    borderRadius: 6,
    backgroundColor: SAFE,
    borderWidth: 1.5,
    borderColor: SURFACE,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 5,
  },
  shieldOfficial: {
    minWidth: 44,
    height: 20,
    borderRadius: 6,
    backgroundColor: '#047857',
    borderWidth: 1.5,
    borderColor: SURFACE,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 5,
  },
  shieldText: {
    fontSize: 10,
    fontWeight: '800',
    color: SURFACE,
  },
  peerWrap: {
    position: 'absolute',
    width: 64,
    height: 64,
    alignItems: 'center',
  },
  peerDot: {
    marginTop: 14,
    width: 14,
    height: 14,
    borderRadius: 7,
    backgroundColor: ACCENT,
    borderWidth: 2,
    borderColor: SURFACE,
  },
  pulse: {
    position: 'absolute',
    top: 7,
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 2,
    borderColor: ACCENT,
  },
  sosDot: {
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: SOS,
    borderWidth: 2,
    borderColor: SURFACE,
  },
  sosAssigned: {
    backgroundColor: '#D97706',
  },
  sosLabel: {
    marginTop: 2,
    fontSize: 10,
    fontWeight: '800',
    color: SOS,
    backgroundColor: 'rgba(255,255,255,0.92)',
    borderRadius: 4,
    paddingHorizontal: 4,
  },
  userWrap: {
    position: 'absolute',
    width: 32,
    alignItems: 'center',
  },
  userDot: {
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: INK,
    borderWidth: 3,
    borderColor: SURFACE,
  },
  youTag: {
    marginTop: 2,
    fontSize: 9,
    fontWeight: '800',
    color: SURFACE,
    backgroundColor: INK,
    borderRadius: 4,
    overflow: 'hidden',
    paddingHorizontal: 4,
    paddingVertical: 1,
  },
  trailDot: {
    position: 'absolute',
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  zoomStack: {
    position: 'absolute',
    right: 8,
    top: 10,
    gap: 8,
  },
  zoomButton: {
    minWidth: 48,
    minHeight: 48,
    borderRadius: 12,
    backgroundColor: SURFACE,
    borderWidth: 1,
    borderColor: LINE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  zoomText: {
    fontSize: 20,
    fontWeight: '800',
    color: INK,
  },
  zoomReset: {
    fontSize: 14,
    fontWeight: '800',
    color: ACCENT,
  },
  pressed: {
    opacity: 0.88,
    transform: [{ scale: 0.97 }],
  },
  legend: {
    position: 'absolute',
    left: 8,
    bottom: 8,
    backgroundColor: 'rgba(255,255,255,0.94)',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: LINE,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  legendRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  legendDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  legendText: {
    fontSize: 11,
    fontWeight: '700',
    color: SLATE,
    marginRight: 4,
  },
  callout: {
    position: 'absolute',
    left: 8,
    right: 8,
    bottom: 8,
    minHeight: 48,
    backgroundColor: SURFACE,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: ACCENT,
    paddingHorizontal: 12,
    paddingVertical: 8,
    gap: 2,
  },
  calloutTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: INK,
  },
  calloutDetail: {
    fontSize: 15,
    color: SLATE,
  },
  calloutCoords: {
    fontFamily: MONO,
    fontSize: 12,
    color: ACCENT,
  },
});
