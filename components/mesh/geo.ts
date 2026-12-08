import {
  CELL_TOWERS,
  MAP_BOUNDS,
  type CellTower,
  type GeoCoord,
  type MeshPeer,
} from '@/lib/mock-data';

export interface RouteStop extends GeoCoord {
  key: string;
  label: string;
  kind: 'self' | 'peer' | 'tower';
}

const EARTH_RADIUS_M = 6_371_000;

export function haversineMeters(a: GeoCoord, b: GeoCoord): number {
  const dLat = toRadians(b.lat - a.lat);
  const dLng = toRadians(b.lng - a.lng);
  const lat1 = toRadians(a.lat);
  const lat2 = toRadians(b.lat);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function operationalTowers(): CellTower[] {
  return CELL_TOWERS.filter((tower) => tower.operational);
}

export function nearestOperationalTower(origin: GeoCoord): CellTower | null {
  const towers = operationalTowers();
  if (towers.length === 0) {
    return null;
  }
  return towers.reduce((best, tower) =>
    haversineMeters(origin, tower) < haversineMeters(origin, best) ? tower : best
  );
}

export function isInsideOperationalTower(origin: GeoCoord): boolean {
  return operationalTowers().some(
    (tower) => haversineMeters(origin, tower) <= tower.radiusM
  );
}

export function bearingDegrees(from: GeoCoord, to: GeoCoord): number {
  const lat1 = toRadians(from.lat);
  const lat2 = toRadians(to.lat);
  const dLng = toRadians(to.lng - from.lng);
  const y = Math.sin(dLng) * Math.cos(lat2);
  const x =
    Math.cos(lat1) * Math.sin(lat2) -
    Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLng);
  return (Math.atan2(y, x) * 180) / Math.PI;
}

export function compassLabel(degrees: number): string {
  const normalized = (degrees + 360) % 360;
  const labels = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'] as const;
  const index = Math.round(normalized / 45) % 8;
  return labels[index] ?? 'N';
}

export function formatDistance(meters: number): string {
  if (!Number.isFinite(meters)) {
    return '--';
  }
  if (meters < 1000) {
    return `${Math.round(meters)} m`;
  }
  return `${(meters / 1000).toFixed(1)} km`;
}

export function formatGps(point: GeoCoord): string {
  return `${point.lat.toFixed(5)}, ${point.lng.toFixed(5)}`;
}

/**
 * Greedy offline route: walk peers that sit closer to the target tower than
 * the survivor, farthest-first, so the hop chain reads outward toward uplink.
 */
export function buildRelayRoute(origin: GeoCoord, peers: readonly MeshPeer[]): RouteStop[] {
  const tower = nearestOperationalTower(origin);
  const self: RouteStop = {
    key: 'you',
    label: 'You',
    kind: 'self',
    lat: origin.lat,
    lng: origin.lng,
  };

  if (!tower) {
    return [self];
  }

  const uplink: RouteStop = {
    key: tower.id,
    label: 'Cell Tower Uplink',
    kind: 'tower',
    lat: tower.lat,
    lng: tower.lng,
  };

  if (haversineMeters(origin, tower) <= tower.radiusM) {
    return [self, uplink];
  }

  const originDistance = haversineMeters(origin, tower);
  const stepping = peers
    .map((peer) => ({
      peer,
      distance: haversineMeters(peer, tower),
    }))
    .filter((entry) => entry.distance < originDistance - 25)
    .sort((a, b) => b.distance - a.distance)
    .map(
      (entry): RouteStop => ({
        key: entry.peer.id,
        label: entry.peer.label,
        kind: 'peer',
        lat: entry.peer.lat,
        lng: entry.peer.lng,
      })
    );

  return [self, ...stepping, uplink];
}

export function projectToMap(
  point: GeoCoord,
  width: number,
  height: number,
  center?: GeoCoord,
  zoom = 1
): { x: number; y: number } {
  const lonSpan = (MAP_BOUNDS.maxLng - MAP_BOUNDS.minLng) / Math.max(1, zoom);
  const latSpan = (MAP_BOUNDS.maxLat - MAP_BOUNDS.minLat) / Math.max(1, zoom);
  const midLat = center?.lat ?? (MAP_BOUNDS.minLat + MAP_BOUNDS.maxLat) / 2;
  const midLng = center?.lng ?? (MAP_BOUNDS.minLng + MAP_BOUNDS.maxLng) / 2;
  const minLng = midLng - lonSpan / 2;
  const minLat = midLat - latSpan / 2;

  const x = ((point.lng - minLng) / lonSpan) * width;
  const y = (1 - (point.lat - minLat) / latSpan) * height;
  return {
    x: clamp(x, 12, Math.max(12, width - 12)),
    y: clamp(y, 12, Math.max(12, height - 12)),
  };
}

/** Raw projection without edge clamping — used for flood zones and road lines. */
export function projectUnclamped(
  point: GeoCoord,
  width: number,
  height: number,
  center?: GeoCoord,
  zoom = 1
): { x: number; y: number } {
  const lonSpan = (MAP_BOUNDS.maxLng - MAP_BOUNDS.minLng) / Math.max(1, zoom);
  const latSpan = (MAP_BOUNDS.maxLat - MAP_BOUNDS.minLat) / Math.max(1, zoom);
  const midLat = center?.lat ?? (MAP_BOUNDS.minLat + MAP_BOUNDS.maxLat) / 2;
  const midLng = center?.lng ?? (MAP_BOUNDS.minLng + MAP_BOUNDS.maxLng) / 2;
  const minLng = midLng - lonSpan / 2;
  const minLat = midLat - latSpan / 2;

  const x = ((point.lng - minLng) / lonSpan) * width;
  const y = (1 - (point.lat - minLat) / latSpan) * height;
  return { x, y };
}

/** Meters across the cached map's longitude span at this latitude. */
export function boundsWidthMeters(zoom = 1): number {
  const midLat = (MAP_BOUNDS.minLat + MAP_BOUNDS.maxLat) / 2;
  const lngSpan = (MAP_BOUNDS.maxLng - MAP_BOUNDS.minLng) / Math.max(1, zoom);
  return lngSpan * 111_320 * Math.cos(toRadians(midLat));
}

function toRadians(degrees: number): number {
  return (degrees * Math.PI) / 180;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
