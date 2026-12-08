import { z } from 'zod';

import type { AllowedMimeType } from './upload-guard';

const VISION_TIMEOUT_MS = 9_000;
const SUPABASE_TIMEOUT_MS = 9_000;

export const HazardSeveritySchema = z.enum([
  'CRITICAL',
  'HIGH',
  'MODERATE',
  'LOW',
  'INFO',
]);

export const ExtractedInfrastructureSchema = z.object({
  id: z.string().trim().min(1).max(128),
  point_type: z.enum(['CELL_TOWER', 'SAFE_POINT', 'RESCUE_CENTER']),
  name: z.string().trim().min(1).max(200),
  lat: z.number().finite().min(-90).max(90),
  lng: z.number().finite().min(-180).max(180),
  coverage_radius_m: z.number().int().positive().nullable().default(null),
  capacity: z.number().int().nonnegative().nullable().default(null),
});

export const HazardTelemetrySchema = z.object({
  hazard_severity: HazardSeveritySchema,
  estimated_water_depth_cm: z.number().nonnegative().max(2_000).nullable(),
  blocked_access_routes: z.array(z.string().trim().min(1).max(160)).max(20),
  tactical_summary: z.string().trim().min(1).max(600),
  extracted_infrastructure: z.array(ExtractedInfrastructureSchema).max(50),
});

export const UploadMetadataInputSchema = z.object({
  target_scope: z.enum(['mesh_packet', 'gov_infrastructure']).default('mesh_packet'),
  packet_id: z.string().uuid().optional(),
  sender_device_id: z.string().trim().min(1).max(128).optional(),
  packet_type: z.enum(['SOS', 'SAFE_ZONE']).default('SOS'),
  nearest_tower_id: z.string().trim().min(1).max(128).optional(),
  lat: z.number().finite().min(-90).max(90).optional(),
  lng: z.number().finite().min(-180).max(180).optional(),
  caption: z.string().trim().max(1_000).optional(),
});

export type HazardTelemetry = z.infer<typeof HazardTelemetrySchema>;
export type ExtractedInfrastructure = z.infer<typeof ExtractedInfrastructureSchema>;
export type UploadMetadataInput = z.infer<typeof UploadMetadataInputSchema>;
export type VisionSource = 'gemini-vision' | 'deterministic-fallback';

function uint8ArrayToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

function safeJsonParse(rawText: string): unknown {
  try {
    return JSON.parse(rawText);
  } catch {
    return null;
  }
}

export function buildDeterministicUploadFallback(
  mimeType: AllowedMimeType,
  fileName: string,
  meta: UploadMetadataInput
): HazardTelemetry {
  if (mimeType === 'application/pdf') {
    return {
      hazard_severity: 'INFO',
      estimated_water_depth_cm: null,
      blocked_access_routes: [],
      tactical_summary: `Received government/relief PDF manifest (${fileName}). Queued for command sector indexing.`,
      extracted_infrastructure: [],
    };
  }

  return {
    hazard_severity: meta.packet_type === 'SOS' ? 'HIGH' : 'MODERATE',
    estimated_water_depth_cm: null,
    blocked_access_routes: [],
    tactical_summary: `On-ground hazard snapshot (${fileName}) attached to ${meta.packet_type} report${meta.caption ? `: ${meta.caption.slice(0, 120)}` : '.'}`,
    extracted_infrastructure: [],
  };
}

function buildVisionPrompt(
  mimeType: AllowedMimeType,
  meta: UploadMetadataInput
): string {
  const modeInstruction =
    mimeType === 'application/pdf'
      ? 'Analyze this government emergency shelter, cell tower, or rescue center PDF manifest and extract structured coordinates if present.'
      : 'Analyze this on-ground flood hazard or submerged road snapshot to estimate water depth, severity, and blocked access routes.';

  return [
    'You are the FloodMesh Tactical Vision & Document AI extractor.',
    modeInstruction,
    'Return ONLY valid JSON matching this exact schema:',
    '{',
    '  "hazard_severity": "CRITICAL" | "HIGH" | "MODERATE" | "LOW" | "INFO",',
    '  "estimated_water_depth_cm": number | null,',
    '  "blocked_access_routes": string[],',
    '  "tactical_summary": string (<= 600 chars),',
    '  "extracted_infrastructure": [{ "id": string, "point_type": "CELL_TOWER"|"SAFE_POINT"|"RESCUE_CENTER", "name": string, "lat": number, "lng": number, "coverage_radius_m": integer|null, "capacity": integer|null }]',
    '}',
    meta.caption ? `Field caption: ${meta.caption}` : '',
  ]
    .filter(Boolean)
    .join('\n');
}

/**
 * Calls Gemini Vision/Document AI with a strict 9,000ms AbortController timeout
 * in native JSON mode, validating output with Zod inside try/catch.
 */
export async function extractHazardWithGemini(
  fileBytes: Uint8Array,
  mimeType: AllowedMimeType,
  fileName: string,
  meta: UploadMetadataInput
): Promise<{ telemetry: HazardTelemetry; source: VisionSource }> {
  const apiKey = (process.env.GEMINI_API_KEY ?? '').trim();
  if (!apiKey) {
    return {
      telemetry: buildDeterministicUploadFallback(mimeType, fileName, meta),
      source: 'deterministic-fallback',
    };
  }

  const controller = new AbortController();
  const timeoutHandle = setTimeout(() => {
    controller.abort();
  }, VISION_TIMEOUT_MS);

  try {
    const base64Data = uint8ArrayToBase64(fileBytes);
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`;

    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [
          {
            role: 'user',
            parts: [
              { text: buildVisionPrompt(mimeType, meta) },
              {
                inlineData: {
                  mimeType,
                  data: base64Data,
                },
              },
            ],
          },
        ],
        generationConfig: {
          temperature: 0.1,
          responseMimeType: 'application/json',
        },
      }),
      signal: controller.signal,
    });

    if (!response.ok) {
      return {
        telemetry: buildDeterministicUploadFallback(mimeType, fileName, meta),
        source: 'deterministic-fallback',
      };
    }

    const rawResponse = await response.text();
    const envelope = safeJsonParse(rawResponse) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    } | null;

    const modelText = envelope?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!modelText) {
      return {
        telemetry: buildDeterministicUploadFallback(mimeType, fileName, meta),
        source: 'deterministic-fallback',
      };
    }

    const parsedTelemetry = safeJsonParse(modelText);
    const validated = HazardTelemetrySchema.safeParse(parsedTelemetry);
    if (!validated.success) {
      return {
        telemetry: buildDeterministicUploadFallback(mimeType, fileName, meta),
        source: 'deterministic-fallback',
      };
    }

    return {
      telemetry: validated.data,
      source: 'gemini-vision',
    };
  } catch {
    return {
      telemetry: buildDeterministicUploadFallback(mimeType, fileName, meta),
      source: 'deterministic-fallback',
    };
  } finally {
    clearTimeout(timeoutHandle);
  }
}

/**
 * Optionally upserts extracted `gov_infrastructure` points into Supabase using
 * server-only SUPABASE_SERVICE_ROLE_KEY within a 9,000ms AbortController timeout.
 */
export async function persistExtractedInfrastructure(
  points: ExtractedInfrastructure[]
): Promise<boolean> {
  if (points.length === 0) {
    return false;
  }

  const url = (
    process.env.SUPABASE_URL ??
    process.env.EXPO_PUBLIC_SUPABASE_URL ??
    ''
  )
    .trim()
    .replace(/\/+$/, '');
  const serviceRoleKey = (process.env.SUPABASE_SERVICE_ROLE_KEY ?? '').trim();

  if (!url || !serviceRoleKey) {
    return false;
  }

  const controller = new AbortController();
  const timeoutHandle = setTimeout(() => {
    controller.abort();
  }, SUPABASE_TIMEOUT_MS);

  try {
    const response = await fetch(`${url}/rest/v1/gov_infrastructure?on_conflict=id`, {
      method: 'POST',
      headers: {
        apikey: serviceRoleKey,
        Authorization: `Bearer ${serviceRoleKey}`,
        'Content-Type': 'application/json',
        Prefer: 'resolution=merge-duplicates,return=minimal',
      },
      body: JSON.stringify(points),
      signal: controller.signal,
    });
    return response.ok;
  } catch {
    return false;
  } finally {
    clearTimeout(timeoutHandle);
  }
}
