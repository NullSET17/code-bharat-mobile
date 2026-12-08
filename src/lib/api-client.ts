import * as Network from 'expo-network';
import { z } from 'zod';

import { getToken } from '@/lib/auth-storage';
import { findDemoFallback } from '@/lib/mock-data';
import {
  AnalysisResultSchema,
  AnalyzeRequestSchema,
  createApiResponseSchema,
  MAX_MEDIA_BYTES,
  REQUEST_TIMEOUT_MS,
  type AnalysisResult,
  type AnalyzeRequest,
  type ApiResponse,
  type MediaValidationResult,
} from '@/types/api';

const inFlightControllers = new Map<string, AbortController>();

function getApiBaseUrl(): string {
  return (process.env.EXPO_PUBLIC_API_BASE_URL ?? '').trim().replace(/\/+$/, '');
}

async function isDeviceOffline(): Promise<boolean> {
  try {
    const state = await Network.getNetworkStateAsync();
    if (state.isConnected === false) {
      return true;
    }
    if (state.isInternetReachable === false) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

function safeJsonParse(rawText: string): unknown {
  try {
    return JSON.parse(rawText);
  } catch {
    return null;
  }
}

/**
 * Enforces the mandatory <= 4MB media upload limit BEFORE sending any upload
 * request to backend endpoints.
 */
export function validateMediaUploadSize(sizeBytes: number): MediaValidationResult {
  if (!Number.isFinite(sizeBytes) || sizeBytes < 0) {
    return {
      valid: false,
      sizeBytes: 0,
      error: 'Unable to verify file size before upload.',
    };
  }

  if (sizeBytes > MAX_MEDIA_BYTES) {
    return {
      valid: false,
      sizeBytes,
      error: 'Media file exceeds the 4 MB upload limit. Please compress or choose a smaller file.',
    };
  }

  return { valid: true, sizeBytes };
}

export interface ResilientFetchOptions<T extends z.ZodTypeAny> {
  endpoint: string;
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  schema: T;
  requestKey?: string;
  signal?: AbortSignal;
  timeoutMs?: number;
}

/**
 * Resilient fetch wrapper with:
 * - Duplicate request cancellation via AbortController
 * - Strict <= 9000ms AbortController timeout
 * - Network offline detection via expo-network
 * - Safe JSON parsing + Zod runtime validation inside try/catch
 * - Sanitized error messages (no raw stack traces or backend paths)
 */
export async function resilientFetch<T extends z.ZodTypeAny>({
  endpoint,
  method = 'POST',
  body,
  schema,
  requestKey,
  signal: externalSignal,
  timeoutMs = REQUEST_TIMEOUT_MS,
}: ResilientFetchOptions<T>): Promise<ApiResponse<z.infer<T>>> {
  const effectiveTimeoutMs = Math.min(timeoutMs, REQUEST_TIMEOUT_MS);
  const key = requestKey ?? `${method}:${endpoint}`;

  // Cancel any duplicate in-flight request for the same key.
  const previousController = inFlightControllers.get(key);
  if (previousController) {
    previousController.abort();
  }

  const controller = new AbortController();
  inFlightControllers.set(key, controller);

  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort();
    } else {
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }

  const timeoutHandle = setTimeout(() => {
    controller.abort();
  }, effectiveTimeoutMs);

  try {
    const offline = await isDeviceOffline();
    if (offline) {
      return {
        success: false,
        error: 'No internet connection detected.',
      };
    }

    const baseUrl = getApiBaseUrl();
    if (!baseUrl) {
      return {
        success: false,
        error: 'Backend endpoint is not configured.',
      };
    }

    const normalizedEndpoint = endpoint.startsWith('/') ? endpoint : `/${endpoint}`;
    const token = await getToken();

    const headers: Record<string, string> = {
      Accept: 'application/json',
      'Content-Type': 'application/json',
    };
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }

    const response = await fetch(`${baseUrl}${normalizedEndpoint}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });

    const rawText = await response.text();
    const parsedJson = safeJsonParse(rawText);

    if (!response.ok || parsedJson === null) {
      return {
        success: false,
        error: 'Service temporarily unavailable. Please try again.',
      };
    }

    const envelopeSchema = createApiResponseSchema(schema);
    const validated = envelopeSchema.safeParse(parsedJson);

    if (!validated.success || !validated.data.success || !validated.data.data) {
      return {
        success: false,
        error: 'Received an unexpected response format. Please try again.',
      };
    }

    return {
      success: true,
      data: validated.data.data,
    };
  } catch (error: unknown) {
    if (error instanceof Error && error.name === 'AbortError') {
      return {
        success: false,
        error: 'Request timed out. Please try again.',
      };
    }
    return {
      success: false,
      error: 'Unable to reach the server right now.',
    };
  } finally {
    clearTimeout(timeoutHandle);
    if (externalSignal) {
      externalSignal.removeEventListener('abort', onExternalAbort);
    }
    if (inFlightControllers.get(key) === controller) {
      inFlightControllers.delete(key);
    }
  }
}

export interface AnalyzeWithFallbackResult {
  response: ApiResponse<AnalysisResult>;
  usedFallback: boolean;
  notice?: string;
}

/**
 * Validates input with Zod (<= 10,000 chars), calls the server endpoint with
 * a strict 9000ms timeout, and automatically falls back to verified mock-data.ts
 * responses if venue Wi-Fi or backend APIs fail during live stage judging.
 */
export async function analyzeWithStageFallback(
  payload: AnalyzeRequest,
  signal?: AbortSignal
): Promise<AnalyzeWithFallbackResult> {
  const inputCheck = AnalyzeRequestSchema.safeParse(payload);
  if (!inputCheck.success) {
    return {
      response: {
        success: false,
        error:
          inputCheck.error.issues[0]?.message ??
          'Please provide valid input under 10,000 characters.',
      },
      usedFallback: false,
    };
  }

  const startedAt = Date.now();
  const liveResponse = await resilientFetch({
    endpoint: '/api/analyze',
    method: 'POST',
    body: inputCheck.data,
    schema: AnalysisResultSchema,
    requestKey: 'POST:/api/analyze',
    signal,
    timeoutMs: REQUEST_TIMEOUT_MS,
  });

  if (liveResponse.success && liveResponse.data) {
    return {
      response: liveResponse,
      usedFallback: false,
    };
  }

  // If the caller explicitly aborted (e.g., superseded by a newer request), do not emit fallback.
  if (signal?.aborted) {
    return {
      response: {
        success: false,
        error: 'Request cancelled.',
      },
      usedFallback: false,
    };
  }

  const fallbackResult = findDemoFallback(
    inputCheck.data.input,
    inputCheck.data.sampleId
  );
  const elapsedMs = Math.max(120, Date.now() - startedAt);

  return {
    response: {
      success: true,
      data: {
        ...fallbackResult,
        latencyMs: Math.min(elapsedMs, REQUEST_TIMEOUT_MS),
      },
    },
    usedFallback: true,
    notice:
      liveResponse.error ??
      'Live API unreachable; displaying verified stage demo fallback.',
  };
}
