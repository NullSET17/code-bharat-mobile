-- Initial Supabase Schema (Person A Ownership)
-- Pillar 3 Rule 4: Row Level Security (RLS) MUST be enabled on all Supabase tables.

CREATE TABLE IF NOT EXISTS public.analysis_runs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  input_preview TEXT NOT NULL CHECK (char_length(input_preview) <= 500),
  summary TEXT NOT NULL,
  action_items JSONB NOT NULL DEFAULT '[]'::jsonb,
  confidence NUMERIC(4, 3) NOT NULL CHECK (confidence >= 0 AND confidence <= 1),
  latency_ms INTEGER NOT NULL CHECK (latency_ms >= 0),
  model TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.analysis_runs ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can read own analysis runs"
  ON public.analysis_runs
  FOR SELECT
  USING (auth.uid() = user_id);

CREATE POLICY "Users can insert own analysis runs"
  ON public.analysis_runs
  FOR INSERT
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can delete own analysis runs"
  ON public.analysis_runs
  FOR DELETE
  USING (auth.uid() = user_id);
