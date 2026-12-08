import { checkSlidingWindowRateLimit, extractClientIp } from './lib/rate-limit';
import {
  persistUplinkToSupabase,
  type PersistedMeshPacket,
  type PersistedTowerGateway,
} from './lib/supabase-admin';
import {
  deduplicateMeshPackets,
  MAX_PAYLOAD_CHARS,
  ProcessRequestEnvelopeSchema,
  runTacticalTriageWithFallback,
  type IncomingMeshPacket,
  type PrioritizedCluster,
  type PacketPriority,
  type TriageSource,
} from './lib/tactical-triage';

export interface ProcessUplinkData {
  accepted_packet_ids: string[];
  upserted_count: number;
  deduplicated_count: number;
  gateway_device_id: string;
  synced_at: string;
  persisted_to_supabase: boolean;
  triage_source: TriageSource;
  tactical_summary: string;
  prioritized_clusters: PrioritizedCluster[];
  packet_priorities: PacketPriority[];
  radar_beacons: {
    sos_points: Array<{ packet_id: string; lat: number; lng: number; hop_count: number }>;
    safe_zone_points: Array<{ packet_id: string; lat: number; lng: number; hop_count: number }>;
  };
  command_snapshot: {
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

export interface ProcessApiResponse<T> {
  success: boolean;
  data?: T;
  error?: string;
}

function jsonResponse<T>(
  payload: ProcessApiResponse<T>,
  status: number,
  extraHeaders?: Record<string, string>
): Response {
  return Response.json(payload, {
    status,
    headers: {
      'Cache-Control': 'no-store',
      ...extraHeaders,
    },
  });
}

function resolveGatewayMetadata(
  packets: IncomingMeshPacket[],
  explicitGateway?: {
    device_id: string;
    nearest_tower_id: string;
    lat: number;
    lng: number;
  },
  request?: Request
): {
  device_id: string;
  nearest_tower_id: string;
  lat: number;
  lng: number;
} {
  if (explicitGateway) {
    return explicitGateway;
  }

  const lastPacket = packets[packets.length - 1];
  const headerDeviceId = request?.headers.get('x-gateway-device-id')?.trim();
  const headerLat = Number(request?.headers.get('x-gateway-lat'));
  const headerLng = Number(request?.headers.get('x-gateway-lng'));

  const inferredDeviceId =
    (headerDeviceId && headerDeviceId.length <= 128 ? headerDeviceId : undefined) ??
    lastPacket.hop_path[lastPacket.hop_path.length - 1] ??
    lastPacket.sender_device_id;

  return {
    device_id: inferredDeviceId,
    nearest_tower_id: lastPacket.nearest_tower_id,
    lat: Number.isFinite(headerLat) && headerLat >= -90 && headerLat <= 90 ? headerLat : lastPacket.lat,
    lng: Number.isFinite(headerLng) && headerLng >= -180 && headerLng <= 180 ? headerLng : lastPacket.lng,
  };
}

/**
 * Primary POST /api/process endpoint (FloodMesh Tower Gateway Uplink & Tactical Triage).
 *
 * Enforces:
 * 1. <= 10,000 char serialized payload cap + strict Zod validation inside try/catch
 * 2. Safe x-forwarded-for proxy-chain IP extraction + sliding-window rate limit
 * 3. <= 9,000ms AbortController timeout for Gemini/OpenAI native JSON mode triage
 * 4. Safe deterministic fallback so zero survivor packets are ever dropped
 * 5. UUID deduplication & Supabase persistence (`mesh_packets`, `tower_gateways`)
 * 6. Sanitized ApiResponse<T> aligned to ARCHITECTURE.md (`/`, `/mesh`, `/command`)
 */
export async function handleProcessRequest(request: Request): Promise<Response> {
  if (request.method !== 'POST') {
    return jsonResponse<never>(
      { success: false, error: 'Method not allowed. Use POST.' },
      405
    );
  }

  // Step 2: Safe proxy IP extraction + sliding-window rate limit.
  const clientIp = extractClientIp(request);
  const rateLimit = checkSlidingWindowRateLimit(clientIp);
  if (!rateLimit.allowed) {
    return jsonResponse<never>(
      {
        success: false,
        error: 'Rate limit exceeded. Queued mesh packets remain safely stored offline.',
      },
      429,
      { 'Retry-After': String(rateLimit.retryAfterSeconds) }
    );
  }

  // Step 1: Enforce <= 10,000 char serialized payload limit + safe JSON parse.
  let rawText: string;
  try {
    rawText = await request.text();
  } catch {
    return jsonResponse<never>(
      { success: false, error: 'Unable to read request body.' },
      400
    );
  }

  if (!rawText || rawText.trim().length === 0) {
    return jsonResponse<never>(
      { success: false, error: 'Request body must contain at least one mesh packet.' },
      400
    );
  }

  if (rawText.length > MAX_PAYLOAD_CHARS) {
    return jsonResponse<never>(
      {
        success: false,
        error: `Payload exceeds the ${MAX_PAYLOAD_CHARS.toLocaleString()} character limit.`,
      },
      413
    );
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(rawText);
  } catch {
    return jsonResponse<never>(
      { success: false, error: 'Malformed JSON payload.' },
      400
    );
  }

  const envelopeValidation = ProcessRequestEnvelopeSchema.safeParse(parsedJson);
  if (!envelopeValidation.success) {
    return jsonResponse<never>(
      {
        success: false,
        error: 'Invalid mesh packet payload. Verify packet fields and batch limits.',
      },
      400
    );
  }

  const normalizedPackets = Array.isArray(envelopeValidation.data)
    ? envelopeValidation.data
    : envelopeValidation.data.packets;
  const situationNote = Array.isArray(envelopeValidation.data)
    ? undefined
    : envelopeValidation.data.situation_note;
  const explicitGateway = Array.isArray(envelopeValidation.data)
    ? undefined
    : envelopeValidation.data.gateway;

  // Deduplicate incoming packets by packet_id (UUID).
  const { uniquePackets, deduplicatedCount } = deduplicateMeshPackets(normalizedPackets);
  const syncedAt = new Date().toISOString();
  const gatewayMeta = resolveGatewayMetadata(uniquePackets, explicitGateway, request);

  // Step 3 & 4: AI tactical triage (<= 9000ms AbortController) with deterministic fallback.
  const triageOutcome = await runTacticalTriageWithFallback(
    uniquePackets,
    situationNote
  );

  // Step 4: Deduplicate & persist validated packets into `mesh_packets` & `tower_gateways`.
  const syncResult = await persistUplinkToSupabase(uniquePackets, {
    device_id: gatewayMeta.device_id,
    nearest_tower_id: gatewayMeta.nearest_tower_id,
    lat: gatewayMeta.lat,
    lng: gatewayMeta.lng,
    packets_relayed_delta: uniquePackets.length,
    last_seen_at: syncedAt,
  });

  // Step 5: Sanitized ApiResponse<T> matching ARCHITECTURE.md across /, /mesh, /command.
  return jsonResponse<ProcessUplinkData>(
    {
      success: true,
      data: {
        accepted_packet_ids: uniquePackets.map((p) => p.packet_id),
        upserted_count: uniquePackets.length,
        deduplicated_count: deduplicatedCount,
        gateway_device_id: gatewayMeta.device_id,
        synced_at: syncedAt,
        persisted_to_supabase: syncResult.persisted,
        triage_source: triageOutcome.source,
        tactical_summary: triageOutcome.triage.tactical_summary,
        prioritized_clusters: triageOutcome.triage.prioritized_clusters,
        packet_priorities: triageOutcome.triage.packet_priorities,
        radar_beacons: {
          sos_points: syncResult.commandSnapshot.sos_survivors.map((p) => ({
            packet_id: p.packet_id,
            lat: p.lat,
            lng: p.lng,
            hop_count: p.hop_count,
          })),
          safe_zone_points: syncResult.commandSnapshot.safe_zones.map((p) => ({
            packet_id: p.packet_id,
            lat: p.lat,
            lng: p.lng,
            hop_count: p.hop_count,
          })),
        },
        command_snapshot: syncResult.commandSnapshot,
      },
    },
    200,
    { 'X-RateLimit-Remaining': String(rateLimit.remaining) }
  );
}

export const POST = handleProcessRequest;

export default {
  fetch: handleProcessRequest,
};
