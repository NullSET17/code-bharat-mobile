-- FloodMesh PostgreSQL Schema & Mandatory Row Level Security (RLS)
-- Owner: Person A (Team Lead & Backend/Supabase Architect)
-- Supports strictly the 3 locked pages in ARCHITECTURE.md:
--   1. Tactical Radar (/)
--   2. Mesh Relay (/mesh)
--   3. Rescue Command (/command)

-- ============================================================================
-- 1. gov_infrastructure
-- Pre-cached government cell towers, elevated safe points, and NDRF/SDRF centers
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.gov_infrastructure (
  id TEXT PRIMARY KEY CHECK (char_length(id) <= 128),
  point_type TEXT NOT NULL CHECK (point_type IN ('CELL_TOWER', 'SAFE_POINT', 'RESCUE_CENTER')),
  name TEXT NOT NULL CHECK (char_length(name) <= 200),
  lat DOUBLE PRECISION NOT NULL CHECK (lat BETWEEN -90 AND 90),
  lng DOUBLE PRECISION NOT NULL CHECK (lng BETWEEN -180 AND 180),
  coverage_radius_m INTEGER NULL CHECK (coverage_radius_m IS NULL OR coverage_radius_m > 0),
  capacity INTEGER NULL CHECK (capacity IS NULL OR capacity >= 0)
);

CREATE INDEX IF NOT EXISTS idx_gov_infrastructure_point_type
  ON public.gov_infrastructure (point_type);

ALTER TABLE public.gov_infrastructure ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public read access to government infrastructure" ON public.gov_infrastructure;
CREATE POLICY "Public read access to government infrastructure"
  ON public.gov_infrastructure
  FOR SELECT
  USING (true);

DROP POLICY IF EXISTS "Service role can manage government infrastructure" ON public.gov_infrastructure;
CREATE POLICY "Service role can manage government infrastructure"
  ON public.gov_infrastructure
  FOR ALL
  USING (auth.role() = 'service_role')
  WITH CHECK (auth.role() = 'service_role');

-- Seed static government infrastructure for offline map bundles & stage demos
INSERT INTO public.gov_infrastructure (id, point_type, name, lat, lng, coverage_radius_m, capacity)
VALUES
  ('tower-ndrf-01', 'CELL_TOWER', 'BSNL Emergency Tower Sector-4', 13.0827, 80.2707, 4500, NULL),
  ('tower-sdrf-02', 'CELL_TOWER', 'Coastal Disaster Repeater North', 13.0964, 80.2812, 5000, NULL),
  ('tower-ndrf-03', 'CELL_TOWER', 'Adyar Basin Relay Mast West', 13.0067, 80.2572, 4200, NULL),
  ('safe-school-01', 'SAFE_POINT', 'Govt High School Elevated Shelter', 13.0854, 80.2741, 300, 450),
  ('safe-college-02', 'SAFE_POINT', 'Polytechnic Auditorium Relief Camp', 13.0912, 80.2618, 350, 700),
  ('safe-station-03', 'SAFE_POINT', 'Elevated Metro Concourse Safe Point', 13.0745, 80.2629, 250, 550),
  ('rescue-ndrf-01', 'RESCUE_CENTER', 'NDRF 4th Battalion Forward Base', 13.0791, 80.2682, 1000, 1200),
  ('rescue-sdrf-02', 'RESCUE_CENTER', 'SDRF Boat & Amphibious Staging Hub', 13.0889, 80.2865, 1200, 900)
ON CONFLICT (id) DO NOTHING;

-- ============================================================================
-- 2. mesh_packets
-- Deduplicated multi-hop SOS and SAFE_ZONE packets synced by Tower Gateways
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.mesh_packets (
  packet_id UUID PRIMARY KEY,
  sender_device_id TEXT NOT NULL CHECK (char_length(sender_device_id) <= 128),
  packet_type TEXT NOT NULL CHECK (packet_type IN ('SOS', 'SAFE_ZONE')),
  lat DOUBLE PRECISION NOT NULL CHECK (lat BETWEEN -90 AND 90),
  lng DOUBLE PRECISION NOT NULL CHECK (lng BETWEEN -180 AND 180),
  hop_count INTEGER NOT NULL CHECK (hop_count >= 0 AND hop_count <= 64),
  hop_path JSONB NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(hop_path) = 'array'),
  nearest_tower_id TEXT NOT NULL REFERENCES public.gov_infrastructure(id),
  triage_notes JSONB NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(triage_notes) = 'object'),
  rescue_status TEXT NOT NULL DEFAULT 'UNASSIGNED'
    CHECK (rescue_status IN ('UNASSIGNED', 'RESCUE_EN_ROUTE')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  dispatched_at TIMESTAMPTZ NULL
);

CREATE INDEX IF NOT EXISTS idx_mesh_packets_type_status
  ON public.mesh_packets (packet_type, rescue_status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_mesh_packets_tower
  ON public.mesh_packets (nearest_tower_id, created_at DESC);

ALTER TABLE public.mesh_packets ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Authenticated responders can read mesh packets" ON public.mesh_packets;
CREATE POLICY "Authenticated responders can read mesh packets"
  ON public.mesh_packets
  FOR SELECT
  USING (auth.role() IN ('authenticated', 'service_role'));

DROP POLICY IF EXISTS "Service role can insert mesh packets" ON public.mesh_packets;
CREATE POLICY "Service role can insert mesh packets"
  ON public.mesh_packets
  FOR INSERT
  WITH CHECK (auth.role() = 'service_role');

DROP POLICY IF EXISTS "Service role can update mesh packets" ON public.mesh_packets;
CREATE POLICY "Service role can update mesh packets"
  ON public.mesh_packets
  FOR UPDATE
  USING (auth.role() = 'service_role')
  WITH CHECK (auth.role() = 'service_role');

DROP POLICY IF EXISTS "Service role can delete mesh packets" ON public.mesh_packets;
CREATE POLICY "Service role can delete mesh packets"
  ON public.mesh_packets
  FOR DELETE
  USING (auth.role() = 'service_role');

-- ============================================================================
-- 3. tower_gateways
-- Active uplink nodes within cell tower range reporting batch mesh syncs
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.tower_gateways (
  device_id TEXT PRIMARY KEY CHECK (char_length(device_id) <= 128),
  nearest_tower_id TEXT NOT NULL REFERENCES public.gov_infrastructure(id),
  lat DOUBLE PRECISION NOT NULL CHECK (lat BETWEEN -90 AND 90),
  lng DOUBLE PRECISION NOT NULL CHECK (lng BETWEEN -180 AND 180),
  packets_relayed INTEGER NOT NULL DEFAULT 0 CHECK (packets_relayed >= 0),
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_tower_gateways_last_seen
  ON public.tower_gateways (last_seen_at DESC);

ALTER TABLE public.tower_gateways ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Authenticated responders can read tower gateways" ON public.tower_gateways;
CREATE POLICY "Authenticated responders can read tower gateways"
  ON public.tower_gateways
  FOR SELECT
  USING (auth.role() IN ('authenticated', 'service_role'));

DROP POLICY IF EXISTS "Service role can insert tower gateways" ON public.tower_gateways;
CREATE POLICY "Service role can insert tower gateways"
  ON public.tower_gateways
  FOR INSERT
  WITH CHECK (auth.role() = 'service_role');

DROP POLICY IF EXISTS "Service role can update tower gateways" ON public.tower_gateways;
CREATE POLICY "Service role can update tower gateways"
  ON public.tower_gateways
  FOR UPDATE
  USING (auth.role() = 'service_role')
  WITH CHECK (auth.role() = 'service_role');

DROP POLICY IF EXISTS "Service role can delete tower gateways" ON public.tower_gateways;
CREATE POLICY "Service role can delete tower gateways"
  ON public.tower_gateways
  FOR DELETE
  USING (auth.role() = 'service_role');
