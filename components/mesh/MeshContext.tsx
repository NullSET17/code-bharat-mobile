import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

import {
  CELL_TOWERS,
  findMeshScenario,
  PEER_SAFE_ZONE,
  RESCUE_CENTERS,
  SEED_PEERS,
  USER_START,
  type GeoCoord,
  type MeshPeer,
} from '@/lib/mock-data';

import {
  buildRelayRoute,
  compassLabel,
  bearingDegrees,
  formatDistance,
  haversineMeters,
  isInsideOperationalTower,
  nearestOperationalTower,
  type RouteStop,
} from './geo';
import { triggerLightHaptic, triggerNoticeHaptic } from './haptics';
import {
  DistressPacketSchema,
  type CommandSurvivor,
  type DistressPacket,
  type MeshTelemetry,
  type NodeRole,
  type SafeMarker,
} from './types';

const AUTO_PULSE_MS = 12_000;
const WORK_MS = 680;

type BusyKind = 'scan' | 'sos' | 'relay' | 'dispatch' | 'scenario' | null;

type RetryAction =
  | { kind: 'sos' }
  | { kind: 'relay' }
  | { kind: 'dispatch'; packetId: string }
  | { kind: 'scenario'; sampleId: string }
  | null;

interface MeshContextValue {
  user: GeoCoord;
  peers: MeshPeer[];
  packets: DistressPacket[];
  safeZones: SafeMarker[];
  safeZoneActive: boolean;
  discovered: boolean;
  isBusy: boolean;
  busyKind: BusyKind;
  loadingStepIndex: number;
  errorMessage: string | null;
  telemetry: MeshTelemetry | null;
  commandFeed: CommandSurvivor[];
  route: RouteStop[];
  nearestTowerLabel: string;
  nearestTowerDistance: string;
  nearestTowerBearing: string;
  role: NodeRole;
  nextHopLabel: string;
  gatewayCount: number;
  towers: typeof CELL_TOWERS;
  rescues: typeof RESCUE_CENTERS;
  broadcastSos: () => void;
  toggleSafeZone: () => void;
  relayPulse: () => void;
  dispatchRescue: (packetId: string) => void;
  applyScenario: (sampleId: string) => void;
  retryLast: () => void;
  dismissError: () => void;
}

const MeshContext = createContext<MeshContextValue | null>(null);

function createPacketId(prefix: string): string {
  const stamp = Date.now().toString(36);
  const noise = Math.random().toString(36).slice(2, 6);
  return `${prefix}-${stamp}-${noise}`;
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

async function haptic(type: 'tap' | 'chip' | 'success' | 'warn'): Promise<void> {
  if (type === 'success') {
    await triggerNoticeHaptic('success');
    return;
  }
  if (type === 'warn') {
    await triggerNoticeHaptic('warning');
    return;
  }
  await triggerLightHaptic();
}

function deriveRole(
  user: GeoCoord,
  packets: readonly DistressPacket[]
): NodeRole {
  if (isInsideOperationalTower(user)) {
    return 'Tower Gateway';
  }
  const ownDistress = packets.some(
    (packet) =>
      packet.kind === 'SOS' && packet.delivery === 'Relaying Offline'
  );
  if (ownDistress) {
    return 'Distress Node';
  }
  return 'Relay Node';
}

export function MeshProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<GeoCoord>(USER_START);
  const [peers, setPeers] = useState<MeshPeer[]>([]);
  const [packets, setPackets] = useState<DistressPacket[]>([]);
  const [safeZones, setSafeZones] = useState<SafeMarker[]>([]);
  const [safeZoneActive, setSafeZoneActive] = useState(false);
  const [discovered, setDiscovered] = useState(false);
  const [isBusy, setIsBusy] = useState(false);
  const [busyKind, setBusyKind] = useState<BusyKind>(null);
  const [loadingStepIndex, setLoadingStepIndex] = useState(0);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [telemetry, setTelemetry] = useState<MeshTelemetry | null>(null);
  const [commandFeed, setCommandFeed] = useState<CommandSurvivor[]>([]);

  const busyRef = useRef(false);
  const userRef = useRef(user);
  const peersRef = useRef(peers);
  const packetsRef = useRef(packets);
  const safeRef = useRef(safeZones);
  const retryTargetRef = useRef<RetryAction>(null);

  useEffect(() => {
    userRef.current = user;
  }, [user]);
  useEffect(() => {
    peersRef.current = peers;
  }, [peers]);
  useEffect(() => {
    packetsRef.current = packets;
  }, [packets]);
  useEffect(() => {
    safeRef.current = safeZones;
  }, [safeZones]);

  useEffect(() => {
    if (!isBusy) {
      return;
    }
    const timer = setInterval(() => {
      setLoadingStepIndex((prev) => (prev + 1) % 3);
    }, 220);
    return () => {
      clearInterval(timer);
    };
  }, [isBusy]);

  const finishTelemetry = useCallback(
    (started: number, confidence: number, action: string, uplinkMs?: number) => {
      const origin = userRef.current;
      const liveRoute = buildRelayRoute(origin, peersRef.current);
      const hopTotal = Math.max(1, liveRoute.length - 1);
      const latestHop = packetsRef.current[0]?.hop_count ?? 0;
      const tower = nearestOperationalTower(origin);
      const dist = tower ? formatDistance(haversineMeters(origin, tower)) : '--';
      const dir = tower ? compassLabel(bearingDegrees(origin, tower)) : '';
      setTelemetry({
        latencyMs: Math.max(1, Date.now() - started),
        confidence,
        source: 'OFFLINE-MESH',
        action,
        hopSummary: `${latestHop}/${hopTotal}`,
        towerSummary: `${dist} ${dir}`.trim(),
        uplinkMs,
      });
    },
    []
  );

  const lock = useCallback((kind: BusyKind) => {
    busyRef.current = true;
    setLoadingStepIndex(0);
    setIsBusy(true);
    setBusyKind(kind);
    setErrorMessage(null);
  }, []);

  const unlock = useCallback(() => {
    busyRef.current = false;
    setIsBusy(false);
    setBusyKind(null);
    setLoadingStepIndex(0);
  }, []);

  const ingestPackets = useCallback((incoming: readonly DistressPacket[]) => {
    const uploaded = incoming.filter(
      (packet) => packet.delivery === 'Uploaded to Rescue HQ' && packet.kind === 'SOS'
    );
    if (uploaded.length === 0) {
      return 0;
    }
    let added = 0;
    setCommandFeed((prev) => {
      const seen = new Set(prev.map((row) => row.packet_id));
      const next = [...prev];
      uploaded.forEach((packet) => {
        if (seen.has(packet.packet_id)) {
          return;
        }
        seen.add(packet.packet_id);
        added += 1;
        next.push({
          packet_id: packet.packet_id,
          lat: packet.lat,
          lng: packet.lng,
          timestamp: packet.timestamp,
          hop_count: packet.hop_count,
          status: packet.status,
          dispatchAt: packet.dispatchAt,
          routeLabels: packet.routeLabels,
        });
      });
      return next;
    });
    return added;
  }, []);

  const applyRelay = useCallback(
    (manual: boolean): { ok: boolean; message?: string; uploaded: number } => {
      const origin = userRef.current;
      const livePeers = peersRef.current;
      const tower = nearestOperationalTower(origin);
      if (!tower) {
        return {
          ok: false,
          message: 'Tower Uplink Unreachable — Holding Packets in Offline Queue',
          uploaded: 0,
        };
      }
      if (livePeers.length === 0 && !isInsideOperationalTower(origin)) {
        return {
          ok: false,
          message: 'BLE Peer Scan Timeout — Using Cached Mesh Topology',
          uploaded: 0,
        };
      }

      const inside = isInsideOperationalTower(origin);
      const route = buildRelayRoute(origin, livePeers);
      const hopCap = Math.max(1, route.length - 1);
      let uploaded = 0;
      const nextPackets = packetsRef.current.map((packet) => {
        if (packet.delivery === 'Uploaded to Rescue HQ') {
          return packet;
        }
        const hopCount = Math.min(hopCap, packet.hop_count + 1);
        const currentStop = route[hopCount];
        const reachedGateway =
          inside ||
          (currentStop != null &&
            (currentStop.kind === 'tower' || isInsideOperationalTower(currentStop)));
        const advanced: DistressPacket = {
          ...packet,
          hop_count: hopCount,
          routeLabels: route.map((stop) => stop.label),
          delivery: reachedGateway ? 'Uploaded to Rescue HQ' : 'Relaying Offline',
        };
        if (reachedGateway) {
          uploaded += 1;
        }
        return advanced;
      });

      setPackets(nextPackets);
      packetsRef.current = nextPackets;
      if (uploaded > 0) {
        ingestPackets(nextPackets);
      }
      if (manual) {
        finishTelemetry(
          Date.now(),
          uploaded > 0 ? 0.97 : 0.9,
          uploaded > 0 ? 'TOWER UPLINK' : 'RELAY PULSE',
          uploaded > 0 ? 42 : undefined
        );
      }
      return { ok: true, uploaded };
    },
    [finishTelemetry, ingestPackets]
  );

  useEffect(() => {
    if (!discovered) {
      return;
    }
    const timer = setInterval(() => {
      if (busyRef.current) {
        return;
      }
      const pending = packetsRef.current.some(
        (packet) => packet.delivery === 'Relaying Offline'
      );
      if (!pending) {
        return;
      }
      const started = Date.now();
      const outcome = applyRelay(false);
      if (outcome.ok) {
        finishTelemetry(
          started,
          isInsideOperationalTower(userRef.current) ? 0.97 : 0.88,
          outcome.uploaded > 0 ? 'TOWER UPLINK' : 'AUTO PULSE',
          outcome.uploaded > 0 ? 38 : undefined
        );
      }
    }, AUTO_PULSE_MS);
    return () => {
      clearInterval(timer);
    };
  }, [applyRelay, discovered, finishTelemetry]);

  const broadcastSos = useCallback(() => {
    if (busyRef.current) {
      return;
    }
    retryTargetRef.current = { kind: 'sos' };
    lock('sos');
    void haptic('tap');
    const started = Date.now();
    void wait(WORK_MS).then(() => {
      const livePeers = peersRef.current.length > 0 ? peersRef.current : [...SEED_PEERS];
      setPeers(livePeers);
      peersRef.current = livePeers;
      setDiscovered(true);

      const origin = userRef.current;
      const route = buildRelayRoute(origin, livePeers);
      const draft = {
        packet_id: createPacketId('sos'),
        kind: 'SOS' as const,
        lat: origin.lat,
        lng: origin.lng,
        timestamp: new Date().toISOString(),
        hop_count: 0,
        status: 'UNASSIGNED' as const,
        delivery: 'Relaying Offline' as const,
        routeLabels: route.map((stop) => stop.label),
      };

      try {
        const parsed = DistressPacketSchema.parse(draft);
        setPackets((prev) => {
          const next = [parsed, ...prev];
          packetsRef.current = next;
          return next;
        });
        finishTelemetry(started, 0.93, 'SOS QUEUED');
        void haptic('success');
      } catch {
        setErrorMessage('Distress packet failed local validation. Tap Retry.');
        void haptic('warn');
      } finally {
        unlock();
      }
    });
  }, [finishTelemetry, lock, unlock]);

  const toggleSafeZone = useCallback(() => {
    if (busyRef.current) {
      return;
    }
    void haptic('chip');
    const nextActive = !safeZoneActive;
    setSafeZoneActive(nextActive);
    if (!nextActive) {
      setSafeZones((prev) => prev.filter((zone) => zone.source !== 'self'));
      return;
    }

    const origin = userRef.current;
    const marker: SafeMarker = {
      id: 'safe-self',
      label: 'My Safe Zone',
      lat: origin.lat,
      lng: origin.lng,
      source: 'self',
    };
    setSafeZones((prev) => [marker, ...prev.filter((zone) => zone.source !== 'self')]);

    const draft = {
      packet_id: createPacketId('safe'),
      kind: 'SAFE_ZONE' as const,
      lat: origin.lat,
      lng: origin.lng,
      timestamp: new Date().toISOString(),
      hop_count: 0,
      status: 'UNASSIGNED' as const,
      delivery: 'Relaying Offline' as const,
      routeLabels: ['You', 'Nearby Peers'],
    };
    try {
      const parsed = DistressPacketSchema.parse(draft);
      setPackets((prev) => {
        const next = [parsed, ...prev];
        packetsRef.current = next;
        return next;
      });
      setDiscovered(true);
      if (peersRef.current.length === 0) {
        setPeers([...SEED_PEERS]);
        peersRef.current = [...SEED_PEERS];
      }
      finishTelemetry(Date.now(), 0.95, 'SAFE BEACON');
      void haptic('success');
    } catch {
      setErrorMessage('Safe-zone beacon failed local validation. Tap Retry.');
    }
  }, [finishTelemetry, safeZoneActive]);

  const relayPulse = useCallback(() => {
    if (busyRef.current) {
      return;
    }
    retryTargetRef.current = { kind: 'relay' };
    lock('relay');
    void haptic('tap');
    const started = Date.now();
    void wait(WORK_MS).then(() => {
      const outcome = applyRelay(false);
      if (!outcome.ok) {
        setErrorMessage(
          outcome.message ?? 'Tower Uplink Unreachable — Holding Packets in Offline Queue'
        );
        void haptic('warn');
      } else {
        const uplinked = outcome.uploaded > 0 || isInsideOperationalTower(userRef.current);
        finishTelemetry(
          started,
          uplinked ? 0.97 : 0.91,
          uplinked ? 'TOWER UPLINK' : 'RELAY PULSE',
          uplinked ? 42 : undefined
        );
        void haptic('success');
      }
      unlock();
    });
  }, [applyRelay, finishTelemetry, lock, unlock]);

  const dispatchRescue = useCallback(
    (packetId: string) => {
      if (busyRef.current) {
        return;
      }
      const target = commandFeed.find((row) => row.packet_id === packetId);
      if (!target || target.status === 'RESCUE EN ROUTE') {
        return;
      }
      retryTargetRef.current = { kind: 'dispatch', packetId };
      lock('dispatch');
      void haptic('tap');
      const started = Date.now();
      void wait(WORK_MS).then(() => {
        const stamp = new Date().toISOString();
        setCommandFeed((prev) =>
          prev.map((row) =>
            row.packet_id === packetId
              ? { ...row, status: 'RESCUE EN ROUTE', dispatchAt: stamp }
              : row
          )
        );
        setPackets((prev) =>
          prev.map((packet) =>
            packet.packet_id === packetId
              ? { ...packet, status: 'RESCUE EN ROUTE', dispatchAt: stamp }
              : packet
          )
        );
        finishTelemetry(started, 0.98, 'DISPATCH');
        void haptic('success');
        unlock();
      });
    },
    [commandFeed, finishTelemetry, lock, unlock]
  );

  const applyScenario = useCallback(
    (sampleId: string) => {
      if (busyRef.current) {
        return;
      }
      const scenario = findMeshScenario(sampleId);
      if (!scenario) {
        setErrorMessage('That demo sample is not available offline.');
        return;
      }
      retryTargetRef.current = { kind: 'scenario', sampleId };
      lock('scenario');
      void haptic('chip');
      const started = Date.now();
      void wait(WORK_MS).then(() => {
        try {
          setUser(scenario.user);
          userRef.current = scenario.user;
          const nextPeers = scenario.discoverPeers ? [...SEED_PEERS] : [];
          setPeers(nextPeers);
          peersRef.current = nextPeers;
          setDiscovered(scenario.discoverPeers);
          setSafeZoneActive(scenario.safeZoneSelf);

          const zones: SafeMarker[] = [];
          if (scenario.safeZoneSelf) {
            zones.push({
              id: 'safe-self',
              label: 'My Safe Zone',
              lat: scenario.user.lat,
              lng: scenario.user.lng,
              source: 'self',
            });
          }
          if (scenario.peerSafeZone) {
            zones.push({
              id: PEER_SAFE_ZONE.id,
              label: PEER_SAFE_ZONE.label,
              lat: PEER_SAFE_ZONE.lat,
              lng: PEER_SAFE_ZONE.lng,
              source: 'peer',
            });
          }
          setSafeZones(zones);
          safeRef.current = zones;

          let nextPackets = packetsRef.current;
          if (scenario.seedPackets && scenario.seedPackets.length > 0) {
            const seenIds = new Set(nextPackets.map((packet) => packet.packet_id));
            const routeLabels = buildRelayRoute(scenario.user, nextPeers).map(
              (stop) => stop.label
            );
            const seeded = scenario.seedPackets
              .filter((spec) => !seenIds.has(spec.packet_id))
              .map((spec) =>
                DistressPacketSchema.parse({
                  packet_id: spec.packet_id,
                  kind: spec.kind,
                  lat: spec.lat,
                  lng: spec.lng,
                  timestamp: new Date(Date.now() - spec.minutesAgo * 60_000).toISOString(),
                  hop_count: spec.hop_count,
                  status: spec.status,
                  delivery: spec.delivery,
                  dispatchAt:
                    spec.dispatchMinutesAgo != null
                      ? new Date(
                          Date.now() - spec.dispatchMinutesAgo * 60_000
                        ).toISOString()
                      : undefined,
                  routeLabels: spec.routeLabels ?? routeLabels,
                })
              );
            nextPackets = [...seeded, ...nextPackets];
          }

          if (scenario.seedSos) {
            const route = buildRelayRoute(scenario.user, nextPeers);
            const draft = DistressPacketSchema.parse({
              packet_id: createPacketId('sos'),
              kind: 'SOS',
              lat: scenario.user.lat,
              lng: scenario.user.lng,
              timestamp: new Date().toISOString(),
              hop_count: 1,
              status: 'UNASSIGNED',
              delivery: 'Relaying Offline',
              routeLabels: route.map((stop) => stop.label),
            });
            const alreadyQueued = nextPackets.some(
              (packet) => packet.kind === 'SOS' && packet.delivery === 'Relaying Offline'
            );
            if (!alreadyQueued) {
              nextPackets = [draft, ...nextPackets];
            }
          }

          if (scenario.safeZoneSelf) {
            const hasSafe = nextPackets.some(
              (packet) => packet.kind === 'SAFE_ZONE' && packet.delivery === 'Relaying Offline'
            );
            if (!hasSafe) {
              const safePacket = DistressPacketSchema.parse({
                packet_id: createPacketId('safe'),
                kind: 'SAFE_ZONE',
                lat: scenario.user.lat,
                lng: scenario.user.lng,
                timestamp: new Date().toISOString(),
                hop_count: 0,
                status: 'UNASSIGNED',
                delivery: 'Relaying Offline',
                routeLabels: ['You', 'Nearby Peers'],
              });
              nextPackets = [safePacket, ...nextPackets];
            }
          }

          if (scenario.becomeGateway) {
            nextPackets = nextPackets.map((packet) =>
              packet.delivery === 'Relaying Offline'
                ? {
                    ...packet,
                    hop_count: packet.hop_count + 1,
                    delivery: 'Uploaded to Rescue HQ' as const,
                  }
                : packet
            );
          }

          packetsRef.current = nextPackets;
          setPackets(nextPackets);
          ingestPackets(nextPackets);

          finishTelemetry(
            started,
            0.96,
            scenario.becomeGateway ? 'GATEWAY SAMPLE' : 'DEMO SAMPLE',
            scenario.becomeGateway ? 42 : undefined
          );
          void haptic('success');
        } catch {
          setErrorMessage('Demo sample could not be applied. Tap Retry.');
          void haptic('warn');
        } finally {
          unlock();
        }
      });
    },
    [finishTelemetry, ingestPackets, lock, unlock]
  );

  const retryLast = useCallback(() => {
    if (busyRef.current) {
      return;
    }
    const target = retryTargetRef.current;
    if (!target) {
      setErrorMessage(null);
      return;
    }
    if (target.kind === 'sos') {
      broadcastSos();
      return;
    }
    if (target.kind === 'relay') {
      if (peersRef.current.length === 0) {
        const cached = [...SEED_PEERS];
        peersRef.current = cached;
        setPeers(cached);
        setDiscovered(true);
      }
      relayPulse();
      return;
    }
    if (target.kind === 'dispatch') {
      dispatchRescue(target.packetId);
      return;
    }
    applyScenario(target.sampleId);
  }, [applyScenario, broadcastSos, dispatchRescue, relayPulse]);

  const dismissError = useCallback(() => {
    setErrorMessage(null);
  }, []);

  const route = useMemo(() => buildRelayRoute(user, peers), [peers, user]);

  const tower = nearestOperationalTower(user);
  const nearestTowerLabel = tower?.name ?? 'No live tower';
  const nearestTowerDistance = tower
    ? formatDistance(haversineMeters(user, tower))
    : '--';
  const nearestTowerBearing = tower
    ? compassLabel(bearingDegrees(user, tower))
    : '--';

  const nextHop =
    route.find((stop) => stop.kind === 'peer') ??
    route.find((stop) => stop.kind === 'tower');
  const nextHopLabel = nextHop?.label ?? 'Awaiting peers';

  const gatewayCount = useMemo(() => {
    const nodes: GeoCoord[] = [user, ...peers];
    return nodes.filter((node) => isInsideOperationalTower(node)).length;
  }, [peers, user]);

  const value = useMemo<MeshContextValue>(
    () => ({
      user,
      peers,
      packets,
      safeZones,
      safeZoneActive,
      discovered,
      isBusy,
      busyKind,
      loadingStepIndex,
      errorMessage,
      telemetry,
      commandFeed,
      route,
      nearestTowerLabel,
      nearestTowerDistance,
      nearestTowerBearing,
      role: deriveRole(user, packets),
      nextHopLabel,
      gatewayCount,
      towers: CELL_TOWERS,
      rescues: RESCUE_CENTERS,
      broadcastSos,
      toggleSafeZone,
      relayPulse,
      dispatchRescue,
      applyScenario,
      retryLast,
      dismissError,
    }),
    [
      applyScenario,
      broadcastSos,
      busyKind,
      commandFeed,
      discovered,
      dismissError,
      dispatchRescue,
      errorMessage,
      gatewayCount,
      isBusy,
      loadingStepIndex,
      nearestTowerBearing,
      nearestTowerDistance,
      nearestTowerLabel,
      nextHopLabel,
      packets,
      peers,
      relayPulse,
      retryLast,
      route,
      safeZoneActive,
      safeZones,
      telemetry,
      toggleSafeZone,
      user,
    ]
  );

  return <MeshContext.Provider value={value}>{children}</MeshContext.Provider>;
}

export function useMesh(): MeshContextValue {
  const value = useContext(MeshContext);
  if (!value) {
    throw new Error('Mesh screens must render inside MeshProvider.');
  }
  return value;
}
