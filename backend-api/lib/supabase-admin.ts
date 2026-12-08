import { z } from 'zod';

import {
  RescueStatusSchema,
  type IncomingMeshPacket,
} from './tactical-triage';

const SUPABASE_TIMEOUT_MS = 9_000;

export const PersistedMeshPacketSchema = z.object({
  packet_id: z.string().uuid(),
  sender_device_id: z.string(),
  packet_type: z.enum(['SOS', 'SAFE_ZONE']),
  lat: z.number(),
  lng: z.number(),
  hop_count: z.number().int(),
  hop_path: z.array(z.string()),
  nearest_tower_id: z.string(),
  rescue_status: RescueStatusSchema,
  created_at: z.string(),
  dispatched_at: z.string().nullable(),
});

export const PersistedTowerGatewaySchema = z.object({
  device_id: z.string(),
  nearest_tower_id: z.string(),
  lat: z.number(),
  lng: z.number(),
  packets_relayed: z.number().int(),
  last_seen_at: z.string(),
});

export type PersistedMeshPacket = z.infer<typeof PersistedMeshPacketSchema>;
export type PersistedTowerGateway = z.infer<typeof PersistedTowerGatewaySchema>;

export interface GatewayUpsertInput {
  device_id: string;
  nearest_tower_id: string;
  lat: number;
  lng: number;
  packets_relayed_delta: number;
  last_seen_at: string;
}

export interface SupabaseSyncResult {
  persisted: boolean;
  upsertedPackets: PersistedMeshPacket[];
  commandSnapshot: {
    kpis: {
      total_sos_survivors: number;
      active_safe_zones: number;
      active_tower_gateways: number;
    };
    sos_survivors: PersistedMeshPacket[];
    safe_zones: PersistedMeshPacket[];
    tower_gateways: PersistedTowerGateway[];
    generated_at: string;
  };
}

function getSupabaseServerConfig(): { url: string; serviceRoleKey: string } | null {
  const url = (
    process.env.SUPABASE_URL ??
    process.env.EXPO_PUBLIC_SUPABASE_URL ??
    ''
  )
    .trim()
    .replace(/\/+$/, '');
  const serviceRoleKey = (process.env.SUPABASE_SERVICE_ROLE_KEY ?? '').trim();

  if (!url || !serviceRoleKey) {
    return null;
  }

  return { url, serviceRoleKey };
}

function safeJsonParse(rawText: string): unknown {
  try {
    return JSON.parse(rawText);
  } catch {
    return null;
  }
}

function buildFallbackSnapshot(
  packets: IncomingMeshPacket[],
  gateway: GatewayUpsertInput
): SupabaseSyncResult {
  const mappedPackets: PersistedMeshPacket[] = packets.map((p) => ({
    packet_id: p.packet_id,
    sender_device_id: p.sender_device_id,
    packet_type: p.packet_type,
    lat: p.lat,
    lng: p.lng,
    hop_count: p.hop_count,
    hop_path: p.hop_path,
    nearest_tower_id: p.nearest_tower_id,
    rescue_status: 'UNASSIGNED',
    created_at: p.created_at,
    dispatched_at: null,
  }));

  const sosSurvivors = mappedPackets.filter((p) => p.packet_type === 'SOS');
  const safeZones = mappedPackets.filter((p) => p.packet_type === 'SAFE_ZONE');
  const gatewayRecord: PersistedTowerGateway = {
    device_id: gateway.device_id,
    nearest_tower_id: gateway.nearest_tower_id,
    lat: gateway.lat,
    lng: gateway.lng,
    packets_relayed: gateway.packets_relayed_delta,
    last_seen_at: gateway.last_seen_at,
  };

  return {
    persisted: false,
    upsertedPackets: mappedPackets,
    commandSnapshot: {
      kpis: {
        total_sos_survivors: sosSurvivors.length,
        active_safe_zones: safeZones.length,
        active_tower_gateways: 1,
      },
      sos_survivors: sosSurvivors,
      safe_zones: safeZones,
      tower_gateways: [gatewayRecord],
      generated_at: gateway.last_seen_at,
    },
  };
}

/**
 * Deduplicates and upserts validated mesh packets into `mesh_packets` and
 * updates `tower_gateways` in Supabase using server-only `SUPABASE_SERVICE_ROLE_KEY`.
 * Enforces <= 9000ms AbortController timeout and falls back safely if DB is offline.
 */
export async function persistUplinkToSupabase(
  uniquePackets: IncomingMeshPacket[],
  gateway: GatewayUpsertInput
): Promise<SupabaseSyncResult> {
  const config = getSupabaseServerConfig();
  if (!config) {
    return buildFallbackSnapshot(uniquePackets, gateway);
  }

  const controller = new AbortController();
  const timeoutHandle = setTimeout(() => {
    controller.abort();
  }, SUPABASE_TIMEOUT_MS);

  const authHeaders: Record<string, string> = {
    apikey: config.serviceRoleKey,
    Authorization: `Bearer ${config.serviceRoleKey}`,
    'Content-Type': 'application/json',
  };

  try {
    // 1. Upsert deduplicated packets into `mesh_packets` on `packet_id` conflict.
    const packetRows = uniquePackets.map((p) => ({
      packet_id: p.packet_id,
      sender_device_id: p.sender_device_id,
      packet_type: p.packet_type,
      lat: p.lat,
      lng: p.lng,
      hop_count: p.hop_count,
      hop_path: p.hop_path,
      nearest_tower_id: p.nearest_tower_id,
      created_at: p.created_at,
    }));

    const packetUpsertRes = await fetch(
      `${config.url}/rest/v1/mesh_packets?on_conflict=packet_id`,
      {
        method: 'POST',
        headers: {
          ...authHeaders,
          Prefer: 'resolution=merge-duplicates,return=representation',
        },
        body: JSON.stringify(packetRows),
        signal: controller.signal,
      }
    );

    if (!packetUpsertRes.ok) {
      return buildFallbackSnapshot(uniquePackets, gateway);
    }

    // 2. Read existing gateway relay count so `packets_relayed` increments cleanly.
    let existingRelayed = 0;
    const existingGatewayRes = await fetch(
      `${config.url}/rest/v1/tower_gateways?device_id=eq.${encodeURIComponent(gateway.device_id)}&select=packets_relayed`,
      {
        method: 'GET',
        headers: authHeaders,
        signal: controller.signal,
      }
    );

    if (existingGatewayRes.ok) {
      const existingGwJson = safeJsonParse(await existingGatewayRes.text());
      const parsedCount = z
        .array(z.object({ packets_relayed: z.number().int().nonnegative() }))
        .safeParse(existingGwJson);
      if (parsedCount.success && parsedCount.data[0]) {
        existingRelayed = parsedCount.data[0].packets_relayed;
      }
    }

    // 3. Upsert `tower_gateways` row on `device_id` conflict.
    const gatewayUpsertRes = await fetch(
      `${config.url}/rest/v1/tower_gateways?on_conflict=device_id`,
      {
        method: 'POST',
        headers: {
          ...authHeaders,
          Prefer: 'resolution=merge-duplicates,return=representation',
        },
        body: JSON.stringify([
          {
            device_id: gateway.device_id,
            nearest_tower_id: gateway.nearest_tower_id,
            lat: gateway.lat,
            lng: gateway.lng,
            packets_relayed: existingRelayed + gateway.packets_relayed_delta,
            last_seen_at: gateway.last_seen_at,
          },
        ]),
        signal: controller.signal,
      }
    );

    if (!gatewayUpsertRes.ok) {
      return buildFallbackSnapshot(uniquePackets, gateway);
    }

    // 4. Query live deduplicated command state for `/command`.
    const [allPacketsRes, allGatewaysRes] = await Promise.all([
      fetch(
        `${config.url}/rest/v1/mesh_packets?select=*&order=created_at.desc&limit=200`,
        { method: 'GET', headers: authHeaders, signal: controller.signal }
      ),
      fetch(
        `${config.url}/rest/v1/tower_gateways?select=*&order=last_seen_at.desc&limit=100`,
        { method: 'GET', headers: authHeaders, signal: controller.signal }
      ),
    ]);

    const parsedPackets = allPacketsRes.ok
      ? z.array(PersistedMeshPacketSchema).safeParse(safeJsonParse(await allPacketsRes.text()))
      : null;
    const parsedGateways = allGatewaysRes.ok
      ? z.array(PersistedTowerGatewaySchema).safeParse(safeJsonParse(await allGatewaysRes.text()))
      : null;

    if (!parsedPackets?.success || !parsedGateways?.success) {
      const fallback = buildFallbackSnapshot(uniquePackets, gateway);
      return { ...fallback, persisted: true };
    }

    const sosSurvivors = parsedPackets.data.filter((p) => p.packet_type === 'SOS');
    const safeZones = parsedPackets.data.filter((p) => p.packet_type === 'SAFE_ZONE');

    return {
      persisted: true,
      upsertedPackets: parsedPackets.data.filter((p) =>
        uniquePackets.some((u) => u.packet_id === p.packet_id)
      ),
      commandSnapshot: {
        kpis: {
          total_sos_survivors: sosSurvivors.length,
          active_safe_zones: safeZones.length,
          active_tower_gateways: parsedGateways.data.length,
        },
        sos_survivors: sosSurvivors,
        safe_zones: safeZones,
        tower_gateways: parsedGateways.data,
        generated_at: new Date().toISOString(),
      },
    };
  } catch {
    return buildFallbackSnapshot(uniquePackets, gateway);
  } finally {
    clearTimeout(timeoutHandle);
  }
}
