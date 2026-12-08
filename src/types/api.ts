import { z } from 'zod';

export const MAX_INPUT_CHARS = 10_000;
export const MAX_MEDIA_BYTES = 4 * 1024 * 1024;
export const REQUEST_TIMEOUT_MS = 9_000;

export interface ApiResponse<T> {
  success: boolean;
  data?: T;
  error?: string;
}

export const AnalyzeRequestSchema = z.object({
  input: z
    .string()
    .trim()
    .min(1, 'Please enter some text or choose a demo sample.')
    .max(MAX_INPUT_CHARS, `Input must be ${MAX_INPUT_CHARS} characters or fewer.`),
  sampleId: z.string().optional(),
});

export type AnalyzeRequest = z.infer<typeof AnalyzeRequestSchema>;

export const AnalysisResultSchema = z.object({
  id: z.string().min(1),
  summary: z.string().min(1),
  actionItems: z.array(z.string()).default([]),
  confidence: z.number().min(0).max(1),
  latencyMs: z.number().nonnegative(),
  source: z.enum(['live', 'stage-demo-fallback']),
  model: z.string().min(1),
  createdAt: z.string().min(1),
});

export type AnalysisResult = z.infer<typeof AnalysisResultSchema>;

export interface DemoSample {
  id: string;
  label: string;
  category: string;
  input: string;
  response: AnalysisResult;
}

export interface MediaValidationResult {
  valid: boolean;
  sizeBytes: number;
  error?: string;
}

export function createApiResponseSchema<T extends z.ZodTypeAny>(dataSchema: T) {
  return z.object({
    success: z.boolean(),
    data: dataSchema.optional(),
    error: z.string().optional(),
  });
}
