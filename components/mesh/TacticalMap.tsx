import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  PanResponder,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';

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
import {
  ACCENT,
  GLASS_STRONG,
  INK,
  LINE,
  LINE_STRONG,
  MAP_WASH,
  MONO,
  MUTED,
  SAFE,
  SLATE,
  SOS,
  WARN,
} from './theme';
import type { CommandSurvivor, SafeMarker } from './types';

interface TacticalMapProps {
  user: GeoCoord;
  peers: readonly MeshPeer[];
  safeZones: readonly SafeMarker[];
  sosOrigin: GeoCoord | null;
  routeLabels: readonly string[];
  commandPins: readonly CommandSurvivor[];
  pulsePeers: boolean;
  fullBleed?: boolean;
  popupBottomOffset?: number;
}

interface Size {
  width: number;
  height: number;
}

interface Offset {
  x: number;
  y: number;
}

interface SelectedFeature {
  title: string;
  detail: string;
  coords: string;
  accentColor: string;
}

export function TacticalMap({
  user,
  peers,
  safeZones,
  sosOrigin,
  routeLabels,
  commandPins,
  pulsePeers,
  fullBleed = false,
  popupBottomOffset = 12,
}: TacticalMapProps) {
  const [size, setSize] = useState<Size>({ width: 0, height: 0 });
  const [zoom, setZoom] = useState<number>(1);
  const [panOffset, setPanOffset] = useState<Offset>({ x: 0, y: 0 });
  const [selected, setSelected] = useState<SelectedFeature | null>(null);

  const panStartRef = useRef<Offset>({ x: 0, y: 0 });
  const panCurrentRef = useRef<Offset>({ x: 0, y: 0 });
  panCurrentRef.current = panOffset;

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_evt, gesture) =>
          Math.abs(gesture.dx) > 6 || Math.abs(gesture.dy) > 6,
        onPanResponderGrant: () => {
          panStartRef.current = panCurrentRef.current;
        },
        onPanResponderMove: (_evt, gesture) => {
          const maxShift = 180;
          setPanOffset({
            x: Math.max(-maxShift, Math.min(maxShift, panStartRef.current.x + gesture.dx)),
            y: Math.max(-maxShift, Math.min(maxShift, panStartRef.current.y + gesture.dy)),
          });
        },
      }),
    []
  );

  const center = zoom > 1 ? user : undefined;
  const applyPan = (pt: { x: number; y: number }) => ({
    x: pt.x + panOffset.x,
    y: pt.y + panOffset.y,
  });

  const project = (point: GeoCoord) =>
    applyPan(projectToMap(point, size.width, size.height, center, zoom));
  const projectRaw = (point: GeoCoord) =>
    applyPan(projectUnclamped(point, size.width, size.height, center, zoom));

  const ringScale = size.width > 0 ? size.width / boundsWidthMeters(zoom) : 0;

  const liveTrail = useMemo(
    () =>
      resolveTrail(routeLabels, sosOrigin ?? user, peers).map((point) => {
        const projected = projectToMap(point, size.width, size.height, center, zoom);
        return { x: projected.x + panOffset.x, y: projected.y + panOffset.y };
      }),
    [center, panOffset.x, panOffset.y, peers, routeLabels, size.height, size.width, sosOrigin, user, zoom]
  );

  const inspectPoint = (
    title: string,
    badge: string,
    point: GeoCoord,
    accentColor: string
  ) => {
    void triggerLightHaptic();
    const dist = formatDistance(haversineMeters(user, point));
    const dir = compassLabel(bearingDegrees(user, point));
    setSelected({
      title,
      detail: `${badge} · ${dist} ${dir}`,
      coords: formatGps(point),
      accentColor,
    });
  };

  const adjustZoom = (delta: number) => {
    void triggerLightHaptic();
    if (delta === 0) {
      setZoom(1);
      setPanOffset({ x: 0, y: 0 });
      return;
    }
    setZoom((prev) =>
      Math.min(3.0, Math.max(1, Number((prev + delta).toFixed(1))))
    );
  };

  const isPannedOrZoomed = zoom > 1 || panOffset.x !== 0 || panOffset.y !== 0;

  return (
    <View
      {...panResponder.panHandlers}
      style={[styles.map, fullBleed ? styles.mapFullBleed : null]}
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
              />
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
                    top: midY - 1.5,
                    transform: [{ rotate: `${angle}deg` }],
                  },
                ]}
              />
            );
          })}

          {/* Subtle Cell Tower Rings: weight 1, dashed, 0.35 border opacity, 0.04 fill */}
          {CELL_TOWERS.map((tower) => {
            const point = project(tower);
            const diameter = Math.max(40, tower.radiusM * 2 * ringScale);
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
                    borderColor: tower.operational
                      ? 'rgba(6, 182, 212, 0.35)'
                      : 'rgba(148, 163, 184, 0.2)',
                    backgroundColor: tower.operational
                      ? 'rgba(6, 182, 212, 0.04)'
                      : 'rgba(148, 163, 184, 0.02)',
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
            return <TrailDots key={`trail-${pin.packet_id}`} points={trail} color={WARN} />;
          })}

          {/* Cell Tower Vector Dots (no bulky permanent labels) */}
          {CELL_TOWERS.map((tower) => {
            const point = project(tower);
            const color = tower.operational ? ACCENT : '#64748B';
            return (
              <Pressable
                key={`pin-${tower.id}`}
                accessibilityRole="button"
                accessibilityLabel={tower.name}
                onPress={() =>
                  inspectPoint(
                    tower.name,
                    tower.operational
                      ? `Cell Tower · ${tower.radiusM}m range`
                      : 'Tower Dark / Offline',
                    tower,
                    color
                  )
                }
                style={({ pressed }) => [
                  styles.hitTarget,
                  { left: point.x - 24, top: point.y - 24 },
                  pressed ? styles.pressed : null,
                ]}
              >
                <View style={[styles.halo, { backgroundColor: tower.operational ? 'rgba(6, 182, 212, 0.22)' : 'rgba(100, 116, 139, 0.18)' }]}>
                  <View style={[styles.towerDot, { backgroundColor: color }]} />
                </View>
              </Pressable>
            );
          })}

          {/* Official Rescue Center Vector Markers */}
          {RESCUE_CENTERS.map((site) => {
            const point = project(site);
            return (
              <Pressable
                key={site.id}
                accessibilityRole="button"
                accessibilityLabel={site.name}
                onPress={() =>
                  inspectPoint(site.name, `${site.agency} Rescue Center`, site, SAFE)
                }
                style={({ pressed }) => [
                  styles.hitTarget,
                  { left: point.x - 24, top: point.y - 24 },
                  pressed ? styles.pressed : null,
                ]}
              >
                <View style={[styles.halo, { backgroundColor: 'rgba(16, 185, 129, 0.22)' }]}>
                  <View style={styles.rescueMarker} />
                </View>
              </Pressable>
            );
          })}

          {/* Community & Self Safe-Zone Vector Dots */}
          {safeZones.map((zone) => {
            const point = project(zone);
            return (
              <Pressable
                key={zone.id}
                accessibilityRole="button"
                accessibilityLabel={zone.label}
                onPress={() =>
                  inspectPoint(
                    zone.label,
                    zone.source === 'self' ? 'Your Safe Beacon' : 'Peer Safe Beacon',
                    zone,
                    SAFE
                  )
                }
                style={({ pressed }) => [
                  styles.hitTarget,
                  { left: point.x - 24, top: point.y - 24 },
                  pressed ? styles.pressed : null,
                ]}
              >
                <View style={[styles.halo, { backgroundColor: 'rgba(16, 185, 129, 0.24)' }]}>
                  <View style={styles.safeDot} />
                </View>
              </Pressable>
            );
          })}

          {/* Local Peer Vector Dots */}
          {peers.map((peer) => {
            const point = project(peer);
            return (
              <Pressable
                key={peer.id}
                accessibilityRole="button"
                accessibilityLabel={peer.label}
                onPress={() =>
                  inspectPoint(
                    peer.label,
                    `Mesh Peer · ${peer.rssi} dBm`,
                    peer,
                    ACCENT
                  )
                }
                style={({ pressed }) => [
                  styles.hitTarget,
                  { left: point.x - 24, top: point.y - 24 },
                  pressed ? styles.pressed : null,
                ]}
              >
                {pulsePeers ? <PulseRing color={ACCENT} /> : null}
                <View style={styles.peerDot} />
              </Pressable>
            );
          })}

          {/* Command SOS Pins */}
          {commandPins.map((pin) => {
            const point = project(pin);
            const assigned = pin.status === 'RESCUE EN ROUTE';
            const color = assigned ? WARN : SOS;
            return (
              <Pressable
                key={pin.packet_id}
                accessibilityRole="button"
                accessibilityLabel={`SOS ${pin.packet_id}`}
                onPress={() =>
                  inspectPoint(
                    `SOS · ${pin.status}`,
                    `${pin.hop_count} mesh hops · ${pin.packet_id.slice(0, 12)}`,
                    pin,
                    color
                  )
                }
                style={({ pressed }) => [
                  styles.hitTarget,
                  { left: point.x - 24, top: point.y - 24 },
                  pressed ? styles.pressed : null,
                ]}
              >
                {!assigned ? <PulseRing color={SOS} /> : null}
                <View style={[styles.sosDot, { backgroundColor: color }]} />
              </Pressable>
            );
          })}

          {/* Active Local SOS Origin Dot */}
          {sosOrigin ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Your SOS Distress Beacon"
              onPress={() =>
                inspectPoint(
                  'SOS Distress Beacon',
                  'Active local emergency broadcast',
                  sosOrigin,
                  SOS
                )
              }
              style={({ pressed }) => [
                styles.hitTarget,
                { left: project(sosOrigin).x - 24, top: project(sosOrigin).y - 24 },
                pressed ? styles.pressed : null,
              ]}
            >
              <PulseRing color={SOS} />
              <View style={styles.sosDot} />
            </Pressable>
          ) : null}

          {/* User Node Indicator */}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Your current GPS position"
            onPress={() =>
              inspectPoint('Your Device', 'Local mesh origin', user, INK)
            }
            style={({ pressed }) => [
              styles.hitTarget,
              { left: project(user).x - 24, top: project(user).y - 24 },
              pressed ? styles.pressed : null,
            ]}
          >
            <View style={styles.userDot} />
          </Pressable>
        </>
      ) : null}

      {/* Minimal Top-Right Zoom Controls */}
      <View style={styles.zoomStack}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Zoom in map"
          hitSlop={4}
          onPress={() => adjustZoom(0.5)}
          style={({ pressed }) => [styles.zoomButton, pressed ? styles.pressed : null]}
        >
          <Text style={styles.zoomText}>+</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Zoom out map"
          hitSlop={4}
          onPress={() => adjustZoom(-0.5)}
          style={({ pressed }) => [styles.zoomButton, pressed ? styles.pressed : null]}
        >
          <Text style={styles.zoomText}>-</Text>
        </Pressable>
        {isPannedOrZoomed ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Reset map zoom and pan"
            hitSlop={4}
            onPress={() => adjustZoom(0)}
            style={({ pressed }) => [styles.zoomButton, pressed ? styles.pressed : null]}
          >
            <Text style={styles.zoomReset}>1x</Text>
          </Pressable>
        ) : null}
      </View>

      {/* Sleek Dark Glass Popup Shown Only When Clicked */}
      {selected ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Dismiss pin details"
          hitSlop={4}
          onPress={() => {
            void triggerLightHaptic();
            setSelected(null);
          }}
          style={({ pressed }) => [
            styles.callout,
            {
              bottom: popupBottomOffset,
              borderColor: selected.accentColor,
            },
            Platform.OS === 'web'
              ? ({ backdropFilter: 'blur(12px)' } as Record<string, unknown>)
              : null,
            pressed ? styles.pressed : null,
          ]}
        >
          <View style={styles.calloutHeader}>
            <View
              style={[styles.calloutDot, { backgroundColor: selected.accentColor }]}
            />
            <Text style={styles.calloutTitle} numberOfLines={1}>
              {selected.title}
            </Text>
          </View>
          <Text style={styles.calloutDetail}>{selected.detail}</Text>
          <Text style={styles.calloutCoords}>
            {selected.coords} · Tap to dismiss
          </Text>
        </Pressable>
      ) : null}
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
            { left: dot.x - 2.5, top: dot.y - 2.5, backgroundColor: color },
          ]}
        />
      ))}
    </>
  );
}

function PulseRing({ color }: { color: string }) {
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
    outputRange: [0.55, 1.9],
  });
  const opacity = anim.interpolate({
    inputRange: [0, 1],
    outputRange: [0.65, 0],
  });

  return (
    <Animated.View
      pointerEvents="none"
      style={[styles.pulse, { borderColor: color, opacity, transform: [{ scale }] }]}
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
    backgroundColor: MAP_WASH,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: LINE,
    overflow: 'hidden',
  },
  mapFullBleed: {
    borderRadius: 0,
    borderWidth: 0,
  },
  gridH: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: 1,
    backgroundColor: 'rgba(148, 163, 184, 0.07)',
  },
  gridV: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    width: 1,
    backgroundColor: 'rgba(148, 163, 184, 0.07)',
  },
  floodZone: {
    position: 'absolute',
    borderRadius: 28,
    backgroundColor: 'rgba(6, 182, 212, 0.06)',
    borderWidth: 1,
    borderColor: 'rgba(6, 182, 212, 0.18)',
    borderStyle: 'dashed',
  },
  road: {
    position: 'absolute',
    height: 3,
    backgroundColor: 'rgba(148, 163, 184, 0.2)',
    borderRadius: 2,
  },
  towerRing: {
    position: 'absolute',
    borderRadius: 999,
    borderWidth: 1,
    borderStyle: 'dashed',
  },
  hitTarget: {
    position: 'absolute',
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  halo: {
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  towerDot: {
    width: 16,
    height: 16,
    borderRadius: 8,
    borderWidth: 2,
    borderColor: INK,
  },
  rescueMarker: {
    width: 15,
    height: 15,
    borderRadius: 4,
    backgroundColor: SAFE,
    borderWidth: 2,
    borderColor: INK,
  },
  safeDot: {
    width: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: SAFE,
    borderWidth: 2,
    borderColor: INK,
  },
  peerDot: {
    width: 14,
    height: 14,
    borderRadius: 7,
    backgroundColor: ACCENT,
    borderWidth: 2,
    borderColor: MAP_WASH,
  },
  pulse: {
    position: 'absolute',
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 2,
  },
  sosDot: {
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: SOS,
    borderWidth: 2,
    borderColor: INK,
  },
  userDot: {
    width: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: ACCENT,
    borderWidth: 3,
    borderColor: INK,
  },
  trailDot: {
    position: 'absolute',
    width: 5,
    height: 5,
    borderRadius: 2.5,
  },
  zoomStack: {
    position: 'absolute',
    right: 12,
    top: 12,
    zIndex: 1000,
    gap: 8,
  },
  zoomButton: {
    minWidth: 48,
    minHeight: 48,
    borderRadius: 12,
    backgroundColor: GLASS_STRONG,
    borderWidth: 1,
    borderColor: LINE_STRONG,
    alignItems: 'center',
    justifyContent: 'center',
  },
  zoomText: {
    fontSize: 20,
    fontWeight: '700',
    color: INK,
  },
  zoomReset: {
    fontFamily: MONO,
    fontSize: 13,
    fontWeight: '800',
    color: ACCENT,
  },
  pressed: {
    opacity: 0.85,
    transform: [{ scale: 0.96 }],
  },
  callout: {
    position: 'absolute',
    left: 12,
    right: 12,
    zIndex: 950,
    minHeight: 48,
    backgroundColor: GLASS_STRONG,
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 10,
    gap: 3,
  },
  calloutHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  calloutDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  calloutTitle: {
    flex: 1,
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
    color: MUTED,
  },
});
