import { z } from 'zod';

const MAX_INPUT_CHARS = 10_000;
const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX_REQUESTS = 20;

const ipWindowCounts = new Map<string, { count: number; resetAt: number }>();

const AnalyzeBodySchema = z.object({
  input: z.string().trim().min(1).max(MAX_INPUT_CHARS),
  sampleId: z.string().optional(),
});

function checkIpRateLimit(ip: string): boolean {
  const now = Date.now();
  const entry = ipWindowCounts.get(ip);

  if (!entry || now >= entry.resetAt) {
    ipWindowCounts.set(ip, { count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS });
    return true;
  }

  if (entry.count >= RATE_LIMIT_MAX_REQUESTS) {
    return false;
  }

  entry.count += 1;
  return true;
}

/**
 * Edge/Serverless handler contract (Person A Ownership).
 * All LLM calls MUST execute here using server-only environment secrets
 * (never inside Expo client EXPO_PUBLIC_* variables).
 */
export async function handleAnalyzeRequest(request: Request): Promise<Response> {
  if (request.method !== 'POST') {
    return Response.json(
      { success: false, error: 'Method not allowed.' },
      { status: 405 }
    );
  }

  const clientIp =
    request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? 'unknown';

  if (!checkIpRateLimit(clientIp)) {
    return Response.json(
      { success: false, error: 'Too many requests. Please wait a moment.' },
      { status: 429 }
    );
  }

  let parsedBody: unknown;
  try {
    parsedBody = await request.json();
  } catch {
    return Response.json(
      { success: false, error: 'Invalid JSON request body.' },
      { status: 400 }
    );
  }

  const validation = AnalyzeBodySchema.safeParse(parsedBody);
  if (!validation.success) {
    return Response.json(
      {
        success: false,
        error: `Input must be 1 to ${MAX_INPUT_CHARS} characters.`,
      },
      { status: 400 }
    );
  }

  // Server-side LLM call goes here using process.env.GEMINI_API_KEY / OPENAI_API_KEY.
  return Response.json(
    {
      success: false,
      error: 'Server LLM provider not yet wired for this endpoint.',
    },
    { status: 501 }
  );
}
