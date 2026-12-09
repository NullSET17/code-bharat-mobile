import { z } from 'zod';

export const MAX_PAYLOAD_CHARS = 10_000;
export const AI_TIMEOUT_MS = 9_000;
export const MAX_BATCH_PACKETS = 100;

export const MeshPacketTypeSchema = z.enum(['SOS', 'SAFE_ZONE']);
export const RescueStatusSchema = z.enum(['UNASSIGNED', 'RESCUE_EN_ROUTE']);
export const TriageSeveritySchema = z.enum([
  'CRITICAL',
  'HIGH',
  'MODERATE',
  'SAFE_BEACON',
]);

export const IncomingMeshPacketSchema = z.object({
  packet_id: z.string().uuid(),
  sender_device_id: z.string().trim().min(1).max(128),
  packet_type: MeshPacketTypeSchema,
  lat: z.number().finite().min(-90).max(90),
  lng: z.number().finite().min(-180).max(180),
  hop_count: z.number().int().min(0).max(64),
  hop_path: z.array(z.string().trim().min(1).max(128)).min(1).max(64),
  nearest_tower_id: z.string().trim().min(1).max(128),
  created_at: z
    .string()
    .trim()
    .refine((value) => !Number.isNaN(Date.parse(value)), {
      message: 'created_at must be a valid ISO-8601 timestamp.',
    }),
  situation_note: z.string().trim().max(1_000).optional(),
});

export type IncomingMeshPacket = z.infer<typeof IncomingMeshPacketSchema>;

export const GatewayMetaSchema = z.object({
  device_id: z.string().trim().min(1).max(128),
  nearest_tower_id: z.string().trim().min(1).max(128),
  lat: z.number().finite().min(-90).max(90),
  lng: z.number().finite().min(-180).max(180),
});

export const ProcessRequestEnvelopeSchema = z.union([
  z.array(IncomingMeshPacketSchema).min(1).max(MAX_BATCH_PACKETS),
  z.object({
    packets: z.array(IncomingMeshPacketSchema).min(1).max(MAX_BATCH_PACKETS),
    situation_note: z.string().trim().max(2_000).optional(),
    gateway: GatewayMetaSchema.optional(),
  }),
]);

export const PrioritizedClusterSchema = z.object({
  cluster_id: z.string().min(1).max(128),
  nearest_tower_id: z.string().min(1).max(128),
  center_lat: z.number().finite().min(-90).max(90),
  center_lng: z.number().finite().min(-180).max(180),
  severity: TriageSeveritySchema,
  priority_rank: z.number().int().min(1),
  packet_ids: z.array(z.string().uuid()).min(1),
  sos_count: z.number().int().nonnegative(),
  safe_zone_count: z.number().int().nonnegative(),
  dispatch_note: z.string().min(1).max(400),
});

export const PacketPrioritySchema = z.object({
  packet_id: z.string().uuid(),
  severity: TriageSeveritySchema,
  priority_rank: z.number().int().min(1),
  dispatch_note: z.string().min(1).max(300),
});

export const AiTriageResponseSchema = z.object({
  tactical_summary: z.string().min(1).max(600),
  prioritized_clusters: z.array(PrioritizedClusterSchema).min(1),
  packet_priorities: z.array(PacketPrioritySchema).min(1),
});

export type PrioritizedCluster = z.infer<typeof PrioritizedClusterSchema>;
export type PacketPriority = z.infer<typeof PacketPrioritySchema>;
export type AiTriageResponse = z.infer<typeof AiTriageResponseSchema>;
export type TriageSource = 'gemini' | 'openai' | 'deterministic-fallback';

export interface TriageExecutionResult {
  triage: AiTriageResponse;
  source: TriageSource;
}

/**
 * Deduplicates incoming mesh packets by `packet_id` (UUID), preserving the
 * entry with the highest hop count (most complete relay trail) when duplicates arrive.
 */
export function deduplicateMeshPackets(packets: IncomingMeshPacket[]): {
  uniquePackets: IncomingMeshPacket[];
  deduplicatedCount: number;
} {
  const byId = new Map<string, IncomingMeshPacket>();
  let deduplicatedCount = 0;

  for (const packet of packets) {
    const existing = byId.get(packet.packet_id);
    if (!existing) {
      byId.set(packet.packet_id, packet);
      continue;
    }
    deduplicatedCount += 1;
    if (packet.hop_count > existing.hop_count) {
      byId.set(packet.packet_id, packet);
    }
  }

  return {
    uniquePackets: Array.from(byId.values()),
    deduplicatedCount,
  };
}

function safeJsonParse(rawText: string): unknown {
  try {
    return JSON.parse(rawText);
  } catch {
    return null;
  }
}

/**
 * Deterministic geospatial clustering & triage fallback so zero survivor
 * packets are ever dropped if Gemini/OpenAI keys are absent or time out (> 9000ms).
 */
export function buildDeterministicTriage(
  uniquePackets: IncomingMeshPacket[],
  situationNote?: string
): AiTriageResponse {
  const towerGroups = new Map<string, IncomingMeshPacket[]>();
  for (const packet of uniquePackets) {
    const group = towerGroups.get(packet.nearest_tower_id) ?? [];
    group.push(packet);
    towerGroups.set(packet.nearest_tower_id, group);
  }

  const sortedPackets = [...uniquePackets].sort((a, b) => {
    if (a.packet_type !== b.packet_type) {
      return a.packet_type === 'SOS' ? -1 : 1;
    }
    if (b.hop_count !== a.hop_count) {
      return b.hop_count - a.hop_count;
    }
    return Date.parse(a.created_at) - Date.parse(b.created_at);
  });

  const packetPriorities: PacketPriority[] = sortedPackets.map((packet, idx) => {
    if (packet.packet_type === 'SAFE_ZONE') {
      return {
        packet_id: packet.packet_id,
        severity: 'SAFE_BEACON',
        priority_rank: idx + 1,
        dispatch_note: `Active Safe-Zone beacon via ${packet.nearest_tower_id} (${packet.hop_count} hops).`,
      };
    }

    const severity =
      packet.hop_count >= 2 ? 'CRITICAL' : packet.hop_count === 1 ? 'HIGH' : 'MODERATE';
    return {
      packet_id: packet.packet_id,
      severity,
      priority_rank: idx + 1,
      dispatch_note: `SOS from ${packet.sender_device_id} via ${packet.hop_count}-hop relay toward ${packet.nearest_tower_id}.`,
    };
  });

  const rawClusters = Array.from(towerGroups.entries()).map(([towerId, group]) => {
    const sosCount = group.filter((p) => p.packet_type === 'SOS').length;
    const safeCount = group.filter((p) => p.packet_type === 'SAFE_ZONE').length;
    const maxHops = Math.max(...group.map((p) => p.hop_count));
    const avgLat = group.reduce((sum, p) => sum + p.lat, 0) / group.length;
    const avgLng = group.reduce((sum, p) => sum + p.lng, 0) / group.length;

    const severity =
      sosCount === 0
        ? ('SAFE_BEACON' as const)
        : sosCount >= 2 || maxHops >= 2
          ? ('CRITICAL' as const)
          : ('HIGH' as const);

    return {
      cluster_id: `cluster-${towerId}`,
      nearest_tower_id: towerId,
      center_lat: Number(avgLat.toFixed(6)),
      center_lng: Number(avgLng.toFixed(6)),
      severity,
      packet_ids: group.map((p) => p.packet_id),
      sos_count: sosCount,
      safe_zone_count: safeCount,
      dispatch_note:
        sosCount > 0
          ? `${sosCount} SOS packet(s) and ${safeCount} safe beacon(s) routed via ${towerId}; max ${maxHops} hops.`
          : `${safeCount} active Safe-Zone beacon(s) operating under ${towerId}.`,
    };
  });

  rawClusters.sort((a, b) => {
    if (b.sos_count !== a.sos_count) {
      return b.sos_count - a.sos_count;
    }
    return b.safe_zone_count - a.safe_zone_count;
  });

  const prioritizedClusters: PrioritizedCluster[] = rawClusters.map((cluster, idx) => ({
    ...cluster,
    priority_rank: idx + 1,
  }));

  const totalSos = uniquePackets.filter((p) => p.packet_type === 'SOS').length;
  const totalSafe = uniquePackets.filter((p) => p.packet_type === 'SAFE_ZONE').length;
  const noteSuffix = situationNote ? ` Field note: ${situationNote.slice(0, 140)}` : '';

  return {
    tactical_summary: `Processed ${totalSos} deduplicated SOS distress packet(s) and ${totalSafe} Safe-Zone beacon(s) across ${prioritizedClusters.length} tower sector(s).${noteSuffix}`,
    prioritized_clusters: prioritizedClusters,
    packet_priorities: packetPriorities,
  };
}

function buildTriagePrompt(
  uniquePackets: IncomingMeshPacket[],
  situationNote?: string
): string {
  const compactPackets = uniquePackets.map((p) => ({
    packet_id: p.packet_id,
    sender_device_id: p.sender_device_id,
    packet_type: p.packet_type,
    lat: p.lat,
    lng: p.lng,
    hop_count: p.hop_count,
    nearest_tower_id: p.nearest_tower_id,
    created_at: p.created_at,
    situation_note: p.situation_note,
  }));

  return [
    'You are the FloodMesh Rescue Command tactical triage engine.',
    'Cluster and prioritize the deduplicated SOS and SAFE_ZONE mesh packets below.',
    'Return ONLY valid JSON matching this exact shape:',
    '{',
    '  "tactical_summary": string (<= 600 chars),',
    '  "prioritized_clusters": [{ "cluster_id": string, "nearest_tower_id": string, "center_lat": number, "center_lng": number, "severity": "CRITICAL"|"HIGH"|"MODERATE"|"SAFE_BEACON", "priority_rank": integer >= 1, "packet_ids": [uuid], "sos_count": integer, "safe_zone_count": integer, "dispatch_note": string (<= 400 chars) }],',
    '  "packet_priorities": [{ "packet_id": uuid, "severity": "CRITICAL"|"HIGH"|"MODERATE"|"SAFE_BEACON", "priority_rank": integer >= 1, "dispatch_note": string (<= 300 chars) }]',
    '}',
    'Include every input packet_id in packet_priorities. Prioritize SOS over SAFE_BEACON and deeper hop_count isolation first.',
    situationNote ? `Gateway field situation note: ${situationNote}` : '',
    `Packets JSON: ${JSON.stringify(compactPackets)}`,
  ]
    .filter(Boolean)
    .join('\n');
}

async function callGeminiJsonMode(
  apiKey: string,
  prompt: string,
  signal: AbortSignal
): Promise<unknown> {
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`;
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: {
        temperature: 0.1,
        responseMimeType: 'application/json',
      },
    }),
    signal,
  });

  if (!response.ok) {
    return null;
  }

  const rawBody = await response.text();
  const envelope = safeJsonParse(rawBody) as {
    candidates?: Array<{
      content?: { parts?: Array<{ text?: string }> };
    }>;
  } | null;

  const modelText = envelope?.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!modelText) {
    return null;
  }

  return safeJsonParse(modelText);
}

async function callOpenAiJsonMode(
  apiKey: string,
  prompt: string,
  signal: AbortSignal
): Promise<unknown> {
  const response = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: 'gpt-4o-mini',
      temperature: 0.1,
      response_format: { type: 'json_object' },
      messages: [
        {
          role: 'system',
          content:
            'You output strictly valid JSON for FloodMesh emergency tactical triage.',
        },
        { role: 'user', content: prompt },
      ],
    }),
    signal,
  });

  if (!response.ok) {
    return null;
  }

  const rawBody = await response.text();
  const envelope = safeJsonParse(rawBody) as {
    choices?: Array<{ message?: { content?: string } }>;
  } | null;

  const modelText = envelope?.choices?.[0]?.message?.content;
  if (!modelText) {
    return null;
  }

  return safeJsonParse(modelText);
}

/**
 * Runs tactical triage via Gemini or OpenAI in native JSON mode with a strict
 * <= 9000ms AbortController timeout and Zod validation inside try/catch.
 * Always falls back safely to deterministic clustering so zero packets drop.
 */
export async function runTacticalTriageWithFallback(
  uniquePackets: IncomingMeshPacket[],
  situationNote?: string
): Promise<TriageExecutionResult> {
  const geminiKey = (process.env.GEMINI_API_KEY ?? '').trim();
  const openAiKey = (process.env.OPENAI_API_KEY ?? '').trim();

  if (!geminiKey && !openAiKey) {
    return {
      triage: buildDeterministicTriage(uniquePackets, situationNote),
      source: 'deterministic-fallback',
    };
  }

  const prompt = buildTriagePrompt(uniquePackets, situationNote);
  const controller = new AbortController();
  const timeoutHandle = setTimeout(() => {
    controller.abort();
  }, AI_TIMEOUT_MS);

  try {
    const useGemini = geminiKey.length > 0;
    const rawParsed = useGemini
      ? await callGeminiJsonMode(geminiKey, prompt, controller.signal)
      : await callOpenAiJsonMode(openAiKey, prompt, controller.signal);

    if (rawParsed === null) {
      return {
        triage: buildDeterministicTriage(uniquePackets, situationNote),
        source: 'deterministic-fallback',
      };
    }

    const validated = AiTriageResponseSchema.safeParse(rawParsed);
    if (!validated.success) {
      return {
        triage: buildDeterministicTriage(uniquePackets, situationNote),
        source: 'deterministic-fallback',
      };
    }

    return {
      triage: validated.data,
      source: useGemini ? 'gemini' : 'openai',
    };
  } catch {
    return {
      triage: buildDeterministicTriage(uniquePackets, situationNote),
      source: 'deterministic-fallback',
    };
  } finally {
    clearTimeout(timeoutHandle);
  }
}
