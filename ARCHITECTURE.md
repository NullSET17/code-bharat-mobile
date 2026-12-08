# ARCHITECTURE.md — Living Backend & Mobile API Contract

**Owner:** Person A (Team Lead & Backend/Supabase Architect)
**Consumers:** Person B (Integration), Person C (UI/Mock Data), Person D (QA/Docs)

---

## 1. High-Level System Architecture

```text
+-----------------------------------+        HTTPS (<= 9000ms AbortController)        +-------------------------------------+
|   Expo Router Mobile Client       | ----------------------------------------------> |   Backend API (Vercel / Edge Route) |
|   - app/_layout.tsx (ErrorBoundary)|                                                |   - backend-api/analyze.ts          |
|   - app/index.tsx (4 UI States)   | <---------------------------------------------- |   - Zod validation (<= 10,000 chars)|
|   - src/lib/api-client.ts         |   JSON ApiResponse<AnalysisResult> (Zod checked) |   - IP Rate Limiting                |
|   - src/lib/auth-storage.ts       |                                                 |   - Server-side LLM API calls       |
|     (expo-secure-store)           |                                                 +------------------+------------------+
+-----------------+-----------------+                                                                    |
                  |                                                                                      v
                  | Offline / Timeout (>9000ms) / 5xx / Invalid JSON                  +-------------------------------------+
                  v                                                                   |   Supabase Postgres (RLS Enabled)   |
+-----------------------------------+                                                 |   - supabase/migrations/*.sql       |
|   Stage Demo Fallback             |                                                 |   - Row Level Security on all tables|
|   - src/lib/mock-data.ts          |                                                 +-------------------------------------+
|   - DEMO_SAMPLES (3 verified)     |
+-----------------------------------+
```

---

## 2. Shared TypeScript & Zod API Contract

Source of truth: [`src/types/api.ts`](./src/types/api.ts)

### Standard Response Envelope

```ts
export interface ApiResponse<T> {
  success: boolean;
  data?: T;
  error?: string;
}
```

### Limits & Timeouts

| Constant | Value | Enforced Where |
| --- | --- | --- |
| `REQUEST_TIMEOUT_MS` | `9000` ms | `src/lib/api-client.ts` (`AbortController`) |
| `MAX_INPUT_CHARS` | `10_000` chars | Client `zod` + `backend-api/` `zod` |
| `MAX_MEDIA_BYTES` | `4_194_304` bytes (`4 MB`) | Client `validateMediaUploadSize()` before upload + Backend |

---

## 3. Backend Endpoints

### `POST /api/analyze`

- **Base URL Env Var:** `EXPO_PUBLIC_API_BASE_URL`
- **Auth Header (Optional / When Signed In):** `Authorization: Bearer <token>` loaded via `getToken()` from `src/lib/auth-storage.ts` (`expo-secure-store`).
- **Rate Limiting:** IP-based sliding/fixed window rate limiting enforced on server (`429 Too Many Requests` with sanitized error message).

#### Request Body (`AnalyzeRequestSchema`)

```json
{
  "input": "string (trimmed, 1..10000 chars)",
  "sampleId": "string (optional)"
}
```

#### Success Response (`200 OK`)

```json
{
  "success": true,
  "data": {
    "id": "res-123",
    "summary": "Concise structured summary.",
    "actionItems": [
      "First actionable step",
      "Second actionable step"
    ],
    "confidence": 0.96,
    "latencyMs": 312,
    "source": "live",
    "model": "edge-triage-v1",
    "createdAt": "2026-12-08T10:00:00.000Z"
  }
}
```

#### Error Response (`4xx` / `5xx`)

```json
{
  "success": false,
  "error": "Sanitized human-readable message (never stack traces or backend file paths)."
}
```

#### Stage Demo Fallback Behavior (`src/lib/api-client.ts`)

If any of the following occur during live usage or stage judging:
1. Device is offline (`expo-network` reports disconnected/unreachable)
2. Request exceeds `9000ms` (`AbortController` timeout)
3. `EXPO_PUBLIC_API_BASE_URL` is unconfigured or unreachable
4. Server returns non-2xx status or fails `AnalysisResultSchema` `zod` validation

Then `analyzeWithStageFallback()` returns `success: true` using the matching verified response from `DEMO_SAMPLES` in `src/lib/mock-data.ts` with `source: 'stage-demo-fallback'`.

---

## 4. Supabase Database Schema & RLS Contract

Source of truth: [`supabase/migrations/0001_initial_schema.sql`](./supabase/migrations/0001_initial_schema.sql)

- **`public.analysis_runs`**
  - `id` (`UUID`, primary key)
  - `user_id` (`UUID`, references `auth.users(id)`, `NOT NULL`)
  - `input_preview` (`TEXT`, max 500 chars)
  - `summary` (`TEXT`, `NOT NULL`)
  - `action_items` (`JSONB`, default `'[]'`)
  - `confidence` (`NUMERIC(4,3)`, `0..1`)
  - `latency_ms` (`INTEGER`, `>= 0`)
  - `model` (`TEXT`, `NOT NULL`)
  - `created_at` (`TIMESTAMPTZ`, default `now()`)
- **Mandatory Security:** `ENABLE ROW LEVEL SECURITY` is required on **all** Supabase tables (`SELECT`, `INSERT`, `DELETE` scoped to `auth.uid() = user_id`).

---

## 5. Environment Variable Security Boundary

- **Allowed in Mobile Client (`.env` / `EXPO_PUBLIC_*`):**
  - `EXPO_PUBLIC_API_BASE_URL`
  - `EXPO_PUBLIC_SUPABASE_URL`
  - `EXPO_PUBLIC_SUPABASE_ANON_KEY`
- **FORBIDDEN in Mobile Client (`EXPO_PUBLIC_*`):**
  - `GEMINI_API_KEY`
  - `OPENAI_API_KEY`
  - `SUPABASE_SERVICE_ROLE_KEY`
  - Any private third-party API key

All private keys MUST live exclusively in Supabase Edge Function secrets or Vercel server environment variables.

---

## 6. Folder Structure & Ownership Map

```text
.
├── .agent/skills/mobile-ui-pro.md   # UI/UX craft skill (Person C reference)
├── app/
│   ├── _layout.tsx                  # Root layout wrapped in ErrorBoundary
│   └── index.tsx                    # Core utility screen (4 mandatory UI states)
├── assets/                          # App icons, splash assets (Person D)
├── backend-api/
│   └── analyze.ts                   # Server-side endpoint contract (Person A)
├── components/
│   └── ErrorBoundary.tsx            # React Class Error Boundary + Reset App
├── src/
│   ├── lib/
│   │   ├── api-client.ts            # 9000ms AbortController + Zod + Stage Fallback (Person B)
│   │   ├── auth-storage.ts          # expo-secure-store token helpers (Person B)
│   │   └── mock-data.ts             # 3 DEMO_SAMPLES + fallback resolver (Person C)
│   └── types/
│       └── api.ts                   # ApiResponse<T> & Zod schemas (Person B)
├── supabase/migrations/
│   └── 0001_initial_schema.sql      # DB schema with mandatory RLS (Person A)
├── tests/                           # QA checklists & automated tests (Person D)
├── .env.example                     # Safe public env placeholders (Person A)
├── .gitignore                       # Ignores .env, .env.local, .env*.local
├── AGENTS.md                        # 5 Mobile Pillars constitution
├── ARCHITECTURE.md                  # Living backend/API contract (Person A)
├── CLAUDE.md                        # Claude Code instructions
└── tsconfig.json                    # TypeScript strict: true, noImplicitAny: true
```
