import { z } from 'zod';

import type { GeoCoord } from '@/lib/mock-data';

export const SOS_STATUSES = ['UNASSIGNED', 'RESCUE EN ROUTE'] as const;
export const DELIVERY_STATUSES = ['Relaying Offline', 'Uploaded to Rescue HQ'] as const;
export const PACKET_KINDS = ['SOS', 'SAFE_ZONE'] as const;

export const DistressPacketSchema = z.object({
  packet_id: z.string().min(4).max(64),
  kind: z.enum(PACKET_KINDS),
  lat: z.number().gte(-90).lte(90),
  lng: z.number().gte(-180).lte(180),
  timestamp: z.string().min(4).max(40),
  hop_count: z.number().int().nonnegative().max(99),
  status: z.enum(SOS_STATUSES),
  delivery: z.enum(DELIVERY_STATUSES),
  dispatchAt: z.string().min(4).max(40).optional(),
  routeLabels: z.array(z.string().min(1).max(48)).max(8),
});

export type DistressPacket = z.infer<typeof DistressPacketSchema>;

export interface SafeMarker extends GeoCoord {
  id: string;
  label: string;
  source: 'self' | 'peer';
}

export interface MeshTelemetry {
  latencyMs: number;
  confidence: number;
  source: string;
  action: string;
  hopSummary: string;
  towerSummary: string;
  uplinkMs?: number;
}

export type NodeRole = 'Distress Node' | 'Relay Node' | 'Tower Gateway';

export interface CommandSurvivor {
  packet_id: string;
  lat: number;
  lng: number;
  timestamp: string;
  hop_count: number;
  status: DistressPacket['status'];
  dispatchAt?: string;
  routeLabels: string[];
}
