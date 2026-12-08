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
  { id: 'peer-2', label: 'Peer #2', lat: 26.1492, lng: 91.7462, rssi: -62 },
  { id: 'peer-3', label: 'Peer #3', lat: 26.1532, lng: 91.7494, rssi: -71 },
  { id: 'peer-4', label: 'Peer #4', lat: 26.1405, lng: 91.7335, rssi: -78 },
];

export const PEER_SAFE_ZONE: GeoCoord & { id: string; label: string } = {
  id: 'safe-ridge',
  label: 'Peer Safe Ridge',
  lat: 26.1368,
  lng: 91.7342,
};

export interface MeshScenario {
  id: string;
  user: GeoCoord;
  discoverPeers: boolean;
  safeZoneSelf: boolean;
  peerSafeZone: boolean;
  seedSos: boolean;
  becomeGateway: boolean;
}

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
