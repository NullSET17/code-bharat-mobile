# ARCHITECTURE.md — FloodMesh Living Backend & Mobile API Contract

**Project:** **FloodMesh** — Offline Geospatial Mesh Radar & Tactical Emergency Dispatch System
**Owner:** Person A (Team Lead & Backend/Supabase Architect)
**Consumers:** Person B (Integration), Person C (UI/Mock Data), Person D (QA/Docs)

---

## 1. System Overview, Scope Lock & Data Flow

**Problem Solved:** FloodMesh maintains life-safety coordination when cellular and internet infrastructure collapses during severe floods. Disconnected devices render pre-cached offline maps (government cell towers, safe points, and NDRF/SDRF rescue centers), discover nearby peers over local device-to-device radio/hardware beacons, route SOS distress packets dot-by-dot toward the peer geographically closest to a cell tower, and broadcast live Safe-Zone beacons.

### Strict Page Scope Lock (ONLY 3 Pages)

No routes or tabs may exist beyond these 3 screens in `app/`:

1. **`/` (`app/index.tsx`) — Tactical Radar:** Pre-cached offline map displaying government cell towers, safe points, and rescue centers + live local peer radar + **`BROADCAST SOS`** button (captures device GPS & creates an offline distress packet) + **`MARK MY LOCATION AS SAFE ZONE`** frequency/beacon toggle (switches device broadcast state to `SAFE_ZONE` and shares coordinates with nearby peers).
2. **`/mesh` (`app/mesh.tsx`) — Mesh Relay:** Local P2P hardware scanner showing current node role (`Distress Node` | `Relay Node` | `Tower Gateway`), visual hop-chain routing graph (`You` -> `Nearest Peer to Tower` -> `Tower Uplink`), local offline packet queue, and **`SYNC & RELAY PULSE`** button (forwards queued packets to the peer closest to a cell tower, or flushes all queued packets to Rescue HQ when a Tower Gateway detects signal).
3. **`/command` (`app/command.tsx`) — Rescue Command:** Rescue team command dashboard displaying top KPI counters (`Total SOS Survivors`, `Active Safe Zones`, `Active Tower Gateways`), master tactical map with multi-hop SOS trails and safe zones, and a prioritized Survivor Dispatch Feed with a **`DISPATCH RESCUE`** toggle (`UNASSIGNED` -> `RESCUE_EN_ROUTE`).

### Deterministic Edge Mesh Routing & Geospatial Uplink Engine (No AI / No LLM Calls)

- **AI Processing:** **NONE.** FloodMesh uses a deterministic client/edge geospatial routing engine—zero LLM API calls are made on client or server.
- **Haversine Tower Proximity:** Computes Haversine distance (meters) from each discovered local peer to the nearest mapped government cell tower (`gov_infrastructure` where `point_type = 'CELL_TOWER'`).
- **Dot-by-Dot Next-Hop Selection:** Routes queued `SOS` packets dot-by-dot to the discovered peer with the minimum Haversine distance to any cell tower, appending that peer's `device_id` to `hop_path` and incrementing `hop_count`.
- **Packet Deduplication:** Every packet carries a client-generated UUID `packet_id`. Both local mesh queues and backend Supabase upserts deduplicate strictly on `packet_id`.

```text
+------------------------------------------+
|  Disconnected Survivor Device (/)        |
|  - Offline bundle cached locally         |
|  - Captures GPS -> creates SOS /         |
|    SAFE_ZONE packet (UUID packet_id)     |
+--------------------+---------------------+
                     | Local P2P Beacon / Haversine Min-Distance Hop
                     v
+------------------------------------------+
|  Relay Peer / Mesh Queue (/mesh)         |
|  - Roles: Distress | Relay | Tower GW    |
|  - Deduplicates by packet_id             |
|  - SYNC & RELAY PULSE                    |
+--------------------+---------------------+
                     | Tower Gateway detects signal (HTTPS <= 9000ms AbortController)
                     v
+------------------------------------------+      +-----------------------------------+
|  Backend API (Vercel / Edge Routes)      | ---> |  Supabase Postgres (RLS Enabled)  |
|  - GET  /api/infrastructure/offline-bundle|     |  - gov_infrastructure             |
|  - POST /api/mesh/uplink                 |      |  - mesh_packets                   |
|  - GET  /api/command/state               |      |  - tower_gateways                 |
|  - PATCH /api/command/dispatch/:packet_id|      +-----------------------------------+
+--------------------+---------------------+
                     | HTTPS <= 9000ms (Zod validated; fallback to mock-data.ts if offline)
                     v
+------------------------------------------+
|  Rescue Command Dashboard (/command)     |
|  - KPIs + Tactical Map + Dispatch Feed   |
|  - DISPATCH RESCUE (UNASSIGNED ->        |
|    RESCUE_EN_ROUTE)                      |
+------------------------------------------+
```

---

## 2. Shared TypeScript & Zod Contract Rules

Source of truth for mobile contracts: [`src/types/api.ts`](./src/types/api.ts)

### Standard Response Envelope

```ts
export interface ApiResponse<T> {
  success: boolean;
  data?: T;
  error?: string;
}
```

### Enforced Constants & Guards (`AGENTS.md` Pillars 2 & 3)

| Constant / Guard | Value / Rule | Enforced Where |
| --- | --- | --- |
| `REQUEST_TIMEOUT_MS` | `9000` ms | `src/lib/api-client.ts` (`AbortController` timeout on every request) |
| `MAX_INPUT_CHARS` | `10_000` chars | Client `zod` + Backend `zod` on all string inputs |
| `MAX_MEDIA_BYTES` | `4_194_304` bytes (`4 MB`) | Client `validateMediaUploadSize()` before upload + Backend |
| JSON Parsing | `zod.safeParse()` inside `try/catch` | `src/lib/api-client.ts` + `backend-api/**` (never raw `JSON.parse()`) |
| Concurrency Lock | `disabled={isLoading}` + abort duplicate keys | `app/**/*.tsx` + `src/lib/api-client.ts` |
| Offline Resilience | `expo-network` + `src/lib/mock-data.ts` fallback | `src/lib/api-client.ts` triggers Stage Demo Fallback on offline/timeout/5xx |
| Auth Token Storage | `expo-secure-store` (`saveToken`/`getToken`/`clearToken`) | `src/lib/auth-storage.ts` (never plain `AsyncStorage`) |
| Rate Limiting | IP-based rate limiter per endpoint | `backend-api/**` returns `429` with sanitized error message |
| Error Sanitization | User-safe text only | Never expose stack traces, SQL errors, or backend file paths |

### Core Domain Types (Person B & Person C Shared Shapes)

```ts
export type InfrastructurePointType = 'CELL_TOWER' | 'SAFE_POINT' | 'RESCUE_CENTER';
export type MeshPacketType = 'SOS' | 'SAFE_ZONE';
export type RescueStatus = 'UNASSIGNED' | 'RESCUE_EN_ROUTE';
export type MeshNodeRole = 'Distress Node' | 'Relay Node' | 'Tower Gateway';

export interface CellTowerPoint {
  tower_id: string;
  point_type: 'CELL_TOWER';
  name: string;
  lat: number;
  lng: number;
  coverage_radius_m: number;
  capacity: number | null;
}

export interface InfrastructurePoint {
  id: string;
  point_type: 'SAFE_POINT' | 'RESCUE_CENTER';
  name: string;
  lat: number;
  lng: number;
  coverage_radius_m: number | null;
  capacity: number | null;
}

export interface MeshPacket {
  packet_id: string; // UUID
  sender_device_id: string;
  packet_type: MeshPacketType;
  lat: number;
  lng: number;
  hop_count: number;
  hop_path: string[]; // Ordered device_id trail from origin -> relay(s) -> gateway
  nearest_tower_id: string;
  rescue_status: RescueStatus;
  created_at: string; // ISO-8601 UTC timestamp
  dispatched_at: string | null;
}

export interface TowerGateway {
  device_id: string;
  nearest_tower_id: string;
  lat: number;
  lng: number;
  packets_relayed: number;
  last_seen_at: string; // ISO-8601 UTC timestamp
}
```

---

## 3. Backend API Routes & Exact JSON Payloads

All routes live under `backend-api/**` (Person A ownership), validate inputs with `zod`, enforce IP rate limiting, and return `ApiResponse<T>`. All client calls go through `src/lib/api-client.ts` with a strict `<= 9000ms` `AbortController` timeout and optional `Authorization: Bearer <token>` loaded from `src/lib/auth-storage.ts`.

---

### Route 1: `GET /api/infrastructure/offline-bundle`

Returns static government cell towers, official safe points, and NDRF/SDRF rescue centers for local offline map caching when the app has connectivity (or falls back to `src/lib/mock-data.ts` when offline).

- **Query Params:** None
- **Rate Limit:** `60 req / min / IP`

#### Success Response (`200 OK`)

```json
{
  "success": true,
  "data": {
    "bundle_version": "2026-12-08T12:00:00.000Z",
    "cell_towers": [
      {
        "tower_id": "tower-ndrf-01",
        "point_type": "CELL_TOWER",
        "name": "BSNL Emergency Tower Sector-4",
        "lat": 13.0827,
        "lng": 80.2707,
        "coverage_radius_m": 4500,
        "capacity": null
      }
    ],
    "safe_points": [
      {
        "id": "safe-school-01",
        "point_type": "SAFE_POINT",
        "name": "Govt High School Elevated Shelter",
        "lat": 13.0854,
        "lng": 80.2741,
        "coverage_radius_m": 300,
        "capacity": 450
      }
    ],
    "rescue_centers": [
      {
        "id": "rescue-ndrf-01",
        "point_type": "RESCUE_CENTER",
        "name": "NDRF 4th Battalion Forward Base",
        "lat": 13.0791,
        "lng": 80.2682,
        "coverage_radius_m": 1000,
        "capacity": 1200
      }
    ]
  }
}
```

#### Error Response (`429` / `500`)

```json
{
  "success": false,
  "error": "Unable to fetch offline infrastructure bundle. Using cached map data."
}
```

---

### Route 2: `POST /api/mesh/uplink`

Accepts a batch JSON array of queued `SOS` and `SAFE_ZONE` mesh packets when any device reaches cell tower connectivity (`Tower Gateway`), deduplicates by `packet_id`, upserts into `mesh_packets`, and updates `tower_gateways`.

- **Rate Limit:** `30 req / min / IP`
- **Validation Rules (`zod`):**
  - Batch payload accepts a JSON array of `1..100` packets (`MeshPacketUplinkItem[]`).
  - `packet_id`: valid UUID v4 string.
  - `sender_device_id`: non-empty string (`1..128` chars).
  - `packet_type`: `'SOS' | 'SAFE_ZONE'`.
  - `lat`: finite number (`-90..90`), `lng`: finite number (`-180..180`).
  - `hop_count`: integer `>= 0` and `<= 64`.
  - `hop_path`: non-empty string array (`1..64` device IDs, each `<= 128` chars).
  - `nearest_tower_id`: non-empty string (`1..128` chars).
  - `created_at`: valid ISO-8601 datetime string.
  - Optional HTTP header `x-gateway-device-id` (or inferred from final node in `hop_path`) + `x-gateway-lat` / `x-gateway-lng` for `tower_gateways` upsert.

#### Request Body (Batch JSON Array)

```json
[
  {
    "packet_id": "550e8400-e29b-41d4-a716-446655440001",
    "sender_device_id": "dev-survivor-a19",
    "packet_type": "SOS",
    "lat": 13.0812,
    "lng": 80.2645,
    "hop_count": 2,
    "hop_path": ["dev-survivor-a19", "dev-relay-b04", "dev-gateway-c88"],
    "nearest_tower_id": "tower-ndrf-01",
    "created_at": "2026-12-08T12:15:30.000Z"
  },
  {
    "packet_id": "550e8400-e29b-41d4-a716-446655440002",
    "sender_device_id": "dev-shelter-d12",
    "packet_type": "SAFE_ZONE",
    "lat": 13.0854,
    "lng": 80.2741,
    "hop_count": 1,
    "hop_path": ["dev-shelter-d12", "dev-gateway-c88"],
    "nearest_tower_id": "tower-ndrf-01",
    "created_at": "2026-12-08T12:16:00.000Z"
  }
]
```

#### Success Response (`200 OK`)

```json
{
  "success": true,
  "data": {
    "accepted_packet_ids": [
      "550e8400-e29b-41d4-a716-446655440001",
      "550e8400-e29b-41d4-a716-446655440002"
    ],
    "upserted_count": 2,
    "deduplicated_count": 0,
    "gateway_device_id": "dev-gateway-c88",
    "synced_at": "2026-12-08T12:16:12.000Z"
  }
}
```

#### Error Response (`400` / `429` / `500`)

```json
{
  "success": false,
  "error": "Mesh uplink failed validation or rate limit. Packets remain queued offline."
}
```

---

### Route 3: `GET /api/command/state`

Returns deduplicated active `SOS` survivors, active community `SAFE_ZONE` beacons, active `tower_gateways`, and top KPI summary counts for `/command`.

- **Query Params:** None
- **Rate Limit:** `60 req / min / IP`

#### Success Response (`200 OK`)

```json
{
  "success": true,
  "data": {
    "kpis": {
      "total_sos_survivors": 14,
      "active_safe_zones": 5,
      "active_tower_gateways": 3
    },
    "sos_survivors": [
      {
        "packet_id": "550e8400-e29b-41d4-a716-446655440001",
        "sender_device_id": "dev-survivor-a19",
        "packet_type": "SOS",
        "lat": 13.0812,
        "lng": 80.2645,
        "hop_count": 2,
        "hop_path": ["dev-survivor-a19", "dev-relay-b04", "dev-gateway-c88"],
        "nearest_tower_id": "tower-ndrf-01",
        "rescue_status": "UNASSIGNED",
        "created_at": "2026-12-08T12:15:30.000Z",
        "dispatched_at": null
      }
    ],
    "safe_zones": [
      {
        "packet_id": "550e8400-e29b-41d4-a716-446655440002",
        "sender_device_id": "dev-shelter-d12",
        "packet_type": "SAFE_ZONE",
        "lat": 13.0854,
        "lng": 80.2741,
        "hop_count": 1,
        "hop_path": ["dev-shelter-d12", "dev-gateway-c88"],
        "nearest_tower_id": "tower-ndrf-01",
        "rescue_status": "UNASSIGNED",
        "created_at": "2026-12-08T12:16:00.000Z",
        "dispatched_at": null
      }
    ],
    "tower_gateways": [
      {
        "device_id": "dev-gateway-c88",
        "nearest_tower_id": "tower-ndrf-01",
        "lat": 13.0830,
        "lng": 80.2701,
        "packets_relayed": 19,
        "last_seen_at": "2026-12-08T12:16:12.000Z"
      }
    ],
    "generated_at": "2026-12-08T12:16:20.000Z"
  }
}
```

#### Error Response (`429` / `500`)

```json
{
  "success": false,
  "error": "Unable to refresh Rescue Command state. Displaying last known demo snapshot."
}
```

---

### Route 4: `PATCH /api/command/dispatch/:packet_id`

Updates an active SOS survivor packet's `rescue_status` from `"UNASSIGNED"` to `"RESCUE_EN_ROUTE"` and sets `dispatched_at`.

- **Path Param:** `packet_id` (UUID v4)
- **Rate Limit:** `30 req / min / IP`

#### Request Body

```json
{
  "rescue_status": "RESCUE_EN_ROUTE"
}
```

#### Success Response (`200 OK`)

```json
{
  "success": true,
  "data": {
    "packet_id": "550e8400-e29b-41d4-a716-446655440001",
    "rescue_status": "RESCUE_EN_ROUTE",
    "dispatched_at": "2026-12-08T12:18:05.000Z"
  }
}
```

#### Error Response (`400` / `404` / `429` / `500`)

```json
{
  "success": false,
  "error": "Unable to update dispatch status for this SOS packet."
}
```

---

## 4. Supabase Database Schemas & Mandatory RLS Policies

All tables MUST enable Row Level Security (`ENABLE ROW LEVEL SECURITY`) per `AGENTS.md` Pillar 3 Rule 4. Backend Vercel/Edge routes authenticate to Supabase using server-only credentials (`SUPABASE_SERVICE_ROLE_KEY`, NEVER exposed in `EXPO_PUBLIC_*`), while direct client reads via `EXPO_PUBLIC_SUPABASE_ANON_KEY` remain strictly governed by RLS.

### Table 1: `public.gov_infrastructure`

Stores static government cell towers, official safe points, and NDRF/SDRF rescue centers.

```sql
CREATE TABLE IF NOT EXISTS public.gov_infrastructure (
  id TEXT PRIMARY KEY,
  point_type TEXT NOT NULL CHECK (point_type IN ('CELL_TOWER', 'SAFE_POINT', 'RESCUE_CENTER')),
  name TEXT NOT NULL CHECK (char_length(name) <= 200),
  lat DOUBLE PRECISION NOT NULL CHECK (lat BETWEEN -90 AND 90),
  lng DOUBLE PRECISION NOT NULL CHECK (lng BETWEEN -180 AND 180),
  coverage_radius_m INTEGER CHECK (coverage_radius_m IS NULL OR coverage_radius_m > 0),
  capacity INTEGER CHECK (capacity IS NULL OR capacity >= 0)
);

ALTER TABLE public.gov_infrastructure ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Public read access to government infrastructure"
  ON public.gov_infrastructure
  FOR SELECT
  USING (true);
```

> Note: In `GET /api/infrastructure/offline-bundle`, rows where `point_type = 'CELL_TOWER'` expose `id` as `tower_id` in the `cell_towers` response array.

---

### Table 2: `public.mesh_packets`

Stores deduplicated multi-hop `SOS` and `SAFE_ZONE` packets uploaded via Tower Gateways.

```sql
CREATE TABLE IF NOT EXISTS public.mesh_packets (
  packet_id UUID PRIMARY KEY,
  sender_device_id TEXT NOT NULL CHECK (char_length(sender_device_id) <= 128),
  packet_type TEXT NOT NULL CHECK (packet_type IN ('SOS', 'SAFE_ZONE')),
  lat DOUBLE PRECISION NOT NULL CHECK (lat BETWEEN -90 AND 90),
  lng DOUBLE PRECISION NOT NULL CHECK (lng BETWEEN -180 AND 180),
  hop_count INTEGER NOT NULL CHECK (hop_count >= 0 AND hop_count <= 64),
  hop_path JSONB NOT NULL DEFAULT '[]'::jsonb,
  nearest_tower_id TEXT NOT NULL REFERENCES public.gov_infrastructure(id),
  rescue_status TEXT NOT NULL DEFAULT 'UNASSIGNED'
    CHECK (rescue_status IN ('UNASSIGNED', 'RESCUE_EN_ROUTE')),
  created_at TIMESTAMPTZ NOT NULL,
  dispatched_at TIMESTAMPTZ NULL
);

CREATE INDEX IF NOT EXISTS idx_mesh_packets_type_status
  ON public.mesh_packets (packet_type, rescue_status, created_at DESC);

ALTER TABLE public.mesh_packets ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Authenticated responders can read mesh packets"
  ON public.mesh_packets
  FOR SELECT
  USING (auth.role() IN ('authenticated', 'service_role'));

CREATE POLICY "Service role can upsert and dispatch mesh packets"
  ON public.mesh_packets
  FOR ALL
  USING (auth.role() = 'service_role')
  WITH CHECK (auth.role() = 'service_role');
```

---

### Table 3: `public.tower_gateways`

Tracks active mesh nodes currently within cell tower range uploading queued packets.

```sql
CREATE TABLE IF NOT EXISTS public.tower_gateways (
  device_id TEXT PRIMARY KEY CHECK (char_length(device_id) <= 128),
  nearest_tower_id TEXT NOT NULL REFERENCES public.gov_infrastructure(id),
  lat DOUBLE PRECISION NOT NULL CHECK (lat BETWEEN -90 AND 90),
  lng DOUBLE PRECISION NOT NULL CHECK (lng BETWEEN -180 AND 180),
  packets_relayed INTEGER NOT NULL DEFAULT 0 CHECK (packets_relayed >= 0),
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.tower_gateways ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Authenticated responders can read tower gateways"
  ON public.tower_gateways
  FOR SELECT
  USING (auth.role() IN ('authenticated', 'service_role'));

CREATE POLICY "Service role can upsert tower gateways"
  ON public.tower_gateways
  FOR ALL
  USING (auth.role() = 'service_role')
  WITH CHECK (auth.role() = 'service_role');
```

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
  - Any private server secret or third-party key

All private keys MUST live exclusively in Vercel server environment variables or Supabase Edge Function secrets.

---

## 6. Folder Structure & Strict Role Ownership Map

```text
.
├── .agent/skills/mobile-ui-pro.md   # UI/UX craft skill (Person C reference)
├── app/
│   ├── _layout.tsx                  # Root layout wrapped in ErrorBoundary
│   ├── index.tsx                    # Page 1: Tactical Radar (/) — Person C UI, Person B hooks
│   ├── mesh.tsx                     # Page 2: Mesh Relay (/mesh) — Person C UI, Person B hooks
│   └── command.tsx                  # Page 3: Rescue Command (/command) — Person C UI, Person B hooks
├── assets/                          # App icons, splash assets (Person D)
├── backend-api/                     # Vercel/Edge API routes (Person A)
├── components/
│   └── ErrorBoundary.tsx            # React Class Error Boundary + Reset App (Person C)
├── src/
│   ├── lib/
│   │   ├── api-client.ts            # <= 9000ms AbortController + Zod + Stage Fallback (Person B)
│   │   ├── auth-storage.ts          # expo-secure-store token helpers (Person B)
│   │   └── mock-data.ts             # Offline demo bundle & stage fallback packets (Person C)
│   └── types/
│       └── api.ts                   # ApiResponse<T> & FloodMesh Zod schemas (Person B)
├── supabase/migrations/             # PostgreSQL + RLS migrations (Person A)
├── tests/                           # QA checklists & automated tests (Person D)
├── .env.example                     # Safe public env placeholders (Person A)
├── .gitignore                       # Ignores .env, .env.local, .env*.local
├── AGENTS.md                        # 5 Mobile Pillars constitution
├── ARCHITECTURE.md                  # Living backend/API contract (Person A)
├── CLAUDE.md                        # Claude Code instructions
└── tsconfig.json                    # TypeScript strict: true, noImplicitAny: true
```
