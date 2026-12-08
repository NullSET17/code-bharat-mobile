import {
  extractHazardWithGemini,
  persistExtractedInfrastructure,
  UploadMetadataInputSchema,
  type HazardTelemetry,
  type UploadMetadataInput,
  type VisionSource,
} from './lib/hazard-vision';
import { checkSlidingWindowRateLimit, extractClientIp } from './lib/rate-limit';
import {
  ALLOWED_MIME_TYPES,
  MAX_UPLOAD_BYTES,
  validateAndReadUpload,
  type AllowedMimeType,
} from './lib/upload-guard';

export interface UploadApiResponse<T> {
  success: boolean;
  data?: T;
  error?: string;
}

export interface UploadHazardData {
  file_name: string;
  mime_type: AllowedMimeType;
  size_bytes: number;
  vision_source: VisionSource;
  persisted_infrastructure_count: number;
  hazard_telemetry: HazardTelemetry;
  // ARCHITECTURE.md alignment for `mesh_packets` attachment
  mesh_packet_attachment: {
    packet_id: string | null;
    sender_device_id: string | null;
    packet_type: 'SOS' | 'SAFE_ZONE';
    nearest_tower_id: string | null;
    lat: number | null;
    lng: number | null;
    rescue_status: 'UNASSIGNED';
  } | null;
  // ARCHITECTURE.md alignment for `gov_infrastructure` (Tactical Radar / Command map)
  gov_infrastructure_items: {
    cell_towers: Array<{
      tower_id: string;
      point_type: 'CELL_TOWER';
      name: string;
      lat: number;
      lng: number;
      coverage_radius_m: number;
      capacity: number | null;
    }>;
    safe_points: Array<{
      id: string;
      point_type: 'SAFE_POINT';
      name: string;
      lat: number;
      lng: number;
      coverage_radius_m: number | null;
      capacity: number | null;
    }>;
    rescue_centers: Array<{
      id: string;
      point_type: 'RESCUE_CENTER';
      name: string;
      lat: number;
      lng: number;
      coverage_radius_m: number | null;
      capacity: number | null;
    }>;
  };
  processed_at: string;
}

function jsonResponse<T>(
  payload: UploadApiResponse<T>,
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

function parseOptionalMetadata(
  fields: Record<string, string>,
  request: Request
): { ok: true; data: UploadMetadataInput } | { ok: false; error: string } {
  const rawLat = fields.lat ?? request.headers.get('x-mesh-lat') ?? undefined;
  const rawLng = fields.lng ?? request.headers.get('x-mesh-lng') ?? undefined;

  const candidate = {
    target_scope: fields.target_scope ?? request.headers.get('x-target-scope') ?? undefined,
    packet_id: fields.packet_id ?? request.headers.get('x-packet-id') ?? undefined,
    sender_device_id:
      fields.sender_device_id ?? request.headers.get('x-sender-device-id') ?? undefined,
    packet_type: fields.packet_type ?? request.headers.get('x-packet-type') ?? undefined,
    nearest_tower_id:
      fields.nearest_tower_id ?? request.headers.get('x-nearest-tower-id') ?? undefined,
    lat: rawLat !== undefined && rawLat !== '' ? Number(rawLat) : undefined,
    lng: rawLng !== undefined && rawLng !== '' ? Number(rawLng) : undefined,
    caption: fields.caption ?? undefined,
  };

  const parsed = UploadMetadataInputSchema.safeParse(candidate);
  if (!parsed.success) {
    return {
      ok: false,
      error: 'Invalid upload metadata fields.',
    };
  }
  return { ok: true, data: parsed.data };
}

/**
 * POST /api/upload endpoint for FloodMesh (hazard photos & government shelter/tower PDFs).
 *
 * Enforces:
 * 1. Sliding-window IP rate limiting via `x-forwarded-for`
 * 2. Content-Length + streaming multipart header checks rejecting > 4MB or
 *    disallowed MIME types (`image/jpeg`, `image/png`, `application/pdf`) BEFORE buffering
 * 3. Gemini Vision/Document AI extraction with strict 9,000ms AbortController timeout
 * 4. Zod validation inside try/catch with deterministic fallback
 * 5. Sanitized ApiResponse<T> aligned with ARCHITECTURE.md (`mesh_packets` / `gov_infrastructure`)
 */
export async function handleUploadRequest(request: Request): Promise<Response> {
  if (request.method !== 'POST') {
    return jsonResponse<never>(
      { success: false, error: 'Method not allowed. Use POST.' },
      405
    );
  }

  // Sliding-window IP rate limiting via x-forwarded-for.
  const clientIp = extractClientIp(request);
  const rateLimit = checkSlidingWindowRateLimit(clientIp, Date.now(), 'upload');
  if (!rateLimit.allowed) {
    return jsonResponse<never>(
      {
        success: false,
        error: 'Upload rate limit exceeded. Please wait before retrying.',
      },
      429,
      { 'Retry-After': String(rateLimit.retryAfterSeconds) }
    );
  }

  // Step 1: Reject > 4MB or non-allowlisted MIME types before reading file bytes.
  const uploadCheck = await validateAndReadUpload(request);
  if (!uploadCheck.ok) {
    return jsonResponse<never>(
      { success: false, error: uploadCheck.error },
      uploadCheck.status
    );
  }

  const { payload } = uploadCheck;
  if (
    payload.fileBytes.byteLength > MAX_UPLOAD_BYTES ||
    !(ALLOWED_MIME_TYPES as readonly string[]).includes(payload.mimeType)
  ) {
    return jsonResponse<never>(
      { success: false, error: 'File violates size or MIME policy.' },
      415
    );
  }

  const metaCheck = parseOptionalMetadata(payload.fields, request);
  if (!metaCheck.ok) {
    return jsonResponse<never>({ success: false, error: metaCheck.error }, 400);
  }
  const meta = metaCheck.data;

  // Step 3 & 4: Gemini Vision / Document AI extraction (<= 9000ms AbortController) + Zod check.
  const visionResult = await extractHazardWithGemini(
    payload.fileBytes,
    payload.mimeType,
    payload.fileName,
    meta
  );

  const extractedInfra = visionResult.telemetry.extracted_infrastructure;
  const infraPersisted = await persistExtractedInfrastructure(extractedInfra);

  const cellTowers = extractedInfra
    .filter((item) => item.point_type === 'CELL_TOWER')
    .map((item) => ({
      tower_id: item.id,
      point_type: 'CELL_TOWER' as const,
      name: item.name,
      lat: item.lat,
      lng: item.lng,
      coverage_radius_m: item.coverage_radius_m ?? 4500,
      capacity: item.capacity,
    }));

  const safePoints = extractedInfra
    .filter((item) => item.point_type === 'SAFE_POINT')
    .map((item) => ({
      id: item.id,
      point_type: 'SAFE_POINT' as const,
      name: item.name,
      lat: item.lat,
      lng: item.lng,
      coverage_radius_m: item.coverage_radius_m,
      capacity: item.capacity,
    }));

  const rescueCenters = extractedInfra
    .filter((item) => item.point_type === 'RESCUE_CENTER')
    .map((item) => ({
      id: item.id,
      point_type: 'RESCUE_CENTER' as const,
      name: item.name,
      lat: item.lat,
      lng: item.lng,
      coverage_radius_m: item.coverage_radius_m,
      capacity: item.capacity,
    }));

  const meshPacketAttachment =
    meta.target_scope === 'mesh_packet'
      ? {
          packet_id: meta.packet_id ?? null,
          sender_device_id: meta.sender_device_id ?? null,
          packet_type: meta.packet_type,
          nearest_tower_id: meta.nearest_tower_id ?? null,
          lat: meta.lat ?? null,
          lng: meta.lng ?? null,
          rescue_status: 'UNASSIGNED' as const,
        }
      : null;

  return jsonResponse<UploadHazardData>(
    {
      success: true,
      data: {
        file_name: payload.fileName,
        mime_type: payload.mimeType,
        size_bytes: payload.fileBytes.byteLength,
        vision_source: visionResult.source,
        persisted_infrastructure_count: infraPersisted ? extractedInfra.length : 0,
        hazard_telemetry: visionResult.telemetry,
        mesh_packet_attachment: meshPacketAttachment,
        gov_infrastructure_items: {
          cell_towers: cellTowers,
          safe_points: safePoints,
          rescue_centers: rescueCenters,
        },
        processed_at: new Date().toISOString(),
      },
    },
    200,
    { 'X-RateLimit-Remaining': String(rateLimit.remaining) }
  );
}

export const POST = handleUploadRequest;

export default {
  fetch: handleUploadRequest,
};
