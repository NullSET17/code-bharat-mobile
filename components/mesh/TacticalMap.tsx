import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, StyleSheet, Text, View } from 'react-native';

import {
  CELL_TOWERS,
  RESCUE_CENTERS,
  SEED_PEERS,
  type GeoCoord,
  type MeshPeer,
} from '@/lib/mock-data';

import { boundsWidthMeters, nearestOperationalTower, projectToMap } from './geo';
import { ACCENT, INK, LINE, SAFE, SOS, SURFACE } from './theme';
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

  const project = (point: GeoCoord) => projectToMap(point, size.width, size.height);

  const ringScale = size.width > 0 ? size.width / boundsWidthMeters() : 0;

  const liveTrail = useMemo(
    () =>
      resolveTrail(routeLabels, sosOrigin ?? user, peers).map((point) => project(point)),
    // project depends on size; included via size fields
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [peers, routeLabels, size.height, size.width, sosOrigin, user]
  );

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
          {[0.25, 0.5, 0.75].map((ratio) => (
            <View
              key={`h-${ratio}`}
              style={[styles.gridH, { top: size.height * ratio }]}
            />
          ))}
          {[0.25, 0.5, 0.75].map((ratio) => (
            <View
              key={`v-${ratio}`}
              style={[styles.gridV, { left: size.width * ratio }]}
            />
          ))}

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
              <View
                key={`pin-${tower.id}`}
                style={[styles.pinWrap, { left: point.x - 16, top: point.y - 16 }]}
              >
                <View
                  style={[
                    styles.towerPin,
                    { backgroundColor: tower.operational ? ACCENT : '#94A3B8' },
                  ]}
                />
                <Text style={styles.pinLabel} numberOfLines={1}>
                  {tower.operational ? tower.name : `${tower.name} DARK`}
                </Text>
              </View>
            );
          })}

          {safeZones.map((zone) => {
            const point = project(zone);
            return (
              <View
                key={zone.id}
                style={[styles.pinWrap, { left: point.x - 18, top: point.y - 18 }]}
              >
                <View style={styles.shield}>
                  <Text style={styles.shieldText}>SAFE</Text>
                </View>
                <Text style={styles.pinLabel} numberOfLines={1}>
                  {zone.label}
                </Text>
              </View>
            );
          })}

          {RESCUE_CENTERS.map((site) => {
            const point = project(site);
            return (
              <View
                key={site.id}
                style={[styles.pinWrap, { left: point.x - 18, top: point.y - 18 }]}
              >
                <View style={styles.shieldOfficial}>
                  <Text style={styles.shieldText}>{site.agency}</Text>
                </View>
              </View>
            );
          })}

          {peers.map((peer) => {
            const point = project(peer);
            return (
              <View
                key={peer.id}
                style={[styles.peerWrap, { left: point.x - 22, top: point.y - 22 }]}
              >
                {pulsePeers ? <PulseRing /> : null}
                <View style={styles.peerDot} />
                <Text style={styles.pinLabel}>{peer.label}</Text>
              </View>
            );
          })}

          {commandPins.map((pin) => {
            const point = project(pin);
            return (
              <View
                key={pin.packet_id}
                style={[styles.pinWrap, { left: point.x - 10, top: point.y - 10 }]}
              >
                <View
                  style={[
                    styles.sosDot,
                    pin.status === 'RESCUE EN ROUTE' ? styles.sosAssigned : null,
                  ]}
                />
              </View>
            );
          })}

          {sosOrigin ? (
            <View
              style={[
                styles.pinWrap,
                {
                  left: project(sosOrigin).x - 11,
                  top: project(sosOrigin).y - 11,
                },
              ]}
            >
              <View style={styles.sosDot} />
              <Text style={styles.pinLabel}>SOS</Text>
            </View>
          ) : null}

          <View
            style={[
              styles.userWrap,
              { left: project(user).x - 11, top: project(user).y - 11 },
            ]}
          >
            <View style={styles.userDot} />
          </View>
        </>
      ) : null}

      <View style={styles.legend} pointerEvents="none">
        <Text style={styles.legendText}>CACHED FLOOD MAP</Text>
        <Text style={styles.legendText}>BLUE TOWER  GREEN SHELTER</Text>
      </View>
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
    for (let step = 1; step <= 5; step += 1) {
      const t = step / 6;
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
  const anim = useRef(new Animated.Value(0)).current;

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
    outputRange: [0.55, 1.7],
  });
  const opacity = anim.interpolate({
    inputRange: [0, 1],
    outputRange: [0.55, 0],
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
    backgroundColor: '#E8F2FB',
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
    backgroundColor: '#D5E4F2',
  },
  gridV: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    width: 1,
    backgroundColor: '#D5E4F2',
  },
  towerRing: {
    position: 'absolute',
    borderRadius: 999,
    borderWidth: 1.5,
    backgroundColor: 'rgba(37, 99, 235, 0.05)',
  },
  pinWrap: {
    position: 'absolute',
    width: 72,
    alignItems: 'center',
  },
  towerPin: {
    width: 14,
    height: 14,
    borderRadius: 7,
    borderWidth: 2,
    borderColor: SURFACE,
  },
  pinLabel: {
    marginTop: 2,
    fontSize: 10,
    fontWeight: '700',
    color: INK,
    backgroundColor: 'rgba(255,255,255,0.88)',
    overflow: 'hidden',
    borderRadius: 4,
    paddingHorizontal: 3,
  },
  shield: {
    minWidth: 36,
    height: 18,
    borderRadius: 4,
    backgroundColor: SAFE,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  shieldOfficial: {
    minWidth: 40,
    height: 18,
    borderRadius: 4,
    backgroundColor: '#047857',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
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
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: ACCENT,
    borderWidth: 2,
    borderColor: SURFACE,
  },
  pulse: {
    position: 'absolute',
    top: 6,
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 2,
    borderColor: ACCENT,
  },
  sosDot: {
    width: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: SOS,
    borderWidth: 2,
    borderColor: SURFACE,
  },
  sosAssigned: {
    backgroundColor: '#D97706',
  },
  userWrap: {
    position: 'absolute',
  },
  userDot: {
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: INK,
    borderWidth: 3,
    borderColor: SURFACE,
  },
  trailDot: {
    position: 'absolute',
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  legend: {
    position: 'absolute',
    left: 8,
    bottom: 8,
    backgroundColor: 'rgba(255,255,255,0.92)',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: LINE,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  legendText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#334155',
  },
});
