import type { AnalysisResult, DemoSample } from '@/types/api';

/**
 * Offline mesh theatre for Team NullSET.
 * All coordinates are pre-cached. Screens must not fetch tiles or tower data.
 * Sector: Brahmaputra floodplain, approximate Guwahati relief grid.
 */

export interface GeoCoord {
  lat: number;
  lng: number;
}

export interface CellTower extends GeoCoord {
  id: string;
  name: string;
  radiusM: number;
  operational: boolean;
}

export interface RescueCenter extends GeoCoord {
  id: string;
  name: string;
  agency: 'NDRF' | 'SDRF';
}

export interface MeshPeer extends GeoCoord {
  id: string;
  label: string;
  rssi: number;
}

export interface MapBounds {
  minLat: number;
  maxLat: number;
  minLng: number;
  maxLng: number;
}

export const MAP_BOUNDS: MapBounds = {
  minLat: 26.125,
  maxLat: 26.17,
  minLng: 91.705,
  maxLng: 91.77,
};

export const USER_START: GeoCoord = { lat: 26.145, lng: 91.742 };

/** Inside Tower Alpha's operational ring — used by the Gateway Uplink sample. */
export const USER_GATEWAY_FIX: GeoCoord = { lat: 26.1546, lng: 91.7492 };

export const CELL_TOWERS: readonly CellTower[] = [
  {
    id: 'tower-alpha',
    name: 'Tower Alpha',
    lat: 26.156,
    lng: 91.752,
    radiusM: 1100,
    operational: true,
  },
  {
    id: 'tower-bravo',
    name: 'Tower Bravo',
    lat: 26.132,
    lng: 91.748,
    radiusM: 1000,
    operational: false,
  },
  {
    id: 'tower-charlie',
    name: 'Tower Charlie',
    lat: 26.128,
    lng: 91.71,
    radiusM: 900,
    operational: true,
  },
];

export const RESCUE_CENTERS: readonly RescueCenter[] = [
  {
    id: 'ndrf-a',
    name: 'NDRF Team A',
    agency: 'NDRF',
    lat: 26.162,
    lng: 91.758,
  },
  {
    id: 'sdrf-camp',
    name: 'SDRF Camp',
    agency: 'SDRF',
    lat: 26.1335,
    lng: 91.7365,
  },
];

export const SEED_PEERS: readonly MeshPeer[] = [
  { id: 'peer-2', label: 'Peer #2', lat: 26.1476, lng: 91.7445, rssi: -62 },
  { id: 'peer-3', label: 'Peer #3', lat: 26.1532, lng: 91.7494, rssi: -71 },
  { id: 'peer-4', label: 'Peer #4', lat: 26.1405, lng: 91.7335, rssi: -78 },
];

export interface FloodPolygon {
  id: string;
  label: string;
  center: GeoCoord;
  widthM: number;
  heightM: number;
}

/** Pre-cached floodplain inundation bands rendered offline without tile requests. */
export const FLOOD_ZONES: readonly FloodPolygon[] = [
  {
    id: 'flood-south-bank',
    label: 'Brahmaputra Surge Zone',
    center: { lat: 26.1355, lng: 91.724 },
    widthM: 2800,
    heightM: 1400,
  },
  {
    id: 'flood-basin-east',
    label: 'Lowland Overflow',
    center: { lat: 26.1432, lng: 91.7585 },
    widthM: 1500,
    heightM: 1100,
  },
];

export interface CachedRoad {
  id: string;
  name: string;
  from: GeoCoord;
  to: GeoCoord;
}

/** Pre-cached arterial corridors for offline spatial orientation. */
export const CACHED_ROADS: readonly CachedRoad[] = [
  {
    id: 'road-gs',
    name: 'GS Relief Corridor',
    from: { lat: 26.128, lng: 91.732 },
    to: { lat: 26.164, lng: 91.756 },
  },
  {
    id: 'road-river',
    name: 'Riverfront Embankment',
    from: { lat: 26.136, lng: 91.709 },
    to: { lat: 26.156, lng: 91.762 },
  },
  {
    id: 'road-ridge',
    name: 'Ridge Link Rd',
    from: { lat: 26.159, lng: 91.716 },
    to: { lat: 26.134, lng: 91.763 },
  },
];

export const PEER_SAFE_ZONE: GeoCoord & { id: string; label: string } = {
  id: 'safe-ridge',
  label: 'Peer Safe Ridge',
  lat: 26.1368,
  lng: 91.7342,
};

export interface SeedPacketSpec {
  packet_id: string;
  kind: 'SOS' | 'SAFE_ZONE';
  lat: number;
  lng: number;
  hop_count: number;
  status: 'UNASSIGNED' | 'RESCUE EN ROUTE';
  delivery: 'Relaying Offline' | 'Uploaded to Rescue HQ';
  minutesAgo: number;
  dispatchMinutesAgo?: number;
  routeLabels?: string[];
}

export interface MeshScenario {
  id: string;
  user: GeoCoord;
  discoverPeers: boolean;
  safeZoneSelf: boolean;
  peerSafeZone: boolean;
  seedSos: boolean;
  becomeGateway: boolean;
  seedPackets?: readonly SeedPacketSpec[];
}

export interface ScreenDemoChip {
  id: string;
  category: string;
  label: string;
}

export const SCREEN_DEMO_SAMPLES: Record<'radar' | 'mesh' | 'command', readonly ScreenDemoChip[]> = {
  radar: [
    { id: 'radar-flash-sos', category: 'SOS Beacon', label: 'Simulate Flash Flood SOS' },
    { id: 'radar-ndrf-safe', category: 'Safe Zone', label: 'Load Nearby NDRF Safe Zone' },
    { id: 'radar-peer-cluster', category: 'Mesh Scan', label: 'Spawn 3-Peer Mesh Cluster' },
  ],
  mesh: [
    { id: 'mesh-3hop-chain', category: 'Hop Topology', label: 'Load 3-Hop SOS Relay Chain' },
    { id: 'mesh-tower-gateway', category: 'Tower Gateway', label: 'Simulate Tower Gateway Uplink' },
    { id: 'mesh-multi-queue', category: 'Offline Queue', label: 'Seed Multi-Packet Offline Queue' },
  ],
  command: [
    { id: 'cmd-gateway-batch', category: 'Tower Batch', label: 'Ingest Tower Gateway Batch' },
    { id: 'cmd-flood-cluster', category: 'Priority Sort', label: 'Load High-Priority Flood Cluster' },
    { id: 'cmd-active-dispatch', category: 'Live Dispatch', label: 'Simulate Active Rescue Dispatch' },
  ],
};

export const DEMO_SAMPLES: readonly DemoSample[] = [
  {
    id: 'demo-field-triage',
    label: 'Floodplain Distress',
    category: 'Peer Scan',
    input:
      'Survivor on the Brahmaputra floodplain, offline, with three short-range mesh beacons and no cellular session. Needs a distress packet routed toward the nearest working tower.',
    response: {
      id: 'res-demo-field-triage',
      summary:
        'Offline mesh scan found three peers. Route the SOS toward the neighbor closest to an operational cell tower.',
      actionItems: [
        'Keep the distress packet in the local offline queue.',
        'Relay via the peer with the shortest vector to Tower Alpha.',
        'Upload only after a device enters a working tower ring.',
      ],
      confidence: 0.96,
      latencyMs: 312,
      source: 'stage-demo-fallback',
      model: 'mesh-radar-v1',
      createdAt: '2026-12-08T10:00:00.000Z',
    },
  },
  {
    id: 'demo-campus-dispatch',
    label: 'Safe Ridge Beacon',
    category: 'Safe Zone',
    input:
      'A survivor reached elevated ground near the SDRF camp and switched their beacon to SAFE_ZONE so nearby offline devices can plot a green shelter pin.',
    response: {
      id: 'res-demo-campus-dispatch',
      summary:
        'Safe-zone beacon is live. Nearby peers should steer toward the green elevated pin beside the SDRF camp.',
      actionItems: [
        'Broadcast SAFE_ZONE with the current cached coordinates.',
        'Plot the green shield on nearby offline maps.',
        'Keep the safe-zone packet queued until a tower gateway uplink.',
      ],
      confidence: 0.94,
      latencyMs: 284,
      source: 'stage-demo-fallback',
      model: 'mesh-radar-v1',
      createdAt: '2026-12-08T10:05:00.000Z',
    },
  },
  {
    id: 'demo-delivery-exception',
    label: 'Gateway Uplink',
    category: 'Tower Gateway',
    input:
      'This handset walked inside Tower Alpha signal radius. Flush every queued survivor packet to Rescue Command and dedupe by packet id.',
    response: {
      id: 'res-demo-delivery-exception',
      summary:
        'Device is a Tower Gateway. Queued SOS packets can upload to Rescue Command without a public internet route.',
      actionItems: [
        'Confirm the fix sits inside an operational tower ring.',
        'Flush the offline packet queue to Rescue Command.',
        'Deduplicate survivor rows by packet id before dispatch.',
      ],
      confidence: 0.97,
      latencyMs: 268,
      source: 'stage-demo-fallback',
      model: 'mesh-radar-v1',
      createdAt: '2026-12-08T10:10:00.000Z',
    },
  },
];

export const MESH_SCENARIOS: readonly MeshScenario[] = [
  {
    id: 'demo-field-triage',
    user: USER_START,
    discoverPeers: true,
    safeZoneSelf: false,
    peerSafeZone: false,
    seedSos: false,
    becomeGateway: false,
  },
  {
    id: 'demo-campus-dispatch',
    user: USER_START,
    discoverPeers: true,
    safeZoneSelf: true,
    peerSafeZone: true,
    seedSos: false,
    becomeGateway: false,
  },
  {
    id: 'demo-delivery-exception',
    user: USER_GATEWAY_FIX,
    discoverPeers: true,
    safeZoneSelf: false,
    peerSafeZone: false,
    seedSos: true,
    becomeGateway: true,
  },
  // Screen 1 (/) — Tactical Radar
  {
    id: 'radar-flash-sos',
    user: USER_START,
    discoverPeers: true,
    safeZoneSelf: false,
    peerSafeZone: false,
    seedSos: true,
    becomeGateway: false,
  },
  {
    id: 'radar-ndrf-safe',
    user: USER_START,
    discoverPeers: true,
    safeZoneSelf: false,
    peerSafeZone: true,
    seedSos: false,
    becomeGateway: false,
    seedPackets: [
      {
        packet_id: 'safe-ndrf-ridge-01',
        kind: 'SAFE_ZONE',
        lat: 26.1368,
        lng: 91.7342,
        hop_count: 1,
        status: 'UNASSIGNED',
        delivery: 'Relaying Offline',
        minutesAgo: 4,
        routeLabels: ['Peer Safe Ridge', 'You'],
      },
    ],
  },
  {
    id: 'radar-peer-cluster',
    user: USER_START,
    discoverPeers: true,
    safeZoneSelf: false,
    peerSafeZone: false,
    seedSos: false,
    becomeGateway: false,
  },
  // Screen 2 (/mesh) — Mesh Relay
  {
    id: 'mesh-3hop-chain',
    user: USER_START,
    discoverPeers: true,
    safeZoneSelf: false,
    peerSafeZone: false,
    seedSos: false,
    becomeGateway: false,
    seedPackets: [
      {
        packet_id: 'sos-chain-301',
        kind: 'SOS',
        lat: 26.145,
        lng: 91.742,
        hop_count: 1,
        status: 'UNASSIGNED',
        delivery: 'Relaying Offline',
        minutesAgo: 3,
      },
    ],
  },
  {
    id: 'mesh-tower-gateway',
    user: USER_GATEWAY_FIX,
    discoverPeers: true,
    safeZoneSelf: false,
    peerSafeZone: false,
    seedSos: false,
    becomeGateway: false,
    seedPackets: [
      {
        packet_id: 'sos-gw-ready-401',
        kind: 'SOS',
        lat: 26.1442,
        lng: 91.7398,
        hop_count: 2,
        status: 'UNASSIGNED',
        delivery: 'Relaying Offline',
        minutesAgo: 5,
      },
      {
        packet_id: 'safe-gw-ready-402',
        kind: 'SAFE_ZONE',
        lat: 26.1368,
        lng: 91.7342,
        hop_count: 1,
        status: 'UNASSIGNED',
        delivery: 'Relaying Offline',
        minutesAgo: 2,
        routeLabels: ['Peer Safe Ridge', 'You', 'Cell Tower Uplink'],
      },
    ],
  },
  {
    id: 'mesh-multi-queue',
    user: USER_START,
    discoverPeers: true,
    safeZoneSelf: false,
    peerSafeZone: true,
    seedSos: false,
    becomeGateway: false,
    seedPackets: [
      {
        packet_id: 'sos-queue-501',
        kind: 'SOS',
        lat: 26.145,
        lng: 91.742,
        hop_count: 1,
        status: 'UNASSIGNED',
        delivery: 'Relaying Offline',
        minutesAgo: 6,
      },
      {
        packet_id: 'safe-queue-502',
        kind: 'SAFE_ZONE',
        lat: 26.1368,
        lng: 91.7342,
        hop_count: 1,
        status: 'UNASSIGNED',
        delivery: 'Relaying Offline',
        minutesAgo: 4,
        routeLabels: ['You', 'Peer #2', 'Peer #3', 'Cell Tower Uplink'],
      },
      {
        packet_id: 'sos-queue-503',
        kind: 'SOS',
        lat: 26.1415,
        lng: 91.7362,
        hop_count: 3,
        status: 'UNASSIGNED',
        delivery: 'Uploaded to Rescue HQ',
        minutesAgo: 9,
      },
    ],
  },
  // Screen 3 (/command) — Rescue Command
  {
    id: 'cmd-gateway-batch',
    user: USER_GATEWAY_FIX,
    discoverPeers: true,
    safeZoneSelf: false,
    peerSafeZone: true,
    seedSos: false,
    becomeGateway: true,
    seedPackets: [
      {
        packet_id: 'sos-batch-601',
        kind: 'SOS',
        lat: 26.1446,
        lng: 91.7408,
        hop_count: 3,
        status: 'UNASSIGNED',
        delivery: 'Uploaded to Rescue HQ',
        minutesAgo: 8,
      },
      {
        packet_id: 'sos-batch-602',
        kind: 'SOS',
        lat: 26.1394,
        lng: 91.7295,
        hop_count: 2,
        status: 'UNASSIGNED',
        delivery: 'Uploaded to Rescue HQ',
        minutesAgo: 4,
      },
    ],
  },
  {
    id: 'cmd-flood-cluster',
    user: USER_GATEWAY_FIX,
    discoverPeers: true,
    safeZoneSelf: false,
    peerSafeZone: true,
    seedSos: false,
    becomeGateway: true,
    seedPackets: [
      {
        packet_id: 'sos-cluster-701',
        kind: 'SOS',
        lat: 26.1382,
        lng: 91.726,
        hop_count: 4,
        status: 'UNASSIGNED',
        delivery: 'Uploaded to Rescue HQ',
        minutesAgo: 14,
      },
      {
        packet_id: 'sos-cluster-702',
        kind: 'SOS',
        lat: 26.1422,
        lng: 91.7324,
        hop_count: 3,
        status: 'UNASSIGNED',
        delivery: 'Uploaded to Rescue HQ',
        minutesAgo: 9,
      },
      {
        packet_id: 'sos-cluster-703',
        kind: 'SOS',
        lat: 26.1471,
        lng: 91.744,
        hop_count: 2,
        status: 'UNASSIGNED',
        delivery: 'Uploaded to Rescue HQ',
        minutesAgo: 3,
      },
    ],
  },
  {
    id: 'cmd-active-dispatch',
    user: USER_GATEWAY_FIX,
    discoverPeers: true,
    safeZoneSelf: true,
    peerSafeZone: true,
    seedSos: false,
    becomeGateway: true,
    seedPackets: [
      {
        packet_id: 'sos-disp-801',
        kind: 'SOS',
        lat: 26.1408,
        lng: 91.7312,
        hop_count: 3,
        status: 'UNASSIGNED',
        delivery: 'Uploaded to Rescue HQ',
        minutesAgo: 6,
      },
      {
        packet_id: 'sos-disp-802',
        kind: 'SOS',
        lat: 26.1465,
        lng: 91.7438,
        hop_count: 2,
        status: 'RESCUE EN ROUTE',
        delivery: 'Uploaded to Rescue HQ',
        minutesAgo: 12,
        dispatchMinutesAgo: 3,
      },
    ],
  },
];

export function findMeshScenario(sampleId: string): MeshScenario | undefined {
  return MESH_SCENARIOS.find((scenario) => scenario.id === sampleId);
}

export function findDemoFallback(input: string, sampleId?: string): AnalysisResult {
  const normalizedInput = input.trim().toLowerCase();
  const matchedSample =
    DEMO_SAMPLES.find((sample) => sample.id === sampleId) ??
    DEMO_SAMPLES.find(
      (sample) => sample.input.trim().toLowerCase() === normalizedInput
    ) ??
    DEMO_SAMPLES[0];

  return {
    ...matchedSample.response,
    source: 'stage-demo-fallback',
    createdAt: new Date().toISOString(),
  };
}
